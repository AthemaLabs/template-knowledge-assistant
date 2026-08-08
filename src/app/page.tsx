import Link from "next/link";
import { APP_NAME } from "@/lib/app-name";
import { features } from "@/lib/env";

// Feature chips reflect the RUNTIME environment (modules light up when keys
// land), so this page must not be prerendered with build-time env.
export const dynamic = "force-dynamic";

function FeatureChip({ name, on }: { name: string; on: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
        on
          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
          : "border-neutral-200 bg-neutral-50 text-neutral-500"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${on ? "bg-emerald-500" : "bg-neutral-300"}`} />
      {name}
      {!on && <span className="text-neutral-400">· not connected</span>}
    </span>
  );
}

export default function Home() {
  const f = features();
  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
        <p className="mt-2 max-w-prose text-neutral-600">
          Chat with your corpus: create spaces, add documents, and search them instantly —
          full-text retrieval works with zero keys. Connect the assistant for grounded answers
          with citations, and embeddings for semantic rerank. Make it yours by kicking off runs.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
          What&apos;s wired
        </h2>
        <div className="flex flex-wrap gap-2">
          <FeatureChip name="Auth" on />
          <FeatureChip name="Postgres + migrations" on />
          <FeatureChip name="Spaces + documents (exemplar)" on />
          <FeatureChip name="Full-text search" on />
          <FeatureChip name="Background jobs" on />
          <FeatureChip name="Assistant (Claude)" on={f.agent} />
          <FeatureChip name="Embeddings (Voyage)" on={f.embeddings} />
          <FeatureChip name="Billing (Stripe)" on={f.billing} />
          <FeatureChip name="Telemetry" on={f.telemetry} />
        </div>
        <p className="text-sm text-neutral-500">
          Grey modules are installed but dark — the app runs fine without them. Connect their
          keys (see <code>adws/adw_config.json → env_manifest</code>) to light them up.
        </p>
      </section>
      <section>
        <Link
          href="/spaces"
          className="inline-block rounded-md bg-neutral-900 px-4 py-2 text-sm text-white hover:bg-neutral-700"
        >
          Open spaces →
        </Link>
      </section>
    </div>
  );
}
