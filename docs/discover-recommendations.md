# Continuous recommendations for Discover

**Decision.** Keep Discover moving while any eligible new idea exists. Treat genres as starting preferences. Introduce related books early, use the whole accessible catalog and make revisits explicit. Keep Book Mode finite and in source order. Optimize for readers finding ideas worth opening, saving and finishing.

## Discover performance follow-up

A repeat visitor still needs a current rights check and identity lookup. The integrated shell now starts those requests alongside JavaScript. An anonymous first visit can start its 15-card page once the identity check succeeds. The app reuses that response only for an empty English guest profile. Returning visitors validate their local state and signed-in readers restore their account before requesting recommendations. Failures keep the retry controls and the same request ID. No personalized page enters a shared cache.

The API caches candidate metadata and compressed directory groups in process by publication revision. The browser may revalidate public metadata by ETag. Publication, rights and source changes rotate the token transactionally. Only the requested cards are hydrated and their eligibility is checked again. **Apply migration 0018 before deploying the API.** Older API instances can ignore the new revision table. Deploy the API before the client so compact guest coverage is recognized.

Within a relevance tier, the ranker orders candidates by book and pool once, preserving source order on ties. It applies changing rotation, author and topic penalties as it picks. The client sends sorted-directory positions after 32 guest visits, scoped to the revision and ordered by exposure time. The server ignores stale positions. Session compaction retains covered IDs and recent cursors. The retry window is bounded, while coverage still scales with distinct cards in a session.

Discover keeps the current card and its neighbors mounted. The active image starts first. Adjacent images get a 175 ms delay on mount, which activating the card bypasses. All 48 books start with a local 400 px illustration. High-density screens can upgrade to the R2 original after the card settles. See the [updated measurements](media-migration.md). The next two images can warm after a pause. Data saver, slow connections and low-memory devices suppress optional prefetch. The next recording can use one short-lived GET while audio is playing. Speculation never initiates synthesis. The mixed feed refills with 3–10 cards remaining according to device constraints, page latency and swipe cadence.

### Measurements

Local integrated production builds used the same isolated PostgreSQL catalog of 48 books and 961 ideas. The original build was preserved before the changes. Chromium 161 used 60 ms latency, 9 Mbps down, 1.5 Mbps up, muted hooks and no CPU throttling. A usable card requires a visible heading, the matching reading link, and enabled Next, measured after two animation frames. The application server was running. These measurements exclude deployment startup and real mobile CPU or geographic latency.

| Measurement                                              |           Before |            After |
| -------------------------------------------------------- | ---------------: | ---------------: |
| Phone usable, 7 alternating cold pairs, median (range)   | 738 ms (726–743) | 364 ms (357–379) |
| Desktop usable, 5 cold visits, median                    |           721 ms |         356.5 ms |
| Startup JS transferred through first usable paint, phone |        217,772 B |        128,081 B |
| Cold directory transfer                                  |         28,768 B |         20,026 B |
| Revalidated directory transfer                           |         28,768 B |            300 B |
| Phone return, 5 fresh pairs, median                      |           352 ms |           252 ms |
| Desktop return, 5 fresh pairs, median                    |           344 ms |           237 ms |
| Phone first image decoded by, median                     |         1,324 ms |           490 ms |
| Desktop first image decoded by, median                   |         1,370 ms |           469 ms |
| Phone Next to paint, 150 steps, p50 / p95                |   33.3 / 34.2 ms |   33.3 / 34.3 ms |
| Phone offline drag release, one observation              |          31.5 ms |          33.3 ms |
| Desktop offline drag release, one observation            |          25.4 ms |            47 ms |
| Phone heap after 150 steps and GC                        |          5.5 MiB |          4.7 MiB |
| Desktop heap after 150 steps and GC                      |          5.6 MiB |          4.6 MiB |
| Phone local continuation, 10 requests, p50 / p95         |     30 / 38.2 ms |     16.3 / 58 ms |
| Desktop local continuation, 10 requests, p95             |          44.5 ms |          32.4 ms |

