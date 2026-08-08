# {{APP_NAME}}

Chat with your corpus: create **spaces**, add documents (paste text or load `.txt`/`.md`), and search them instantly. Retrieval is real from second zero — Postgres full-text search, **zero keys required** — and two dark modules light up when you connect them:

- **Assistant (Claude)** — grounded answers with citations over a space's documents (`ANTHROPIC_API_KEY`).
- **Embeddings (Voyage)** — semantic rerank on top of the lexical retrieval (`VOYAGE_API_KEY`).

Spaces can be shared **read-only by link** — the link is the permission; regenerate it to revoke.

Built on the athema foundation: Next.js (App Router) + strict TypeScript + Tailwind, Postgres via Drizzle (committed migrations, boot-time auto-migrate), Better Auth (email + password), pg-boss background jobs with a visible run history, installed-but-dark Stripe billing, and a vendored observability shim. The whole test suite runs with **zero secrets** on in-process PGlite.

## Quickstart

```bash
npm ci
createdb knowledge_dev            # or point DATABASE_URL anywhere
cp .env.example .env              # set DATABASE_URL + BETTER_AUTH_SECRET
npm run db:migrate
npm run db:seed                   # optional: a sample space, searchable immediately
npm run dev
```

Sign up, open the welcome space, and search it — that works before any key is connected. Connect keys per `adws/adw_config.json → env_manifest` to light the assistant and embeddings.

## Checks

```bash
npm run lint && npx tsc --noEmit && npm test && npm run build   # all secretless
```

## Extending

`CLAUDE.md` is written as extension conventions — how to add an entity, extend ingestion/retrieval, add a dark module, register an e2e journey. Follow it; the `spaces → documents → chunks → chat` vertical exists to be copied.
