import { describe, expect, it } from "vitest";
import { createTestDb, createTestUser } from "@/test/db";
import { createSpace } from "./spaces";
import { ingestDocument } from "./documents";
import {
  DAILY_DIGEST_JOB,
  DOCUMENT_ADDED_JOB,
  enqueueDocumentAdded,
  recentJobRuns,
  runDailyDigest,
  runDocumentAdded,
} from "./jobs";

describe("job handlers (pure cores over PGlite; pg-boss wiring is runtime-only)", () => {
  it("daily digest counts recent documents and records a run", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      await ingestDocument(db, space.id, { title: "Fresh", content: "hello" });
      const detail = await runDailyDigest(db);
      expect(detail).toContain("1 document(s)");
      const runs = await recentJobRuns(db);
      expect(runs).toHaveLength(1);
      expect(runs[0].jobName).toBe(DAILY_DIGEST_JOB);
      expect(runs[0].status).toBe("succeeded");
    } finally {
      await close();
    }
  });

  it("document-added job records success for a live document and failure for a vanished one", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      const doc = await ingestDocument(db, space.id, { title: "Sapling", content: "x" });
      await runDocumentAdded(db, doc.id);
      await runDocumentAdded(db, "00000000-0000-0000-0000-000000000000");
      const runs = await recentJobRuns(db);
      expect(runs.map((r) => [r.jobName, r.status])).toEqual([
        [DOCUMENT_ADDED_JOB, "failed"],
        [DOCUMENT_ADDED_JOB, "succeeded"],
      ]);
    } finally {
      await close();
    }
  });

  it("enqueue is a quiet no-op when the runner is not started", async () => {
    await expect(enqueueDocumentAdded("any-id")).resolves.toBeUndefined();
  });
});
