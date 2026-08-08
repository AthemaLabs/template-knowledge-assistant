import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Auth (Better Auth) — column names match Better Auth's generated schema; do
// not rename these without regenerating through the Better Auth CLI.
// ---------------------------------------------------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull(),
  image: text("image"),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_userId_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
  },
  (t) => [index("account_userId_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// ---------------------------------------------------------------------------
// The exemplar vertical: spaces → documents → chunks → grounded chat. This is
// the teaching artifact — each entity follows the same shape (owner-scoped,
// cascade delete, an owner/parent index). Add your own entities by following
// exactly this pattern.
// ---------------------------------------------------------------------------

/** A space is the corpus + permission unit: documents live in a space, chat
 * is grounded in a space, and sharing happens per space (a nullable
 * capability token — set = link sharing on; regenerate to revoke). */
export const spaces = pgTable(
  "spaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    shareToken: text("share_token"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("spaces_owner_idx").on(t.ownerId),
    uniqueIndex("spaces_share_token_idx").on(t.shareToken),
  ],
);

/** A document is the ingestion unit: pasted/uploaded text, chunked + indexed
 * synchronously at add time (status records the outcome honestly). */
export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    content: text("content").notNull(),
    status: text("status", { enum: ["indexed", "failed"] })
      .notNull()
      .default("indexed"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("documents_space_idx").on(t.spaceId)],
);

/** A chunk is the retrieval unit. `spaceId` is denormalized so search scopes
 * in one hop; the GIN expression index is what makes full-text search real
 * (zero-secret retrieval — the always-on half of the RAG seam). `embedding`
 * is filled only when the embeddings module is lit (jsonb vector — personal
 * corpus scale; swap to pgvector when a corpus outgrows it). */
export const chunks = pgTable(
  "chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    content: text("content").notNull(),
    embedding: jsonb("embedding").$type<number[]>(),
  },
  (t) => [
    index("chunks_space_idx").on(t.spaceId),
    index("chunks_document_idx").on(t.documentId),
    index("chunks_fts_idx").using("gin", sql`to_tsvector('english', ${t.content})`),
  ],
);

/** Grounded chat: conversations per space, messages carrying the citations
 * the assistant answered with (jsonb `[{marker, documentId, chunkId, ...}]` —
 * the contract src/lib/assistant.ts writes and the chat panel renders). */
export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("conversations_space_idx").on(t.spaceId)],
);

export type StoredCitation = {
  marker: number;
  documentId: string;
  documentTitle: string;
  chunkId: string;
  snippet: string;
};

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    citations: jsonb("citations").$type<StoredCitation[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId)],
);

// ---------------------------------------------------------------------------
// Billing module (dark until Stripe keys are connected): the user ↔ Stripe
// customer mapping plus the latest known subscription state, written only by
// the signature-verified webhook.
// ---------------------------------------------------------------------------

export const stripeCustomers = pgTable(
  "stripe_customers",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    stripeCustomerId: text("stripe_customer_id").notNull().unique(),
    subscriptionId: text("subscription_id"),
    subscriptionStatus: text("subscription_status"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("stripe_customers_customer_idx").on(t.stripeCustomerId)],
);

// ---------------------------------------------------------------------------
// Job runner: a small app-owned run history (pg-boss keeps its own internal
// schema; this is the surface the app reads).
// ---------------------------------------------------------------------------

export const jobRuns = pgTable(
  "job_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobName: text("job_name").notNull(),
    status: text("status", { enum: ["succeeded", "failed"] }).notNull(),
    detail: text("detail"),
    ranAt: timestamp("ran_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("job_runs_ran_at_idx").on(t.ranAt)],
);
