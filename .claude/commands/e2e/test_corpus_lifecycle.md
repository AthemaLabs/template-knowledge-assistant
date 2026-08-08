# E2E Test: Corpus lifecycle (space → document → search → share)

Validates the exemplar vertical through the UI with ZERO optional keys: create a space, ingest a document, search finds the planted phrase with the document cited, and the read-only share link works.

## User Story

As a signed-in user
I want to build a corpus and search it — and share it read-only
So that the RAG vertical (ingest → index → retrieve → share) demonstrably works without any secrets

## Test Steps

1. Sign in (create a fresh account via `/signin` if needed — see the auth-gate flow)
2. On `/spaces`, click "New space"
3. Type `E2E Field Notes` as the name and `Planted by the e2e journey` as the description; submit
4. **Verify** the browser lands on the new space's detail page showing the name `E2E Field Notes`
5. In the Documents section, add a document: title `Migration patterns`, content `Arctic terns migrate from pole to pole every year, the longest migration of any bird.` — submit and **verify** the document appears in the list (ingestion is synchronous)
6. Take a screenshot of the space with the document listed
7. In the Search section, search for `arctic terns migration`
8. **Verify** a result appears citing the document `Migration patterns` and containing the phrase `pole to pole`
9. Take a screenshot of the search results
10. Click "Share read-only" — **verify** the header line now says `shared read-only` and a `Share link: /s/<token>` line appears above the actions
11. Read the `/s/<token>` path from that line and open it in the browser
12. **Verify** the shared page renders the space name with a search box and NO edit/add/delete controls
13. On the shared page, search `arctic terns` and **verify** the `Migration patterns` result appears
14. Take a screenshot of the shared page with results
15. Back on the space page, click "Stop sharing", then navigate to the old `/s/<token>` URL and **verify** it now 404s

## Success Criteria

- Create space lands on a detail page with the typed name
- A pasted document is searchable the moment the add returns (no polling)
- Search results cite the right document and surface the planted phrase
- The share link exposes read-only search; revoking it kills the link
- 3 screenshots are taken (document list, search results, shared page)
