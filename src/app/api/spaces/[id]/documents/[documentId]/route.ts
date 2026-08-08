import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError, requireApiSession } from "@/lib/api";
import { deleteDocument } from "@/lib/documents";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; documentId: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id, documentId } = await params;
  const deleted = await deleteDocument(getDb(), session.user.id, id, documentId);
  if (!deleted) return jsonError(404, "not_found");
  return NextResponse.json({ ok: true });
}
