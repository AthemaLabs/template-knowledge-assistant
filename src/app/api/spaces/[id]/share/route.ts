import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError, requireApiSession } from "@/lib/api";
import { disableShare, enableShare } from "@/lib/spaces";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Turn link sharing on (idempotent). The token is the capability. */
export async function POST(_req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const space = await enableShare(getDb(), session.user.id, id);
  if (!space) return jsonError(404, "not_found");
  return NextResponse.json({ shareToken: space.shareToken });
}

/** Turn link sharing off — old links stop resolving immediately. */
export async function DELETE(_req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const space = await disableShare(getDb(), session.user.id, id);
  if (!space) return jsonError(404, "not_found");
  return NextResponse.json({ ok: true });
}
