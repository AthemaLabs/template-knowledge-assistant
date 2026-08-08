import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError, parseBody, requireApiSession } from "@/lib/api";
import { deleteSpace, getSpace, spaceUpdateSchema, updateSpace } from "@/lib/spaces";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const space = await getSpace(getDb(), session.user.id, id);
  if (!space) return jsonError(404, "not_found");
  return NextResponse.json({ space });
}

export async function PATCH(req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const { value, response: bad } = await parseBody(req, spaceUpdateSchema);
  if (!value) return bad;
  const updated = await updateSpace(getDb(), session.user.id, id, value);
  if (!updated) return jsonError(404, "not_found");
  return NextResponse.json({ space: updated });
}

export async function DELETE(_req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const deleted = await deleteSpace(getDb(), session.user.id, id);
  if (!deleted) return jsonError(404, "not_found");
  return NextResponse.json({ ok: true });
}
