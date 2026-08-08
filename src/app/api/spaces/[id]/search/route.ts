import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError, requireApiSession } from "@/lib/api";
import { getSpace } from "@/lib/spaces";
import { searchChunks } from "@/lib/retrieval";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Owner search: `?q=` over the space's chunks. Secretless by construction. */
export async function GET(req: Request, { params }: Params) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { id } = await params;
  const space = await getSpace(getDb(), session.user.id, id);
  if (!space) return jsonError(404, "not_found");
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (!q.trim() || q.length > 500) return jsonError(400, "invalid_query");
  const hits = await searchChunks(getDb(), space.id, q);
  return NextResponse.json({ hits });
}
