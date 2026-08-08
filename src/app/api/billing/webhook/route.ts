import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jsonError } from "@/lib/api";
import { handleWebhookEvent, verifyWebhook } from "@/lib/billing";
import { features } from "@/lib/env";

export const dynamic = "force-dynamic";

// Stripe → app. No session (Stripe calls this); authentication is the
// signature check against STRIPE_WEBHOOK_SECRET. The raw body bytes must be
// used for verification — do not parse before verifying.
export async function POST(req: Request) {
  if (!features().billing) return jsonError(503, "not_configured");
  const signature = req.headers.get("stripe-signature");
  if (!signature) return jsonError(400, "missing_signature");
  const payload = await req.text();
  let event;
  try {
    event = await verifyWebhook(payload, signature);
  } catch {
    return jsonError(400, "invalid_signature");
  }
  await handleWebhookEvent(getDb(), event);
  return NextResponse.json({ received: true });
}
