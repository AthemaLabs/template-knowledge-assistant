import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { parseBody, requireApiSession } from "@/lib/api";
import { createSpace, listSpaces, spaceCreateSchema } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export async function GET() {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const rows = await listSpaces(getDb(), session.user.id);
  return NextResponse.json({ spaces: rows });
}

export async function POST(req: Request) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  const { value, response: bad } = await parseBody(req, spaceCreateSchema);
  if (!value) return bad;
  const created = await createSpace(getDb(), session.user.id, value);
  return NextResponse.json({ space: created }, { status: 201 });
}
