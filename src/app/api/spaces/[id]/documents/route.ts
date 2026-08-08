import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError, parseBody, requireApiSession } from "@/lib/api";
import { addDocument, documentCreateSchema, listDocuments } from "@/lib/documents";
import { enqueueDocumentAdded } from "@/lib/jobs";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const rows = await listDocuments(getDb(), session.user.id, id);
  if (rows === null) return jsonError(404, "not_found");
  return NextResponse.json({ documents: rows });
}

export async function POST(req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const { value, response: bad } = await parseBody(req, documentCreateSchema);
  if (!value) return bad;
  const created = await addDocument(getDb(), session.user.id, id, value);
  if (!created) return jsonError(404, "not_found");
  await enqueueDocumentAdded(created.id);
  return NextResponse.json({ document: created }, { status: 201 });
}