Both viewports returned 151 distinct links with zero waits, zero page or feed errors and three mounted slides. The phone had zero missed 60 Hz frames in both runs. Desktop missed one after the changes and zero before. The phone continuation p95 rose in the short browser trace, where p95 is the slowest sample. It stayed below 150 ms. The phone return median narrowly missed the 250 ms target. The directory remains above the 10 KB aspiration because the client loads the full index for search, sequence and resume. Keep monitoring these metrics alongside first paint.

Two complete local API traversals per build ran in before, after, after, before order with Fiction as the only preference. All four reached 961 distinct cards in 65 pages. Across the two runs per build, median page response size fell from 10,814 B to 4,492–4,497 B and continuation p95 fell from 13.06–17.85 ms to 8.95–9.30 ms. A separate seeded comparison with the previous ranker matched its picks and allocation balance across 88 synthetic inputs. Median ranking times at 961, 9,610 and 96,100 candidates went from 0.71, 3.48 and 32.19 ms to 0.31, 1.63 and 18.48 ms. These samples measure local timing only.

The paired comparisons used Bun 1.4.4. A final verification on the repository-pinned Bun 1.5.0 build passed all four browser performance checks. Phone and desktop cold medians were 365 and 351 ms, with decoded artwork by 483 and 464 ms. Return medians were 268 and 231 ms. Startup JS was 126,161 B and cold directory transfer was 18,848 B. Both 150-step tests had zero stalls and zero missed frames. Local continuation p95 was 23.4 ms on phone and 93.6 ms on desktop. The separate full-catalog API pass reached all 961 ideas at 8.24 ms continuation p95.

### Reproduction and monitoring

Use two running local integrated builds backed by an isolated test database. The benchmark creates temporary guest sessions. Set the ports below to match those builds. Use the timing assertions on the optimized build in a controlled lab. CI checks the compressed entry graph against 130,000 bytes.

```sh
bun scripts/check-discover-size.ts apps/web/dist
bun scripts/benchmark-discover.ts 4791 4803 4803 4791
cd apps/web
RIFFLE_LOCAL_PORT=4803 RIFFLE_BENCHMARK=true RIFFLE_ENFORCE_BUDGETS=true bun run e2e -c release.config.ts performance.spec.ts --project=phone --project=desktop
```

Field reporting is off by default. Set `VITE_DISCOVER_SAMPLE_RATE=0.01` at build time to sample 1% of eligible Discover navigations. Do Not Track opts out. A page sends one bounded numeric report on first hide without credentials, reader IDs, book IDs or free text. The API logs at most 120 samples per process per minute. Times are milliseconds, CLS is in thousandths and heap is MiB where available. API, server and card change timings are per-page maxima. The stall count measures reaching an empty buffer during loading. Missing measurements are omitted. No field data was collected for these results. Keep the existing region until production measurements establish where API and database time is spent.

## First implementation on feat/continuous-discover-fast-start

Discover uses the existing visible visit event to retain the newest timestamp for each idea. These timestamps carry no paragraph credit. Account sync merges the newest visit, while listen and preview events retain the earliest time. Guests keep timestamps in IndexedDB and send up to 1,024 recent public idea IDs in chronological order for ranking. No timestamps or private book IDs are included in this field. A fast swipe can count as a visit. A prefetched card cannot.

The ranker exhausts fresh options, then relaxes soft skips, then considers prior visits. Due reviews remain eligible. Reviewed links from active books boost cross-genre candidates. The client tries one new session on an expired cursor and offers **Revisit cards** at the end of a multi-card mixed feed. Book Mode still ends at its last chapter. The first implementation stopped at 96 pages. The performance follow-up replaces that stop with a checkpoint. The proposed dwell threshold, adaptive 30-position forecast, semantic retrieval and production experiments remain future work.

### Cold visitor benchmark

The local production build reached a usable first card in a median **768 ms** (763–782 ms), down from **1,294 ms** (1,274–1,312 ms). The difference was 526 ms, or 41%. The directory transfer measured about 29 KB with gzip compared with 138 KB originally. In the baseline trace, fetching the directory began after the JavaScript loaded and a further 300 ms elapsed between identity resolution and requesting the first page. The revised page preloads directory metadata alongside JavaScript, overlaps identity lookup with startup and mounts the loaded feed component directly.

