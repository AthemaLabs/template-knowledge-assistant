import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError } from "@/lib/api";
import { getSpaceByShareToken } from "@/lib/spaces";
import { searchChunks } from "@/lib/retrieval";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };

/**
 * Public share-link search — the token IS the permission (no session). Read
 * only: search never mutates, and the shared surface deliberately exposes
 * nothing else (chat stays a signed-in feature — a public model-call endpoint
 * would be an abuse vector).
 */
export async function GET(req: Request, { params }: Params) {
  const { token } = await params;
  const space = await getSpaceByShareToken(getDb(), token);
  if (!space) return jsonError(404, "not_found");
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (!q.trim() || q.length > 500) return jsonError(400, "invalid_query");
  const hits = await searchChunks(getDb(), space.id, q);
  return NextResponse.json({ hits });
}
