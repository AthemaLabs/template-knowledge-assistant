import { PgBoss, type Job } from "pg-boss";
import { desc, eq, gte } from "drizzle-orm";
import { documents, jobRuns } from "@/db/schema";
import type { Db } from "@/db";
import { getDb } from "@/db";

// Job runner (pg-boss over the same Postgres — no Redis). Two exemplar jobs:
// a SCHEDULED daily digest and an EVENT job enqueued when a document is
// ingested. Handlers are pure functions over `Db` (tested on PGlite); pg-boss
// wiring is confined to startJobs(), which runs in-process with the web app
// (started from src/instrumentation.ts when DATABASE_URL is set). Every run
// records a row in job_runs — the history the settings page shows.

export const DAILY_DIGEST_JOB = "daily-digest";
export const DOCUMENT_ADDED_JOB = "document-added";

/** Scheduled exemplar: summarize the last day's corpus growth. */
export async function runDailyDigest(db: Db, now: Date = new Date()): Promise<string> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const recent = await db.query.documents.findMany({
    where: gte(documents.createdAt, since),
  });
  const detail = `${recent.length} document(s) added in the last 24h`;
  await db.insert(jobRuns).values({ jobName: DAILY_DIGEST_JOB, status: "succeeded", detail });
  return detail;
}

/** Event exemplar: react to a newly ingested document. */
export async function runDocumentAdded(db: Db, documentId: string): Promise<string> {
  const doc = await db.query.documents.findFirst({ where: eq(documents.id, documentId) });
  const detail = doc
    ? `indexed "${doc.title}" (${doc.status})`
    : `document ${documentId} no longer exists`;
  await db.insert(jobRuns).values({
    jobName: DOCUMENT_ADDED_JOB,
    status: doc ? "succeeded" : "failed",
    detail,
  });
  return detail;
}

export async function recentJobRuns(db: Db, limit = 10) {
  return db.query.jobRuns.findMany({ orderBy: [desc(jobRuns.ranAt)], limit });
}

// ---------------------------------------------------------------------------
// pg-boss wiring (runtime only — needs a live Postgres).
// ---------------------------------------------------------------------------

let boss: PgBoss | null = null;

export async function startJobs(databaseUrl: string): Promise<void> {
  if (boss !== null) return;
  boss = new PgBoss(databaseUrl);
  boss.on("error", (err: Error) => console.error("[jobs]", err));
  await boss.start();
  await boss.createQueue(DAILY_DIGEST_JOB);
  await boss.createQueue(DOCUMENT_ADDED_JOB);
  await boss.schedule(DAILY_DIGEST_JOB, "0 6 * * *"); // daily, 06:00 UTC
  await boss.work(DAILY_DIGEST_JOB, async () => {
    await runDailyDigest(getDb());
  });
  await boss.work(
    DOCUMENT_ADDED_JOB,
    { batchSize: 1 },
    async ([job]: Job<{ documentId: string }>[]) => {
      await runDocumentAdded(getDb(), job.data.documentId);
    },
  );
  console.log("[jobs] runner started");
}

/**
 * Enqueue the document-added job. No-ops quietly when the runner isn't up
 * (tests, builds) — job delivery is best-effort by design; retries are
 * pg-boss's default policy once enqueued.
 */
export async function enqueueDocumentAdded(documentId: string): Promise<void> {
  if (boss === null) return;
  await boss.send(DOCUMENT_ADDED_JOB, { documentId });
}