The comparison used seven alternating pairs of fresh Chromium contexts, a 390 × 844 viewport, disabled browser cache, muted hook audio, 60 ms latency and 9 Mbps down / 1.5 Mbps up. Both builds used a running local Bun server and the same local Postgres catalog of 961 ideas. Both included the integrated session-route fix so a 404 could not shorten the baseline. Each run checked 15 returned cards and matched the first card to its reading link. The clock stopped after the visible heading, link and enabled next button had two animation frames to paint, following the [existing startup probe](../apps/web/catalog/performance.spec.ts). No HTTP failures, request failures or page errors were observed before that point in the 14 runs. This measures a cold browser against warm infrastructure. It excludes full artwork completion and hosted server cold starts.

## Baseline evidence from Riffle

The local catalog report counts 961 ideas in 48 books. English and Hindi hooks represent the same ideas. A scan of edition manifests found 953 distinct edition and source-block pairs. Only 119 of 492 exact topic strings occur in more than one book. The 28 entries in [related.json](catalog.md#catalog-files) (`related.json`) are valuable seeds but cannot connect every card.

I simulated [rankPage](../packages/core/src/ranking.ts) on sorted local manifests, choosing Psychology and liking Dream Psychology, with no other history. I retained Dream Psychology, How We Think and Psychology and Industrial Efficiency, carrying delivered IDs and allocation balances between pages.

| Candidate set                      | Unique cards | Last selected-genre position | Same-book neighbors |
| ---------------------------------- | -----------: | ---------------------------: | ------------------: |
| Just those three books             |           24 |                           24 |                   1 |
| Those three plus every other genre |          871 |                           31 |                   0 |

These are deterministic ranking examples, not live reader outcomes. In the second run, 840 cards remained after the last psychology card. The most important quality test is whether the reader wants the next one.

At baseline, the [API](../apps/api/src/feed.ts) loaded all eligible metadata per page, deduplicated by session and stopped at exhaustion or 96 pages of up to 15 cards. Sessions expire after 30 minutes. [PreparedFeed](../apps/web/src/feed/prepared.tsx) keeps 75 stories, filters some finished cards locally and can show a short page. [Feed](../apps/web/src/feed/Feed.tsx) can display End. The ranker and [client recall scheduler](../apps/web/src/feed/useRecallSlot.ts) can independently surface the same idea. Fix these boundaries before adding a learned model.

## 1. Define continuity and reader memory

- Distinguish a page reservation, an impression, an intentional action and reading progress. Reserve delivered IDs against retries in the same feed. Count an impression only on the active, settled card in a visible tab, initially after one second or an explicit action. Record a deliberate quick swipe separately. Never infer dislike from preload, backgrounding, back navigation, buffering or a failed asset.
- Store a compact per-reader, per-idea summary with last impression time, count, last deliberate skip, last positive action and cycle seen. Keep the last few dozen ordered exposures for spacing. Use a stable content key for translated variants and unchanged reissues. Also track edition and block for near-duplicate spacing. Honor undo and explicit exclusions.
- Keep guests local in IndexedDB. Pass a bounded set of exposed IDs and recent order to the mixed endpoint, with schema and byte limits, only for public catalog cards. For larger catalogs use a versioned directory bitmap for exact coverage. Signed-in readers use an indexed summary table keyed by reader and idea. Batch idempotent writes by event ID and include pending exposures on the next request. Clear on reset or deletion, isolate account switches and respect guest import consent. Exclude private material and text from analytics.
- Log page version, eligibility counts, selection reason, position, impression and subsequent outcome. Measure the existing feed first. Record why a page ran short, including eligibility changes, expiry and true exhaustion.

## 2. Rank a sequence with an explicit fallback order

Use three stages following [Google's recommendation architecture](https://developers.google.com/machine-learning/recommendation/overview/types) and [re-ranking guidance](https://developers.google.com/machine-learning/recommendation/dnn/re-ranking). All settings below are starting experiments.

1. **Retrieve.** Apply the existing publication and rights checks, account scope and explicit hides first. Collect unseen cards from active books, selected genres, reviewed connections, related topics and the rest of the catalog. Deduplicate overlaps by idea and retain all reasons. Never require a minimum relevance score to access the last source. Keep soft skips separate from hard hides.
2. **Score.** Start with the existing decayed interest signals. Saturate repeated actions per book so a long title cannot dominate. Blend long-term preference with recent intentional actions, connection strength and a small novelty bonus. Penalize repeated skips and recently exposed source blocks. Normalize score ranges and add a seeded tie-break per reader and cycle. Preserve issued pages on retries. Use a short-term interest change for the next unissued page only.
3. **Sequence.** Rank 15 cards greedily. Prefer the highest score after subtracting similarity to recent cards. Preserve the existing no-adjacent-book rule when another eligible fresh title exists. Penalize adjacent authors, duplicate passages and repeated topics. Carry the actual recent tail across pages and session renewal. Relax topic, author and then title spacing if needed. Never relax publication, permissions or explicit hides.
4. **Adjust to inventory.** Start with the existing cold and warm targets. For each source, compute how many distinct unseen cards can actually fit in the next 30 positions under rotation. Cap planned slots by that supply and redistribute missing slots to reviewed or related ideas, then broader discovery. Assign overlapping cards only once. Keep at least one broad discovery slot per 15 when available. At zero preferred supply, allocate zero preferred slots immediately. Never accumulate a debt for unavailable titles. Test the 30-card horizon against the baseline.
5. **Finish a cycle.** After fresh alternatives, allow unseen soft-skipped topics at lower priority. Keep scheduled recall separate from discovery inventory, with a single scheduler and suppression of duplicate questions. A due question may interrupt fresh discovery, but never use undued questions as filler.

Example transition from the editorial graph: a reader interested in money can move from The Art of Money Getting to How to Live on 24 Hours a Day through their shared idea of budgeting a scarce resource. Show the reviewed rationale where available.

## 3. Make pagination resilient

- Extend the mixed response with a stable occurrence ID per presentation, canonical idea ID, reason, cycle, continuation cursor and explicit status. Distinguish more fresh content, revisit available, empty eligible catalog and retryable failure. Keep mixed and Book Mode contracts distinct. Preserve request replay, ownership checks and publication rechecks at hydration.
- Use an opaque, owner-bound checkpoint to renew before the page cap or recover from expiry. Carry cycle coverage, recent order, outstanding reservations and allocation state across renewal. On expiry, rebuild from impressions and the client window if the checkpoint has gone. Do not replay page one. Keep only bounded retry history. Serialize competing requests for the same cursor.
- Prefetch when five cards remain, then tune based on swipe speed and observed fetch latency. Refill after filtering or withdrawal, with a bounded number of fetches, a monotonic cursor check and a retry surface on failure. Recheck newly published inventory before declaring exhaustion. Refresh the directory on version changes. Keep the current card and Back behavior stable.
- Use occurrence IDs for React keys and feed position. Keep canonical IDs for likes, saves, progress and deep links. The current ID filter and 75-card window would otherwise suppress an entire second pass through a 24-card catalog. Validate repeated occurrences, anchors and keyboard navigation together.
- **Once all eligible ideas have appeared**, offer a clearly labeled revisit stream and an option to change interests. Allow a remembered automatic continuation preference. Prioritize saved or useful older cards using time since last exposure and number of intervening cards. Exclude the previous idea when alternatives exist. Use one appearance per new cycle and interleave newly published cards immediately. With one idea, offer the source or a later return instead of a one-card loop. With none, explain availability and offer retry. Never disguise repeats as new ideas.
- Increase genuinely fresh supply through the existing editorial pipeline. Identify high-demand topics with low remaining inventory. Prepare distinct passages and reviewed connections, validating grounding, rights and duplication before publishing. Do not generate unreviewed filler during swipes.

## 4. Improve connections and performance

Begin with the reviewed pairs, topic tags, author and genre. Add offline nearest neighbors from approved card text and source context only where permitted. Compute them at publication, store top neighbors with model and catalog versions, and manually inspect samples for useful connections versus paraphrases. Use similarity both to find related material and to suppress near-duplicates. Compare against metadata-only retrieval for the first 20 cards after a preferred genre runs out. See [YouTube's topical retrieval experiments](https://research.google/pubs/up-next-retrieval-methods-for-large-scale-related-video-suggestion/).

At current scale, benchmark exhaustive in-memory scoring first. Cache only shared eligible metadata by publication version with invalidation on withdrawals. Recheck live eligibility when delivering every page. Load reader summaries in one batch and hydrate only selected cards. Avoid per-swipe model requests. Profile database lock duration, bytes, p95 latency and memory at current, 10× and 100× sizes. Introduce indexed retrieval only if measurements require it. Preserve a full-catalog continuation path so a nearest-neighbor limit cannot create false exhaustion.

## 5. Delivery and release gates

| Change                                         | Primary files                                                                                                  | Required proof                                                                                                                                                                           |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Baseline, simulator and exposure tracking   | packages/core/src/ranking.test.ts, apps/web/src/feed/Feed.tsx, packages/db/src/schema.ts, apps/api/src/feed.ts | Preloads give no reading credit. Retry, guest reset, sign-out and multiple devices preserve correct scope.                                                                               |
| 2. Inventory-aware ranking and editorial links | packages/core/src/ranking.ts, .catalog-cache/related.json, apps/api/src/feed.ts                                       | A fixed-seed simulation exhausts all unseen eligible IDs before ordinary repeats. Test one, two and three titles, skewed supply, no preferences, all skipped and all hidden.             |
| 3. Continuous transport and revisit UX         | apps/api/src/feed.ts, apps/web/src/feed/prepared.tsx, Feed.tsx, useRecallSlot.ts                               | Test 0, 1, 2, 14, 15, 16, 24, 75, 76, 961 and 1,441 cards. Cover expired cursors, concurrent tabs, withdrawals, offline retry, language switches, second cycles and unchanged Book Mode. |
| 4. Semantic neighbors and experiments          | apps/worker/src, apps/api/catalog/feed.test.ts, apps/web/catalog/feed.spec.ts                                  | Beat metadata-only ranking on reader value after depletion without worsening repeat rate, latency or hides.                                                                              |

**Correctness gates.** Zero false terminal states with eligible unseen inventory, unauthorized cards, duplicate ordinary ideas within a cycle or avoidable adjacent titles in simulated sequences. Test the final rendered sequence after filtering. Re-run existing pool balance and recall tests. Monitor impressions separately from issued pages.

**Primary product measure.** Among readers who reach the last preferred card, measure the share who save a new idea or finish a passage from a different book within the next 20 impressions. Include readers who leave early in the denominator. Also compare all assigned readers on meaningful actions per 100 impressions and seven-day return, since ranking can change who reaches exhaustion. Track fast skips, hides, repeated sources, distinct books, post-transition exits, stalls and p95 page latency by inventory size. [YouTube's multi-objective ranking work](https://research.google/pubs/recommending-what-video-to-watch-next-a-multitask-ranking-system/) discusses competing objectives and selection bias.

**Rollout.** Run shadow comparisons with the same eligible snapshots first. Release behind separate switches for ranking, continuation and revisits. Progress from internal readers to 5%, 25% and full traffic after checking correctness, latency and a pre-sized reader-level experiment. Roll back on access violations, duplicate loops or false ends. At low traffic, rely on deterministic tests and reader review without claiming statistical wins. Only consider adaptive exploration after logging randomized choices and their probabilities for valid offline evaluation. See [Li et al. on contextual bandits](https://www.microsoft.com/en-us/research/publication/a-contextual-bandit-approach-to-personalized-news-article-recommendation-3/) and [Anderson et al. on repeat consumption](https://cs.stanford.edu/people/ashton/pubs/repeat-consumption-www2014.pdf).
