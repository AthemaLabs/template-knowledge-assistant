import Anthropic from "@anthropic-ai/sdk";
import { and, eq } from "drizzle-orm";
import { conversations, messages, type StoredCitation } from "@/db/schema";
import type { Db } from "@/db";
import { env, features } from "@/lib/env";
import { getSpace } from "@/lib/spaces";
import { searchChunks, type SearchHit } from "@/lib/retrieval";
import { APP_NAME } from "@/lib/app-name";

// The space assistant — grounded chat with citations, installed but DARK
// until ANTHROPIC_API_KEY is connected. Retrieval (secretless) feeds numbered
// context blocks to one Claude call; the CITATIONS CONTRACT — answers cite
// context blocks as [1]…[n], markers map to real chunks — is load-bearing:
// the chat panel renders citations from it, so keep prompt and parser in
// sync when you change either. When you need a full agentic harness (tool
// loops, subagents), graduate to the Claude Agent SDK — keep this module the
// only coupling point either way.

// The model call behind a seam so tests inject a fake (no key, no network).
// Default to the current Opus alias — it tracks the newest Opus model.
export const DEFAULT_MODEL = "claude-opus-5";

export type ModelCaller = (system: string, question: string) => Promise<string>;

function anthropicCaller(system: string, question: string): Promise<string> {
  const client = new Anthropic({ apiKey: env().ANTHROPIC_API_KEY });
  return client.messages
    .create({
      model: DEFAULT_MODEL,
      max_tokens: 4096,
      system,
      messages: [{ role: "user", content: question }],
    })
    .then((response) => {
      if (response.stop_reason === "refusal") {
        return "I can't help with that question.";
      }
      const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n");
      return text || "(no answer)";
    });
}

/** How many retrieved chunks ground one answer. */
const CONTEXT_CHUNKS = 6;

export function buildSystemPrompt(hits: SearchHit[]): string {
  const blocks = hits.map((hit, i) => `[${i + 1}] (${hit.documentTitle})\n${hit.content}`);
  return [
    `You are the knowledge assistant inside ${APP_NAME}.`,
    "Answer the user's question using ONLY the numbered context blocks below.",
    "Cite every claim with the block number(s) it comes from, inline, like [1] or [2][3].",
    "If the context does not answer the question, say so plainly — do not invent.",
    "Be concise.",
    "",
    "Context:",
    ...(blocks.length > 0 ? blocks : ["(no matching context found in this space)"]),
  ].join("\n\n");
}

/** Parse the `[n]` markers actually used in an answer into stored citations. */
export function extractCitations(answer: string, hits: SearchHit[]): StoredCitation[] {
  const used = new Set<number>();
  for (const match of answer.matchAll(/\[(\d{1,2})\]/g)) {
    used.add(Number(match[1]));
  }
  const out: StoredCitation[] = [];
  for (const marker of [...used].sort((a, b) => a - b)) {
    const hit = hits[marker - 1];
    if (!hit) continue; // a marker outside the provided context is dropped
    out.push({
      marker,
      documentId: hit.documentId,
      documentTitle: hit.documentTitle,
      chunkId: hit.chunkId,
      snippet: hit.content.slice(0, 240),
    });
  }
  return out;
}

export type AskResult =
  | { conversationId: string; answer: string; citations: StoredCitation[] }
  | { error: "not_configured" | "not_found" | "model_error" };

/**
 * Ask the space assistant. Ownership is enforced via the spaces repository (a
 * foreign space reads as not-found); the conversation + both messages are
 * persisted so the exchange is durable.
 */
export async function askSpaceAssistant(
  db: Db,
  ownerId: string,
  spaceId: string,
  conversationId: string | null,
  question: string,
  callModel: ModelCaller = anthropicCaller,
): Promise<AskResult> {
  if (!features().agent) {
    return { error: "not_configured" };
  }
  const space = await getSpace(db, ownerId, spaceId);
  if (!space) {
    return { error: "not_found" };
  }

  let convId = conversationId;
  if (convId) {
    const existing = await db.query.conversations.findFirst({
      where: and(
        eq(conversations.id, convId),
        eq(conversations.spaceId, space.id),
        eq(conversations.ownerId, ownerId),
      ),
    });
    if (!existing) return { error: "not_found" };
  } else {
    const [created] = await db
      .insert(conversations)
      .values({ spaceId: space.id, ownerId })
      .returning();
    convId = created.id;
  }

  const hits = await searchChunks(db, space.id, question, CONTEXT_CHUNKS);
  // Call the model BEFORE persisting anything: a failing (lit) model call is
  // a typed error and leaves no dangling half-exchange behind.
  let answer: string;
  try {
    answer = await callModel(buildSystemPrompt(hits), question);
  } catch (err) {
    console.error("[assistant] model call failed", err);
    return { error: "model_error" };
  }
  const citations = extractCitations(answer, hits);
  await db.insert(messages).values({ conversationId: convId, role: "user", content: question });
  await db
    .insert(messages)
    .values({ conversationId: convId, role: "assistant", content: answer, citations });
  return { conversationId: convId, answer, citations };
}
