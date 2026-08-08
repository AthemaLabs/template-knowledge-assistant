"use client";

import { useState } from "react";

type Props = {
  configured: boolean;
  subscriptionStatus: string | null;
};

export function BillingSection({ configured, subscriptionStatus }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!configured) {
    return (
      <div className="rounded-lg border border-dashed border-neutral-300 p-4 text-sm text-neutral-500">
        Billing · not connected — set <code>STRIPE_SECRET_KEY</code> and{" "}
        <code>STRIPE_WEBHOOK_SECRET</code> to light this up (see{" "}
        <code>adws/adw_config.json → env_manifest</code>).
      </div>
    );
  }

  async function subscribe() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/billing/checkout", { method: "POST" });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.detail ?? body?.error ?? `Request failed (${res.status})`);
      return;
    }
    const body = await res.json();
    window.location.href = body.url;
  }

  return (
    <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4">
      <p className="text-sm">
        Subscription:{" "}
        <span className="font-medium">{subscriptionStatus ?? "none"}</span>
      </p>
      {subscriptionStatus === "active" ? (
        // Managing an active subscription needs a Stripe billing-portal
        // session (not built yet) — re-running checkout would invite a
        // duplicate subscription, so no button here.
        <p className="text-sm text-neutral-500">
          Manage or cancel from the Stripe customer portal (billing-portal route not wired yet).
        </p>
      ) : (
        <button
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
          disabled={busy}
          onClick={subscribe}
        >
          {busy ? "…" : "Subscribe"}
        </button>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
