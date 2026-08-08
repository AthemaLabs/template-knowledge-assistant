# E2E Test: Dark modules stay honest

Validates the installed-but-dark law in the UI: with no optional keys set, the app runs fully and every dark module says so plainly instead of breaking.

## User Story

As a builder who hasn't connected any keys yet
I want the app to work completely and tell me what's dark
So that missing secrets never look like bugs

## Test Steps

1. Navigate to the `Application URL`
2. **Verify** the landing page renders with the "What's wired" chips; Auth, Postgres, Spaces + documents, Full-text search, and Background jobs read as on
3. **Verify** the Assistant, Embeddings, and Billing chips show "not connected" (assuming no keys are set in this environment; if keys ARE set, verify they read as on instead and note it)
4. Take a screenshot of the landing page
5. Sign in (create a fresh account if needed)
6. On a space's detail page, **verify** the Ask section shows the dashed "not connected" state naming `ANTHROPIC_API_KEY` (or, with a key set, an input that accepts a question) — and **verify** the Search section still works regardless (search is secretless)
7. On `/settings`, **verify** the Assistant card names `ANTHROPIC_API_KEY` and the Embeddings card names `VOYAGE_API_KEY` (each dashed when dark, "connected" when lit)
8. **Verify** the Billing section shows the dashed "not connected" state naming the Stripe variables (or, with keys set, the subscription status)
9. **Verify** the Background jobs section renders (empty-state text or a run list — either is healthy)
10. Take a screenshot of the settings page

## Success Criteria

- The app boots and every page renders with zero optional keys
- Dark modules state their status and the exact variable that lights them
- Search works with zero keys while chat/embeddings are dark
- No error pages, stack traces, or broken sections anywhere
- 2 screenshots are taken (landing, settings)
