import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { stripeCustomers } from "@/db/schema";
import type { Db } from "@/db";
import { env, features } from "@/lib/env";

// Billing module (Stripe) — installed but DARK until STRIPE_SECRET_KEY +
// STRIPE_WEBHOOK_SECRET are connected (see adws/adw_config.json →
// env_manifest). Every entry point checks `features().billing` and returns an
// honest `not_configured` instead of crashing; the app and its whole test
// suite work with no keys. Use restricted, TEST-MODE keys to start.

export class BillingNotConfiguredError extends Error {
  constructor(detail = "Stripe keys are not connected") {
    super(detail);
    this.name = "BillingNotConfiguredError";
  }
}

let stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (!features().billing) {
    throw new BillingNotConfiguredError();
  }
  if (stripe === null) {
    stripe = new Stripe(env().STRIPE_SECRET_KEY!);
  }
  return stripe;
}

/** Test seam: reset the cached client after mutating env. */
export function resetBillingClient(): void {
  stripe = null;
}

export type BillingStatus = {
  configured: boolean;
  subscriptionStatus: string | null;
};

export async function getBillingStatus(db: Db, userId: string): Promise<BillingStatus> {
  if (!features().billing) {
    return { configured: false, subscriptionStatus: null };
  }
  const row = await db.query.stripeCustomers.findFirst({
    where: eq(stripeCustomers.userId, userId),
  });
  return { configured: true, subscriptionStatus: row?.subscriptionStatus ?? null };
}

/** Find-or-create the Stripe customer mapped to this user. */
export async function ensureStripeCustomer(
  db: Db,
  user: { id: string; email: string; name: string },
): Promise<string> {
  const existing = await db.query.stripeCustomers.findFirst({
    where: eq(stripeCustomers.userId, user.id),
  });
  if (existing) return existing.stripeCustomerId;
  const customer = await getStripe().customers.create({
    email: user.email,
    name: user.name,
    metadata: { appUserId: user.id },
  });
  await db
    .insert(stripeCustomers)
    .values({ userId: user.id, stripeCustomerId: customer.id })
    .onConflictDoNothing({ target: stripeCustomers.userId });
  // Re-read after the conflict-tolerant insert: under a concurrent create the
  // loser must return the STORED customer id (the one the webhook will match),
  // not its own orphan.
  const stored = await db.query.stripeCustomers.findFirst({
    where: eq(stripeCustomers.userId, user.id),
  });
  return stored?.stripeCustomerId ?? customer.id;
}

/** Start a subscription checkout. Requires STRIPE_PRICE_ID (the plan to sell). */
export async function createCheckoutSession(
  db: Db,
  user: { id: string; email: string; name: string },
  baseUrl: string,
): Promise<string> {
  const priceId = env().STRIPE_PRICE_ID;
  if (!priceId) {
    throw new BillingNotConfiguredError("STRIPE_PRICE_ID is not set");
  }
  const customerId = await ensureStripeCustomer(db, user);
  const session = await getStripe().checkout.sessions.create({
    customer: customerId,
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${baseUrl}/settings?billing=success`,
    cancel_url: `${baseUrl}/settings?billing=cancelled`,
  });
  if (!session.url) {
    throw new Error("Stripe returned no checkout URL");
  }
  return session.url;
}

/** Verify a webhook payload's signature and return the typed event. Throws on tamper. */
export async function verifyWebhook(payload: string, signature: string): Promise<Stripe.Event> {
  return getStripe().webhooks.constructEventAsync(
    payload,
    signature,
    env().STRIPE_WEBHOOK_SECRET!,
  );
}

/**
 * Apply a verified webhook event. Only the subscription lifecycle is handled —
 * the webhook is the single writer of `stripe_customers.subscription_*`.
 * Returns true when the event changed state.
 */
export async function handleWebhookEvent(db: Db, event: Stripe.Event): Promise<boolean> {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
      const status = event.type === "customer.subscription.deleted" ? "canceled" : sub.status;
      const rows = await db
        .update(stripeCustomers)
        .set({ subscriptionId: sub.id, subscriptionStatus: status, updatedAt: new Date() })
        .where(eq(stripeCustomers.stripeCustomerId, customerId))
        .returning({ userId: stripeCustomers.userId });
      return rows.length > 0;
    }
    default:
      return false;
  }
}
