import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BillingNotConfiguredError,
  getBillingStatus,
  getStripe,
  handleWebhookEvent,
  resetBillingClient,
  verifyWebhook,
} from "./billing";
import { resetEnvCache } from "./env";
import { createTestDb, createTestUser, type TestDb } from "@/test/db";
import * as schema from "@/db/schema";

const WEBHOOK_SECRET = "whsec_test_secret";

function withStripeEnv() {
  process.env.STRIPE_SECRET_KEY = "sk_test_offline_dummy";
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  resetEnvCache();
  resetBillingClient();
}

function clearStripeEnv() {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  resetEnvCache();
  resetBillingClient();
}

function subscriptionEvent(customerId: string, status = "active") {
  return JSON.stringify({
    id: "evt_test_1",
    object: "event",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_test_1", object: "subscription", customer: customerId, status } },
  });
}

describe("billing (dark — the installed-but-dark law)", () => {
  afterEach(clearStripeEnv);

  it("getStripe refuses honestly with zero keys", () => {
    clearStripeEnv();
    expect(() => getStripe()).toThrow(BillingNotConfiguredError);
  });

  it("status reports not-configured without touching the db", async () => {
    clearStripeEnv();
    const { db, close } = await createTestDb();
    try {
      expect(await getBillingStatus(db, "anyone")).toEqual({
        configured: false,
        subscriptionStatus: null,
      });
    } finally {
      await close();
    }
  });
});

describe("billing webhook (signature verify + state write, offline)", () => {
  let db: TestDb;
  let close: () => Promise<void>;

  beforeEach(async () => {
    withStripeEnv();
    ({ db, close } = await createTestDb());
  });

  afterEach(async () => {
    await close();
    clearStripeEnv();
  });

  it("accepts a correctly signed payload and records subscription state", async () => {
    const user = await createTestUser(db);
    await db
      .insert(schema.stripeCustomers)
      .values({ userId: user, stripeCustomerId: "cus_test_1" });

    const payload = subscriptionEvent("cus_test_1");
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: WEBHOOK_SECRET,
    });
    const event = await verifyWebhook(payload, signature);
    expect(await handleWebhookEvent(db, event)).toBe(true);

    const status = await getBillingStatus(db, user);
    expect(status).toEqual({ configured: true, subscriptionStatus: "active" });
  });

  it("rejects a tampered payload", async () => {
    const payload = subscriptionEvent("cus_test_1");
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_wrong_secret",
    });
    await expect(verifyWebhook(payload, signature)).rejects.toThrow();
  });

  it("ignores events for unknown customers and unrelated types", async () => {
    const unknown = await verifyWebhook(
      subscriptionEvent("cus_who"),
      Stripe.webhooks.generateTestHeaderString({
        payload: subscriptionEvent("cus_who"),
        secret: WEBHOOK_SECRET,
      }),
    );
    expect(await handleWebhookEvent(db, unknown)).toBe(false);
  });
});
