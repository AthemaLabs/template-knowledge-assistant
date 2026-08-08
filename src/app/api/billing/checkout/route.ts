import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError, requireApiSession } from "@/lib/api";
import { BillingNotConfiguredError, createCheckoutSession } from "@/lib/billing";
import { env, features } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { session, response } = await requireApiSession();
  if (!session) return response;
  if (!features().billing) return jsonError(503, "not_configured");
  try {
    // Success/cancel URLs: prefer the configured public base URL — behind a
    // proxy the request origin can be an internal http address.
    const baseUrl = env().BETTER_AUTH_URL ?? new URL(req.url).origin;
    const url = await createCheckoutSession(getDb(), session.user, baseUrl);
    return NextResponse.json({ url });
  } catch (err) {
    if (err instanceof BillingNotConfiguredError) {
      return jsonError(503, "not_configured", err.message);
    }
    throw err;
  }
}
