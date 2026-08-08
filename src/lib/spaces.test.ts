import { describe, expect, it } from "vitest";
import { createTestDb, createTestUser } from "@/test/db";
import {
  createSpace,
  deleteSpace,
  disableShare,
  enableShare,
  getSpace,
  getSpaceByShareToken,
  listSpaces,
  updateSpace,
} from "./spaces";

describe("spaces repository (owner-scoped, PGlite)", () => {
  it("create → get → list round-trip", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const created = await createSpace(db, owner, { name: "Docs", description: "Team docs" });
      const found = await getSpace(db, owner, created.id);
      expect(found?.name).toBe("Docs");
      const all = await listSpaces(db, owner);
      expect(all).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("ownership isolation: a foreign space reads as not-found everywhere", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db, "owner");
      const stranger = await createTestUser(db, "stranger");
      const space = await createSpace(db, owner, { name: "Private" });
      expect(await getSpace(db, stranger, space.id)).toBeNull();
      expect(await updateSpace(db, stranger, space.id, { name: "Stolen" })).toBeNull();
      expect(await deleteSpace(db, stranger, space.id)).toBe(false);
      expect(await enableShare(db, stranger, space.id)).toBeNull();
      expect(await listSpaces(db, stranger)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("a malformed id reads as not-found, never a 500", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      expect(await getSpace(db, owner, "not-a-uuid")).toBeNull();
      expect(await deleteSpace(db, owner, "not-a-uuid")).toBe(false);
    } finally {
      await close();
    }
  });

  it("share lifecycle: enable is idempotent, disable revokes resolution", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Shared" });
      const on = await enableShare(db, owner, space.id);
      expect(on?.shareToken).toBeTruthy();
      const again = await enableShare(db, owner, space.id);
      expect(again?.shareToken).toBe(on?.shareToken); // idempotent
      const resolved = await getSpaceByShareToken(db, on!.shareToken!);
      expect(resolved?.id).toBe(space.id);
      await disableShare(db, owner, space.id);
      expect(await getSpaceByShareToken(db, on!.shareToken!)).toBeNull();
    } finally {
      await close();
    }
  });

  it("unknown share tokens resolve to null", async () => {
    const { db, close } = await createTestDb();
    try {
      expect(await getSpaceByShareToken(db, "nope")).toBeNull();
      expect(await getSpaceByShareToken(db, "")).toBeNull();
    } finally {
      await close();
    }
  });
});
