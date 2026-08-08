import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { spaces } from "@/db/schema";
import type { Db } from "@/db";

// The exemplar entity's typed core: zod input schemas + a session-scoped
// repository. Every entity you add follows this shape — inputs validated at
// the edge, every query scoped to the owner (ownership is enforced here, not
// in the routes), `Db` injected so tests run on PGlite.
//
// Sharing is a capability URL: `shareToken` set = link sharing on; the token
// IS the permission. Regenerating (or disabling) revokes every old link.

export const spaceCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
});

export const spaceUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: "empty update" });

export type SpaceCreate = z.infer<typeof spaceCreateSchema>;
export type SpaceUpdate = z.infer<typeof spaceUpdateSchema>;
export type Space = typeof spaces.$inferSelect;

// Ids come straight from URLs; a malformed one must read as not-found, never
// as a Postgres uuid-cast error surfacing as a 500.
const uuidSchema = z.string().uuid();

function isValidId(id: string): boolean {
  return uuidSchema.safeParse(id).success;
}

export async function listSpaces(db: Db, ownerId: string): Promise<Space[]> {
  return db.query.spaces.findMany({
    where: eq(spaces.ownerId, ownerId),
    orderBy: [desc(spaces.createdAt)],
  });
}

export async function getSpace(db: Db, ownerId: string, id: string): Promise<Space | null> {
  if (!isValidId(id)) return null;
  const row = await db.query.spaces.findFirst({
    where: and(eq(spaces.id, id), eq(spaces.ownerId, ownerId)),
  });
  return row ?? null;
}

export async function createSpace(db: Db, ownerId: string, input: SpaceCreate): Promise<Space> {
  const [row] = await db
    .insert(spaces)
    .values({ ownerId, name: input.name, description: input.description })
    .returning();
  return row;
}

export async function updateSpace(
  db: Db,
  ownerId: string,
  id: string,
  patch: SpaceUpdate,
): Promise<Space | null> {
  if (!isValidId(id)) return null;
  const [row] = await db
    .update(spaces)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(spaces.id, id), eq(spaces.ownerId, ownerId)))
    .returning();
  return row ?? null;
}

export async function deleteSpace(db: Db, ownerId: string, id: string): Promise<boolean> {
  if (!isValidId(id)) return false;
  const rows = await db
    .delete(spaces)
    .where(and(eq(spaces.id, id), eq(spaces.ownerId, ownerId)))
    .returning({ id: spaces.id });
  return rows.length > 0;
}

/** Turn link sharing on (idempotent: an existing token is kept). */
export async function enableShare(db: Db, ownerId: string, id: string): Promise<Space | null> {
  const space = await getSpace(db, ownerId, id);
  if (!space) return null;
  if (space.shareToken) return space;
  const token = randomBytes(24).toString("base64url");
  const [row] = await db
    .update(spaces)
    .set({ shareToken: token, updatedAt: new Date() })
    .where(and(eq(spaces.id, id), eq(spaces.ownerId, ownerId)))
    .returning();
  return row ?? null;
}

/** Turn link sharing off — every previously shared link stops resolving. */
export async function disableShare(db: Db, ownerId: string, id: string): Promise<Space | null> {
  if (!isValidId(id)) return null;
  const [row] = await db
    .update(spaces)
    .set({ shareToken: null, updatedAt: new Date() })
    .where(and(eq(spaces.id, id), eq(spaces.ownerId, ownerId)))
    .returning();
  return row ?? null;
}

/** Resolve a share token (the public read surface). Unknown token = null. */
export async function getSpaceByShareToken(db: Db, token: string): Promise<Space | null> {
  if (!token || token.length > 200) return null;
  const row = await db.query.spaces.findFirst({ where: eq(spaces.shareToken, token) });
  return row ?? null;
}
