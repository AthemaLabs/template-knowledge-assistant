import { NextResponse } from "next/server";
import type { ZodType } from "zod";
import { getSession } from "@/lib/session";

// Typed-API conventions for route handlers: one way to reject, one way to
// parse. Handlers stay thin — session check + parse here, behavior in the
// entity's repository module.

export function jsonError(status: number, error: string, detail?: unknown) {
  return NextResponse.json({ error, ...(detail !== undefined ? { detail } : {}) }, { status });
}

/** Session gate for API routes: returns the session or a ready 401 response. */
export async function requireApiSession() {
  const session = await getSession();
  if (!session) {
    return { session: null, response: jsonError(401, "unauthenticated") } as const;
  }
  return { session, response: null } as const;
}

/** Parse a JSON body against a schema: typed value or a ready 400 response. */
export async function parseBody<T>(req: Request, schema: ZodType<T>) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { value: null, response: jsonError(400, "invalid_json") } as const;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      value: null,
      response: jsonError(400, "invalid_body", parsed.error.issues),
    } as const;
  }
  return { value: parsed.data, response: null } as const;
}
