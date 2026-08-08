# {{APP_NAME}}

> A knowledge assistant on the athema foundation: spaces of documents, deterministic ingestion (chunk → full-text index), grounded chat with citations, and installed-but-dark assistant/embeddings/billing modules. Next.js (App Router) + strict TypeScript + Tailwind, Postgres via Drizzle, Better Auth. This file is written as **extension conventions** — how to add things in THIS codebase — because that's what makes every change cheap, consistent, and on-pattern. Keep it current as the app grows.

## Layout

- `src/app/` — pages + API routes (App Router). Signed-in pages call `requireSession()`; API routes call `requireApiSession()`; `/s/[token]` + `/api/shared/*` are the token-gated public share surface.
- `src/lib/` — one module per concern: `env.ts` (validated env + the dark-module flags), `auth.ts` (Better Auth, the only auth coupling point), `session.ts` (gates), `api.ts` (route conventions), `spaces.ts` / `documents.ts` (the exemplar vertical's repositories), `retrieval.ts` (chunker + search — THE retrieval seam), `embeddings.ts` / `assistant.ts` / `billing.ts` / `jobs.ts` (optional modules).
- `src/db/` — `schema.ts` (Drizzle), `index.ts` (lazy pool + the injectable `Db` type), committed migrations in `drizzle/`, `apply-migrations.ts` (shared by the `db:migrate` script and the boot-time auto-migrate in `src/instrumentation.ts`), `seed.ts`.
- `src/test/db.ts` — PGlite test databases: real Postgres semantics, in-process, zero services; every DB-backed test also exercises the migration set.
- `adws/adw_config.json` — the athema config surface, including `env_manifest` (which variables light which modules).

## How to add an entity

Follow `spaces` exactly — it exists to be copied:

1. Table in `src/db/schema.ts` (owner-scoped: `ownerId` referencing `user.id`, cascade delete, an owner index).
2. `npm run db:generate` → a new SQL migration lands in `drizzle/` — commit it. Apply locally with `npm run db:migrate`.
3. Repository module in `src/lib/<entity>.ts`: zod input schemas + functions taking `(db: Db, ownerId, ...)`. **Ownership is enforced in the repository** (every query filters by owner), never in routes.
4. API routes under `src/app/api/<entity>/` using `requireApiSession()` + `parseBody()` from `src/lib/api.ts`. Thin handlers; behavior in the repository.
5. UI pages under `src/app/<entity>/` (server components calling the repository; small client components for forms, talking to the typed API).
6. Tests in `src/lib/<entity>.test.ts` over `createTestDb()` — include an ownership-isolation test.
7. Register an e2e journey in `.claude/commands/e2e/journeys.json` with a flow file covering the new vertical.

## How to extend ingestion & retrieval

Everything retrieval stays behind `src/lib/retrieval.ts` — callers never see the strategy.

- **New source formats** (PDF, HTML, URLs): parse to plain text in `src/lib/documents.ts` BEFORE `chunkText` — the chunker and index stay format-agnostic. Ingestion is synchronous by design (searchable on return, no queue to operate); move it to a `jobs.ts` pipeline only when parsing outgrows the request, and keep the document `status` honest while you do.
- **Chunking changes**: `chunkText` must stay pure and deterministic (same input → same chunks) — its tests pin that. Re-ingest existing documents after changing it.
- **Retrieval strategy** (hybrid weighting, pgvector at scale, a reranker): change `searchChunks` internals; keep the `SearchHit` shape stable — the UI and the assistant both consume it.
- **The citations contract is load-bearing**: `assistant.ts` numbers context blocks `[1]…[n]` in the prompt and parses those markers back into stored citations the chat panel renders. Change prompt and parser together, never one side.
- **Share links are capability URLs**: the token IS the permission (read-only search). Regenerate to revoke. The shared surface deliberately excludes chat — a public model-call endpoint is an abuse vector; add member-level permissions instead if sharing needs to grow.

## How to add a page

Server component by default; call `requireSession()` if it's a signed-in surface and add `export const dynamic = "force-dynamic"` when it reads per-request data. Add the nav link in `src/app/layout.tsx`.

## How to add an env-dependent module

The installed-but-dark law: the app must always boot, demo, and pass its whole test suite with zero secrets.

1. Add the variable(s) to the schema in `src/lib/env.ts` (optional!) and derive an `enabled` flag in `features()`.
2. Gate every entry point on the flag; return a typed `not_configured` (503 in routes) instead of crashing. UI surfaces render the dashed "not connected" state naming the exact variable.
3. Declare each variable in `adws/adw_config.json → env_manifest` (module, where to get it, scopes hint — prefer restricted/test-mode keys). Names in config; values only in the hosting environment.
4. Document it in `.env.example`, and test the dark path (see `embeddings.test.ts` for the pattern — including fail-soft: an embeddings error must never break search).

## How to add a background job

Write the handler as a pure function over `Db` in `src/lib/jobs.ts` (record a `job_runs` row), test it on PGlite, then wire it in `startJobs()` — `boss.schedule(...)` for cron, or an `enqueue*` helper (quiet no-op when the runner is down) for events. The runner boots in-process from `src/instrumentation.ts`.

## How to add an e2e journey

One markdown flow per user journey in `.claude/commands/e2e/`, registered in `journeys.json` (extend an existing journey before adding a new one). Flows describe steps + verifications against the running UI; keep selectors/text stable.

## Running the app

- `npm run dev` — needs `DATABASE_URL` (`createdb`, then `npm run db:migrate`; `npm run db:seed` is optional and seeds a searchable sample space). `.env.example` documents everything.
- `npm test` / `npm run lint` / `npx tsc --noEmit` / `npm run build` — all run with zero env.
- E2e journeys need the app bootable, i.e. a reachable Postgres via `DATABASE_URL`. The corpus journey is fully secretless — search is FTS.

## Conventions that bind

- Strict TS; no `any` escapes. Validation with zod at the edges (env, request bodies); trust internal code.
- Every query owner-scoped in the repository layer (share-token resolution is the one deliberate exception — the token is the permission). Never enforce ownership only in a route or page.
- Migrations are generated (`db:generate`), committed, and never hand-edited.
- Auth changes go through `src/lib/auth.ts` only. Billing state is written only by the verified webhook.
- Retrieval stays behind `retrieval.ts`; the citations contract's prompt and parser change together.
- Keep the dark-module law intact when touching optional modules — the secretless test suite is its proof.
