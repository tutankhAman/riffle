# Discovery ranking

Run `bun test packages/core/src/ranking.test.ts` for deterministic allocation checks. Run `bun test apps/api/catalog/feed.test.ts` against a migrated, catalog-seeded database whose name ends in `_test` for API checks. The latter temporarily withdraws a card and creates a disposable account.

## How Discover chooses cards

A new reader’s feed gives most slots to selected interests. Other slots introduce related topics and unfamiliar books. When a reader has active books, the target mix is 50% active, 25% preferred, 10% related, 10% exploration and 5% recall. The [ranker](../packages/core/src/ranking.ts) redistributes slots when a group runs out of cards.

The feed rotates titles and avoids repeating an idea in the same session, even after a language change. Book Mode follows the source text in order.

## Evidence and limits

Signed-in pages read committed preferences on each new selection. A book like adds 10 until removed. Saves add 7 to matching topics and give the saved idea extra priority. A sample preference raises topic affinity without creating a book like. A finished passage adds 7, a return day 8, a skip subtracts 3, and evidence of opened context adds 5. Implicit interest halves every 14 days. Passage completion uses its own timestamp. The reader projection records skips and active days as book-level aggregates, so those signals decay from the book's last activity. Topic suppression uses the last recorded idea as a proxy for skipped topics. A topic carrying at least two skips of negative weight waits until fresh alternatives run out, unless the reader has explicitly liked that book. A completed preview adds 2. The browser estimates completion when at least 90% of an active heading stays visible with focus for 50 milliseconds per character, with a 2.5 second minimum. Changing text or losing focus resets the timer. A deliberate foreground listen through the end adds 3. Each contributes once per idea across languages, with independent decay from the first qualifying event. Neither contributes source coverage, reading time or recall eligibility. A completed recall adds 10 to its idea. Unattempted explored ideas become due after the same 30-second demonstration interval as the reader.

Guest requests carry at most eight genre labels and 64 IDs per preference list. The service stores temporary selections and allocation balances. It never records selections as visits. A guest's detailed activity and recall schedule stay on the device.

## Session behavior

The first request ID identifies a selection. PostgreSQL serializes appends with a row lock. Continuations require the correct authenticated owner or guest cookie, mode and edition, and an opaque cursor issued by that session. Locale and preference changes affect future selection without invalidating replay. Each delivery checks current publication and distribution rights, so a replay can shrink after withdrawal. It never fills a withdrawn slot with a different card.

A session expires after 30 minutes and holds up to 96 pages. A stale cursor returns HTTP 409. The client starts a fresh selection and preserves the current reading position. See the [feed API](../apps/api/src/feed.ts).
