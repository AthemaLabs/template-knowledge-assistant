import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { chunks, documents } from "@/db/schema";
import type { Db } from "@/db";
import { getSpace } from "@/lib/spaces";
import { chunkText } from "@/lib/retrieval";
import { embedTexts } from "@/lib/embeddings";

// Documents: the ingestion unit. Ingestion is SYNCHRONOUS and deterministic —
// store → chunk → (optionally embed) → index in one request — so the corpus
// is searchable the moment the add returns, e2e journeys never poll, and
// there is no queue to operate. Move to a job-runner pipeline only when
// ingestion outgrows the request (PDF parsing, big uploads) — see CLAUDE.md.

export const documentCreateSchema = z.object({
  title: z.string().trim().min(1).max(300),
  // Pasted/uploaded text. 500k chars keeps the synchronous path honest.
  content: z.string().trim().min(1).max(500_000),
});

export type DocumentCreate = z.infer<typeof documentCreateSchema>;
export type Document = typeof documents.$inferSelect;

const uuidSchema = z.string().uuid();

function isValidId(id: string): boolean {
  return uuidSchema.safeParse(id).success;
}

/**
 * Ingest a document into a space the caller has already resolved (the auth
 * hook and seed use this directly; the API path goes through `addDocument`).
 * Embeddings are best-effort: a dark or failing embeddings module leaves
 * null vectors and retrieval stays lexical — never a failed ingest.
 */
export async function ingestDocument(
  db: Db,
  spaceId: string,
  input: DocumentCreate,
): Promise<Document> {
  const [doc] = await db
    .insert(documents)
    .values({ spaceId, title: input.title, content: input.content })
    .returning();
  try {
    const pieces = chunkText(input.content);
    let vectors: number[][] | null = null;
    try {
      vectors = await embedTexts(pieces, "document");
    } catch {
      vectors = null; // fail-soft: lexical-only chunks
    }
    if (pieces.length > 0) {
      await db.insert(chunks).values(
        pieces.map((content, seq) => ({
          documentId: doc.id,
          spaceId,
          seq,
          content,
          embedding: vectors?.[seq] ?? null,
        })),
      );
    }
    return doc;
  } catch (err) {
    // Chunk/index failure is recorded honestly instead of leaving a document
    // that silently never turns up in search.
    const [failed] = await db
      .update(documents)
      .set({ status: "failed" })
      .where(eq(documents.id, doc.id))
      .returning();
    console.error("[documents] ingest failed", err);
    return failed;
  }
}

/** The API path: ownership-checked add (a foreign space reads as not-found). */
export async function addDocument(
  db: Db,
  ownerId: string,
  spaceId: string,
  input: DocumentCreate,
): Promise<Document | null> {
  const space = await getSpace(db, ownerId, spaceId);
  if (!space) return null;
  return ingestDocument(db, space.id, input);
}

export async function listDocuments(
  db: Db,
  ownerId: string,
  spaceId: string,
): Promise<Document[] | null> {
  const space = await getSpace(db, ownerId, spaceId);
  if (!space) return null;
  return db.query.documents.findMany({
    where: eq(documents.spaceId, space.id),
    orderBy: [desc(documents.createdAt)],
  });
}

export async function deleteDocument(
  db: Db,
  ownerId: string,
  spaceId: string,
  documentId: string,
): Promise<boolean> {
  if (!isValidId(documentId)) return false;
  const space = await getSpace(db, ownerId, spaceId);
  if (!space) return false;
  const rows = await db
    .delete(documents)
    .where(and(eq(documents.id, documentId), eq(documents.spaceId, space.id)))
    .returning({ id: documents.id });
  return rows.length > 0;
}
