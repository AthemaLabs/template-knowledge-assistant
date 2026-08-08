import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { jsonError, parseBody, requireApiSession } from "@/lib/api";
import { askSpaceAssistant } from "@/lib/assistant";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const chatSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  conversationId: z.string().uuid().nullable().optional(),
});

export async function POST(req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const { value, response: bad } = await parseBody(req, chatSchema);
  if (!value) return bad;
  const result = await askSpaceAssistant(
    getDb(),
    session.user.id,
    id,
    value.conversationId ?? null,
    value.question,
  );
  if ("error" in result) {
    if (result.error === "not_configured") return jsonError(503, "not_configured");
    if (result.error === "model_error") return jsonError(502, "model_error");
    return jsonError(404, "not_found");
  }
  return NextResponse.json(result);
}
