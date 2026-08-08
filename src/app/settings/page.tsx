import { getDb } from "@/db";
import { requireSession } from "@/lib/session";
import { getBillingStatus } from "@/lib/billing";
import { recentJobRuns } from "@/lib/jobs";
import { features } from "@/lib/env";
import { SignOutButton } from "@/components/sign-out-button";
import { BillingSection } from "@/components/billing-section";

export const dynamic = "force-dynamic";

function ModuleCard({ name, on, variable }: { name: string; on: boolean; variable: string }) {
  if (on) {
    return (
      <div className="rounded-lg border border-neutral-200 bg-white p-4 text-sm">
        <span className="font-medium">{name}</span>
        <span className="ml-2 text-emerald-600">connected</span>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-dashed border-neutral-300 p-4 text-sm text-neutral-500">
      {name} · not connected — set <code>{variable}</code> to light this up (see{" "}
      <code>adws/adw_config.json → env_manifest</code>).
    </div>
  );
}

export default async function SettingsPage() {
  const session = await requireSession();
  const db = getDb();
  const billing = await getBillingStatus(db, session.user.id);
  const jobs = await recentJobRuns(db);
  const f = features();
  return (
    <div className="space-y-8">
      <h1 className="text-xl font-semibold">Settings</h1>
      <section className="space-y-2">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">Profile</h2>
        <div className="rounded-lg border border-neutral-200 bg-white p-4">
          <p className="font-medium">{session.user.name}</p>
          <p className="text-sm text-neutral-600">{session.user.email}</p>
          <div className="mt-4">
            <SignOutButton />
          </div>
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
          Assistant
        </h2>
        <ModuleCard name="Assistant (Claude)" on={f.agent} variable="ANTHROPIC_API_KEY" />
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
          Embeddings
        </h2>
        <ModuleCard name="Semantic rerank (Voyage)" on={f.embeddings} variable="VOYAGE_API_KEY" />
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">Billing</h2>
        <BillingSection
          configured={billing.configured}
          subscriptionStatus={billing.subscriptionStatus}
        />
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
          Background jobs
        </h2>
        {jobs.length === 0 ? (
          <p className="text-sm text-neutral-500">
            No job runs yet — the daily digest runs on schedule, and adding a document enqueues
            an event job.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white text-sm">
            {jobs.map((run) => (
              <li key={run.id} className="flex items-center justify-between px-4 py-2">
                <span>
                  <span className="font-medium">{run.jobName}</span>
                  {run.detail && <span className="text-neutral-500"> — {run.detail}</span>}
                </span>
                <span
                  className={run.status === "succeeded" ? "text-emerald-600" : "text-red-600"}
                >
                  {run.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
