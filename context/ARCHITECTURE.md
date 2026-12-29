# Riffle technical architecture

[Product context](CONTEXT.md) · [Product requirements](PRD.md) · [Implementation plan](IMPLEMENTATION_PLAN.md)

Riffle uses a TypeScript monorepo with a web client, a modular API, and an independently deployed background worker. The second client, a native app, is optional after web acceptance. The responsive web app is the first client. The design keeps model generation outside normal feed requests. A swipe to a prepared card needs no network response.

The stack and web-first direction are product decisions. The module names, endpoint shapes, event rules, and performance budgets below describe the proposed design. They do not represent deployed services or benchmark results.

## 1. System boundaries

```mermaid
flowchart TB
    W["Web · React and Vite"] --> C["Shared Eden client and queries"]
    M["Optional iOS and Android · Expo"] --> C
    C --> A["Elysia API on Bun"]
    W --> H["Better Auth handler in API"]
    M --> H
    H --> D["Drizzle and Neon PostgreSQL"]
    A --> D
    A --> O["Transactional outbox in Neon"]
    O --> P["Outbox publisher in worker"]
    P --> Q["Cloudflare Queues"]
    Q --> B["Bun consumer over HTTP"]
    B --> S["Sarvam APIs"]
    B --> T["Deepgram Flux TTS · development only"]
    B --> D
    B --> R["Cloudflare R2"]
    A --> S
    A --> R
    R --> N["CDN for public assets"]
    N --> W
    N --> M
```

The API authenticates requests, checks access, selects feed items, and records reader activity. Only explicit interactive actions such as typed recall assessment call Sarvam on a request path. The worker prepares content and consumes queued jobs. The database owns durable application state. Storage owns file bytes. A queue message identifies work recorded in the database.

The API and worker share domain code. A separate service per product area would add network calls to operations that can share one transaction. Independent worker concurrency lets generation slow down without consuming the API's request capacity.

## 2. Repository and dependency boundaries

| Location | Responsibility |
| --- | --- |
| `apps/web` | React, Vite, Tailwind CSS, Motion, browser input, accessibility, and web audio |
| `apps/mobile` | Optional Expo and React Native interface, Reanimated, Gesture Handler, and Expo Audio |
| `apps/api` | Elysia routes, TypeBox validation, authorization, domain services, and typed app export |
| `apps/worker` | Outbox publishing, queue consumption, ingestion, generation, and retries |
| `packages/core` | Portable identifiers, progress calculations, ranking rules, and shared domain types |
| `packages/api-client` | Eden Treaty, query keys, TanStack Query hooks, and platform-provided transport |
| `packages/db` | Server-only Drizzle schema, migrations, repositories, and transaction helpers |
| `packages/auth` | Separate Better Auth server, web client, and Expo client exports |
| `packages/ai` | Server-only Sarvam clients and a Deepgram development narration adapter, prompt versions, output validation, and usage accounting |
| `packages/infrastructure` | Server-only R2, queue, and delivery adapters |
| `packages/design-tokens` | Platform-neutral color, spacing, motion, and typography values |

Bun Workspaces owns dependency installation and a single lockfile. Pin the same Bun 1.5 release for development and CI. Turborepo orders build, typecheck, lint, and test tasks by their dependencies. Cache deterministic outputs with their configuration and build-time environment inputs. Development servers, deployments, migrations, and live model jobs always execute directly.

Use `bun lint` for linting, `bun check` for project-wide TypeScript checks, and Biome for formatting. Lefthook runs Bun lint and Biome format checks on staged source files before each commit. CI runs Biome format checks, Bun lint, type checks, Bun unit tests, and the web production build. [Bun 1.5](https://bun.com/blog/bun-v1.5) · [Lefthook](https://lefthook.dev/configuration/)

Organize both clients by feed, reader, library, narration, recall, profile, and onboarding. Each feature owns its views and local interactions. Shared packages have explicit public exports. Server code cannot import client UI. Client bundles consume only a type export of the Elysia app and the appropriate auth client. Avoid a runtime dependency cycle between the API and its client.

Bun runs server code and tooling. Browsers run the web bundle. Hermes runs the native bundle. Expo tooling still needs a compatible Node.js LTS installation. Keep Expo's supported dependency set together, including React Native and Reanimated. Keep React a peer in shared hooks to avoid duplicate runtime instances.

Use Bun's runtime APIs inside server adapters where they cover the required behavior. Drizzle uses Bun SQL for PostgreSQL. Use standard `fetch` for the Cloudflare Queues HTTP API and evaluate `Bun.S3Client` against the R2 upload, download, and signing requirements when implementing storage. Keep those adapters server-only. Consider `bun compile` if the selected host benefits from a standalone executable. Verify migrations, environment configuration, and worker startup with the production packaging before adopting it. [Bun S3 client](https://bun.com/docs/runtime/s3) · [Bun 1.5 compilation](https://bun.com/blog/bun-v1.5)

[Expo monorepos](https://docs.expo.dev/guides/monorepos/) · [Bun with Expo](https://docs.expo.dev/guides/using-bun/) · [Turborepo caching](https://turborepo.dev/docs/crafting-your-repository/caching)

## 3. State ownership

| State | Owner | Behavior |
| --- | --- | --- |
| Edition, source spans, published cards, rights | Neon | Version content and validate eligibility before serving it |
| Account and session | Better Auth | Resolve identity on the server for each protected operation |
| Synced history, preferences, coverage, saves | Neon | Return committed state and reconcile optimistic changes |
| Feed pages, book details, query status | TanStack Query | Scope caches by reader, language, mode, and edition |
| Active card, open layer, selected controls | Client component state or Zustand | Keep transient session state close to the interaction |
| Playback | One platform audio controller | Own playback position, focus, cancellation, and source changes |
| Guest progress and pending events | Browser IndexedDB or a native persistence adapter | Survive reloads, preserve event IDs through retries, and isolate accounts |
| Source files and generated media | R2 | Store immutable, versioned assets with explicit access policies |
| Processing lifecycle | Neon job records | Control retries, leases, completion, and publication |

Keep query results out of Zustand. Derive the current progress display from server coverage plus pending local changes. Clear account-scoped caches and stop playback on sign-out. A guest merge unions source ranges, deduplicates saves and events, and resolves resume locations separately.

## 4. Reading clients

### Web

React and Vite produce a responsive web app. On small screens, a card fills the usable viewport. On desktop, center the reading column and use available width for a library sidebar or expanded reader. Give expanded views stable routes so browser Back restores the exact card. Store the feed session and anchor in navigation state.

Use CSS Scroll Snap for vertical paging and Motion for horizontal expansion. Settle on a card before changing the active ID. Use Intersection Observer and page visibility to observe engagement. Preserve native text selection, vertical reading scroll, and keyboard focus.

Use one active narration controller. Attempt automatic playback on the settled visible card, with an explicit play fallback when blocked. Persist mute. Abort stale work on changes to the card, passage, locale or playback intent. Reserve space for artwork to prevent layout shifts.

### Optional native client

Use Expo Router, a paginated virtualized list such as FlashList, and Reanimated worklets with Gesture Handler. Keep per-frame gesture updates on the UI thread. Send settled navigation changes to shared logic. Use Expo Audio for playback, SecureStore for session material, and optional haptics. Use Skia only where profiling supports the cost of a custom effect.

Both clients expose the same actions through different controls. A horizontal expansion reveals the promised payoff. The book reader follows source order. Returning to discovery restores the prior mixed feed independently of Book Mode.

[Reanimated worklets](https://docs.swmansion.com/react-native-reanimated/docs/guides/worklets/) · [Expo Audio](https://docs.expo.dev/versions/latest/sdk/audio/)

## 5. Feed delivery and ranking

### Feed request

1. Resolve the guest preferences or authenticated reader. Load a bounded set of recent interests, seen IDs, and active books.
2. Select published, accessible candidates from indexed pools for active books, preferred genres, related books, unexplored genres, and due recall. Exclude blocked, unavailable, and ineligible content.
3. Rank using the PRD weights. Decay older implicit signals. Give explicit likes lasting weight until reversed. Deduplicate by idea across languages. Penalize adjacent repeats from one author or book when alternatives exist.
4. Allocate the PRD proportions over a rolling window. Carry fractional allocations across pages. Redistribute empty pools and avoid early repeats. Book Mode bypasses mixed ranking and orders by edition and source position.
5. Persist a short-lived ordered selection with a session ID and sequence numbers. Append new selections as needed. Return an opaque cursor bound to the reader, mode, filters, and session. A retry returns the same eligible page. Recheck access on every delivery.
6. Return a compact card payload with a hook, attribution, action, short payoff, source anchor, available depths, language options, and asset references. Load full chapters separately.

A new preference changes future selections. Already delivered items stay stable except after an access change. An expired cursor starts a new selection using recent history and the last visible card as an anchor. Avoid offset pagination over a changing score.

### Guest and signed-in feeds

A guest keeps their detailed reading history in IndexedDB. The browser sends selected genre IDs, language, and bounded book preferences in a guest feed request body. Use a short-lived opaque guest session for continuation. The server stores only temporary selections for that guest. The client uses local history to filter duplicates, pick due recall, and adjust future candidate requests. Signing in replaces the guest session. Merge only after consent.

For signed-in readers, the server computes interest from committed events, explicit likes, and genre choices. The same ranking functions in `packages/core` support fixture previews and local decisions. A weight applies once per qualifying action and visit. Keep distinct signals for finishing a preview, exploring an idea, and covering source text.

### Client budgets

Start with 15 cards per page. Fetch the next page with five remaining. Render the active card and a small neighborhood. Prepare the next three text cards and the artwork closest to view. Bound the query cache and preserve an anchor when evicting pages. Load current and next audio only when narration is active and network conditions allow.

Batch low-priority interactions. Persist events locally before sending. Flush on a timer, visibility changes, and reconnect. Send explicit saves and likes promptly with optimistic UI and error recovery. A stalled request leaves the active card readable. Never mark prefetched content as seen.

[TanStack infinite queries](https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries)

## 6. API and identity

Elysia runs on Bun with TypeBox schemas for route inputs and responses. Eden Treaty imports the exported app type. Validate external data at runtime, including job payloads and model output. Keep public response shapes independent of database rows. A native client can lag behind the server, so preserve compatible fields under the same API version.

| Proposed operation | Contract |
| --- | --- |
| `POST /v1/feed` | Accept a request ID, mode, optional edition, locale, cursor, limit, and bounded guest preferences. Reuse the same selection for a retried request ID. Return ordered cards, session ID, and next cursor. |
| `GET /v1/books/:id` | Return metadata, permitted depths, editions, and chapter list. |
| `GET /v1/editions/:id/reader` | Return authorized blocks around a source anchor, their language mapping, and continuation anchors. |
| `PUT /v1/me/preferences` | Save genre, language, and accessibility preferences with a revision. |
| `PUT /v1/me/books/:id/like` and `PUT /v1/me/cards/:id/save` | Set a desired boolean state. Repeating the same request has the same effect. |
| `POST /v1/me/events` | Accept bounded batches of versioned events. Acknowledge accepted and duplicate IDs. Report invalid items individually. |
| `GET /v1/me/library` and `GET /v1/me/profile` | Return paginated touched books, progress, saved ideas, aggregates, and recall counts. |
| `POST /v1/media` | Resolve a permitted language and voice variant. Return an existing asset or a pending job. |
| `POST /v1/recall/assess` | Accept typed or confirmed text and a prompt ID. Resolve the authorized source server-side and assess with Prism. |
| `POST /v1/recall/transcribe` | Optional feature only. Transcribe consented audio with Saaras and return editable text. Assessment requires a separate submission. |
| `POST /v1/imports` and `GET /v1/jobs/:id` | Authorize a private import or return owner-scoped work status. |
| `POST /v1/me/merge` | Apply a consented guest merge with a unique merge ID. Deduplicate event IDs, coverage, likes, and bookmarks in a transaction. |
| `GET /v1/me/recall` | Return eligible prompts for previously explored ideas. Guest clients select from permitted local prompt data. |
| `POST /v1/reports` | Capture edition, passage, and reason with abuse limits and a receipt. |
| `DELETE /v1/me/history` | Remove all or one book's history and derived progress. Preserve likes and bookmarks. Reject stale activity. |
| Better Auth account deletion | Verify the request, revoke sessions, and schedule deletion of owner-scoped artifacts. |

Mount Better Auth at `/api/auth/*`. Use its Drizzle adapter and one reviewed Drizzle migration history for auth and application tables. Prefer same-origin browser requests through an API proxy. Configure trusted origins, credential handling, and cookie policy for the actual deployment. The Expo adapter supplies session cookies to authenticated Eden requests. Verify sign-in, renewal, revocation, and sign-out on web. Repeat these checks if the native app is built.

Determine ownership from the verified session. Guests can read public content and store progress locally. Apply identity or guest quotas to expensive operations. Return stable error codes and request IDs. Keep secrets and private source text out of client exceptions and logs.

[Elysia integration](https://elysiajs.com/integrations/better-auth) · [Eden transport](https://elysiajs.com/eden/treaty/config) · [Better Auth for Expo](https://better-auth.com/docs/integrations/expo) · [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle)

## 7. PostgreSQL data model

Use Neon PostgreSQL, Drizzle, and a compatible Bun SQL driver. Bound the combined pool size across API and worker replicas. Use a direct database connection for migrations that require session state. Keep the API and worker near the database. Measure cold starts separately from warm latency.

| Records | Keys and invariants |
| --- | --- |
| Auth tables, profiles, preferences | Better Auth user ID owns private records. Preferences carry a revision and history epoch. |
| Books, editions, chapters | A work groups editions. Each edition pins source version, completeness, rights, owner, language, and eligible length. |
| Source segments and passages | Ordered, non-overlapping source segments have stable IDs and weights. Passages reference one or more ranges within an edition. |
| Ideas, cards, topics, translations | An idea references supporting ranges. Presentation variants share the idea ID. Record copy kind, review state, and locale. |
| Audio assets | Unique scoped narration key covering text, provider, model, locale, voice, and synthesis settings. Store object key, timing map, and status. |
| Feed sessions and items | Session owner, mode, expiry, ranker version, sequence, and idea ID. Index session and sequence. |
| Interactions and interests | Unique reader and event ID. Index reader and event time. Derive book, genre, and author affinity. |
| Library entries, likes, bookmarks | Unique reader and relevant book or card. Preserve first encounter and last activity. |
| Coverage, idea completions, resume positions | One set per reader and edition. Unique explored idea IDs. Store anchors independently of coverage. |
| Recall attempts | Prompt version, source, elapsed time, result, and review state. Raw recordings are transient. |
| Jobs and outbox | Unique generation key, status, retry count, lease expiry, output reference, and publish state. |

Index published candidates by language and topic, edition segments by source order, and library items by reader and last activity. Prefer bounded queries over complete catalog scans. Inspect query plans before adding a separate cache or vector search service.

### Activity and synchronization

An event carries an immutable ID, schema version, history epoch, event kind, occurrence time, visit ID, and the relevant edition, idea, and source references. Derive the account from the session. Track settled impressions, skips, opens, context completion, source exposure, listening intervals, resume updates, and recall outcomes. An onboarding impression is a separate event kind. A visible book detail view creates a library encounter even without a feed impression.

The API validates visibility and interval bounds where possible, deduplicates the event, and updates the projections in the same transaction. Store desired likes and bookmarks with revisions to reject stale changes. Track one library entry per reader and work with per-edition progress beneath it. Compute Reading DNA from non-overlapping active intervals divided among the book's genres. Derive recall rates only from assessed results, grouped by delay.

A merge preserves both sets of explicit saves and likes. Prefer existing account choices for language and genres. When resume points conflict, offer the reader both positions. On a declined merge, keep guest data separate from account queries. On an accepted merge, clear guest records only after acknowledgment. Flush or explicitly resolve unsent events before sign-out. Never replay private data under a different account.

### Measuring progress

Use half-open ranges of Unicode code points in one immutable, normalized edition text. Convert browser UTF-16 offsets at the client boundary. Each segment carries a positive weight equal to its eligible source length. Keep offsets in one documented coordinate system across parsing, display, and storage. Map translated blocks and narration intervals back to source IDs.

A proposed reading signal combines active foreground visibility with dwell time scaled to the readable segment. Split long blocks so a short exposure cannot credit an entire chapter. Aligned narration credits only covered intervals. A generated recap, audio preview, jump, or hidden tab earns zero source credit. Exclude unmapped variants from source coverage until alignment is known.

```text
book completion = 100 × unique covered eligible length / complete eligible length
ideas explored  = 100 × distinct completed published ideas / published ideas
```

Intersect coverage with eligible source ranges before taking the union. For example, ranges [100, 250) and [200, 300) cover 200 units. A repeat covers zero new units. Hide percentages with missing or zero denominators. Reserve 100% for full coverage before rounding. For incomplete editions show a source passage count. Keep the ideas percentage when its own denominator is known. Preserve progress on the original edition if a revised edition lacks a verified mapping.

A committed event updates coverage and aggregates in the same transaction. Serialize concurrent updates for a reader and edition. Validate ranges against the edition and never accept a client-supplied percentage. A resume anchor can move backward intentionally. Resolve competing resume updates using a revision and explicit navigation intent. A stale offline event may add coverage without moving the current anchor.

History deletion advances the relevant account or book history epoch. Delete affected coverage, recall, activity, and resume rows. Recompute derived interests and invalidate affected feed sessions. Reject queued activity from earlier epochs. Only settled visible cards, visible samples, and direct book opens count as encounters. Derive streak dates from qualifying reading activity in the reader's time zone. Deduplicate overlapping activity intervals for reading time.

[Drizzle with Bun SQL](https://orm.drizzle.team/docs/connect-bun-sql) · [Neon latency](https://neon.com/docs/connect/connection-latency)

## 8. Content and AI processing

### Two inputs to one processing pipeline

- **Prepared catalog.** Load versioned JSON under `.catalog-cache/<genre>/<book>/`. A manifest identifies the schema version, edition, source revision, rights, primary genre, and checksums. Store metadata, chapter references, cards, and translations with stable IDs. Keep restricted source bytes and private data outside the public repository. Resolve the authorized source before validating quotations. Validate and upsert prepared records by ID. A normal seed never schedules model work, overwrites progress, or changes existing media associations.
- **New book.** A project CLI accepts an authorized file and rights metadata. Upload it privately to R2, create a job, and extract EPUB, TXT, or digital PDF text locally. Use Document AI only for pages requiring OCR. Segment by chapter, analyze bounded chunks, verify source spans, and generate hooks, reveals, topics, and recall prompts. Produce English and Hindi hooks together where practical. Validate their meaning and attribution. Export the same versioned format as the prepared catalog.
- **Shared output.** Both routes use the same validation and review rules. After approval, a separate media job prepares requested narration. Publish a catalog edition only within its rights. Private imports reuse these stages with an owner-scoped destination. Record per-stage status, input revision, and failure reason so a changed voice cannot invalidate analysis.

### Source integrity

An edition records provenance and permissions for excerpts, full reading, translation, narration, and distribution. Default to private until those permissions are known. Validate upload size and type. Isolate untrusted parsing, restrict archive expansion, and strip executable EPUB markup. Treat book text as data when constructing model requests.

Parse digital text directly. Use Document AI for scanned pages where needed. Retain chapter boundaries, page references where available, and a map between normalized text and the source. Flag uncertain OCR for verification. Select complete, meaningful spans across paragraph boundaries.

Sarvam 105B proposes segment IDs and supporting spans in a structured response. The worker verifies that each reference exists and extracts direct quotes from the stored edition. Validate attribution and labels before publication. A failed match blocks quote publication. Creative hooks, imagined conversations, and translations use their own labeled fields. A generated answer must address the hook and cite the source segments that support it.

### Model responsibilities

| Product | Inputs and outputs | Execution |
| --- | --- | --- |
| Sarvam 105B | Source spans to candidate ideas, hooks, explanations, topics, and recall prompts | Background, with structured validation |
| Document AI | Scanned pages to text and source locations | Private ingestion or approved catalog ingestion |
| Mayura or Sarvam Translate | Verified blocks to mapped translations for supported language pairs | Prepare common variants, queue other requests |
| Deepgram Flux TTS | Approved text to development audio | Live testing on demand, with a separate provider budget |
| Bulbul v4 Flash (`bulbul:v4-flash`) | Approved text and selected voice to release narration | Stream requested hooks and source segments on demand |
| Saaras v4 (`saaras:v4`) | Optional spoken answer to editable text | Only when voice input is enabled and requested |
| Sarvam Prism | Prompt, source, and submitted text to a constrained assessment | Interactive, with an uncertain outcome and self-review |

Typed answers bypass transcription. The baseline has no speech recognition dependency. Disable the transcription route and voice controls together until enabled. Skip and cancel actions never trigger scoring. Prism returns a decision. Use a reviewed reference answer for feedback. Sarvam 105B can optionally explain the result against the passage. Keep this extra call separately budgeted.

For long narration, split at sentence boundaries within the selected model's limits. Preserve playback order and source mappings. A complete clip can play without word timings. Only reliable mappings drive source coverage and synchronized highlighting.

### Narration cache and provider switch

A server-side narration interface accepts approved text, locale, voice, and synthesis options. Select the provider by environment and capability. Use deterministic audio fixtures in CI, Deepgram Flux TTS for explicit live development tests, and Bulbul for production. Use fixtures for unavailable test voices. Keep provider credentials out of the clients. [Deepgram voice catalog](https://developers.deepgram.com/docs/flux-tts/voices)

1. Check access and resolve the exact narration text. Build a stable key from the environment, permission scope, source revision, text digest, locale, provider, model version, voice, synthesis settings, and output format. Client playback speed leaves the key unchanged.
2. Check the server store and reuse the immutable recording when available. Browser cache eviction requires only a fresh delivery request. Keep streamed media in private storage behind the access check.
3. On a miss, share the live request in the API and reserve its key in PostgreSQL for 60 seconds. Index keys by edition for withdrawal. Stream to the first listener while validating the completed recording before reuse. Link text offsets to the exact playing segment for highlighting. Never cache reader microphone recordings here.
4. Switch providers only after Deepgram development checks. Stream short, stable sentence groups in order, preserving punctuation and dialogue without an LLM. Permit one upcoming segment while listening. Validate complete audio before cache publication and discard incomplete responses. Recheck access on replay. Separate development and release keys.

### Cost controls

Estimate cost from submitted characters, including failed attempts. Use an explicit ₹30 cumulative cap for the Sarvam test run. No bulk generation or release manifest is needed.

Track reserved and actual usage by provider, book, card, language, and operation. Reserve budget atomically before dispatch and reconcile usage after completion. Stop scheduling at the configured ceiling. Record model usage and estimated credits per operation. Enforce configurable limits before scheduling work. Prioritize approved reading content and common narration over speculative variants. Preserve reading access if credits run out.

[Structured outputs](https://docs.sarvam.ai/api/token-factory/chat-completions) · [Bulbul](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul) · [Saaras](https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras) · [Mayura](https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura)

### Reliable job delivery

The API creates a job and an outbox row in one database transaction. The outbox holds messages that still need publishing. The publisher sends the job ID through the Cloudflare Queues HTTP API. A Bun consumer pulls messages over HTTP. Messages contain references and a schema version. Private book text stays out of the queue.

1. Claim the job with a bounded lease. Acknowledge already completed duplicates. Respect an active lease held by another worker.
2. Check the edition version, access scope, available credits, and existing artifacts. Persist intermediate results so retries can resume.
3. Write versioned output to R2. Commit its database reference and mark the job complete only if the lease and edition version still match.
4. Acknowledge delivery after the durable commit. Retry transient failures with bounded backoff. Record permanent failures and send exhausted work to a dead-letter queue for inspection.

Choose a visibility timeout that covers each bounded task. Split lengthy imports into independent jobs. Reconcile expired leases and unpublished outbox rows. A crash after an external model call and before persistence can still incur a second charge. Track attempts and use provider idempotency when available.

[HTTP publishing](https://developers.cloudflare.com/queues/examples/publish-to-a-queue-via-http/) · [Pull consumers](https://developers.cloudflare.com/queues/configuration/pull-consumers/) · [Delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)

## 9. Delivery, privacy, and degraded behavior

Serve the static web build through Cloudflare Pages or equivalent static hosting. Run the API and consumer as separate Bun processes on a host with regional placement and durable worker availability. The exact host remains open. Expo EAS is an option for distributing native builds.

Use an R2 custom domain and cache rules for approved public assets. Keep private uploads, restricted narration, and user-specific files in private storage with short-lived authorized access. Never cache personalized pages in a shared CDN. On withdrawal, revoke access, invalidate affected public objects, and remove the edition from candidate queries. Check authorization again before publishing queued work.

| Failure | Reader experience | System response |
| --- | --- | --- |
| Feed request times out | Keep the visible card and offer retry | Reuse the cursor and deduplicate returned items |
| Audio cannot load | Text remains available | Cancel stale playback, retry only for the active selection |
| Translation is pending | Show the available language and job state | Reuse an existing generation job |
| Microphone is unavailable | Allow a typed reflection | Skip recording and transcription |
| Recall evaluation is uncertain | Show source and self-review | Exclude the attempt from assessed accuracy |
| Queue or model service is unavailable | Previously published cards remain usable | Retain jobs and expose processing status |
| Session expires | Preserve authorized local progress and ask for sign-in | Revalidate identity before replaying pending mutations |
| A source disappears | Explain availability and offer another title | Drop stale references and suppress restricted content |

Keep API keys, database credentials, and signing material in server environments. Separate public build configuration from server secrets. Authenticate private asset access and check resource ownership at each boundary. Rate-limit generation, imports, and voice endpoints. Use separate namespaces for public assets and each private owner.

Keep raw microphone input transient by default. Exclude audio, transcripts, source text, personal reflections, and session tokens from telemetry. Account erasure removes associated private artifacts and queued work as well as database records. Retention windows and external processing disclosures require explicit product decisions.

[Cloudflare R2 caching](https://developers.cloudflare.com/cache/interaction-cloudflare-products/r2/)

### Web deployment boundary

The web host routes application paths to the Vite entry point and forwards `/api/auth/*` and `/v1/*` to Elysia before the SPA fallback. Private responses bypass shared caches. Use isolated databases, R2 storage, queues, auth origins, and Sarvam budgets for previews and production. A public demo must work with guest access and precomputed assets. Automated checks use deterministic fixtures and isolated services.

## 10. Performance and verification

These budgets apply to production-like builds. Report network, device, catalog size, and whether the database and caches were warm with each result.

| Interaction | Proposed budget | Measurement |
| --- | --- | --- |
| First usable feed | Under 2 seconds on a defined good 4G profile | Navigation start until first readable, interactive card |
| Warm feed request | p95 below 150 ms | API receipt to response, with separate network and cold-start timings |
| Prepared swipe | Zero blocking network requests and zero model calls | Trace input through the next visible card |
| Web responsiveness | p75 INP at or below 200 ms | Real-user interaction latency by device class |
| Animation | 16.67 ms per frame at 60 Hz, 8.33 ms at 120 Hz | Frame timing and dropped frames on supported devices |
| Preloaded audio | Under 200 ms | Play intent to playback start |

Use Bun Test for deterministic ranking, source verification, rights, progress math, and retry behavior. Exercise migrations and concurrent writes against isolated PostgreSQL data. Run Playwright locally for web gestures, keyboard access, sign-in, reader restoration, stale audio cancellation, and offline recovery. Record relevant browser results in the PR. If native work is selected, verify a release-like native build on actual devices for frame timing and audio behavior. Simulators support functional checks.

Track request latency, database activation, queue age, retries, credit use, and asset reuse. Relate feed impressions to expansions, new source coverage, delayed recall, and returns through stable pseudonymous IDs. Keep these measures independent of a specific analytics vendor. Sentry and PostHog are candidates subject to privacy configuration.

### Acceptance cases across boundaries

- A prefetched card remains absent from history until visible. Repeated impressions produce one library entry.
- A guest reads overlapping spans in two languages and then signs in twice. The merged account counts each source unit once.
- A reader opens a hook, scrolls halfway through a chapter, returns to the feed, and revisits the book. The feed and chapter restore their independent anchors.
- A reader opens a card while its voice request is pending, then changes books. The late response cannot start playback.
- A duplicate job arrives after the asset commit. The consumer acknowledges it without regenerating the clip.
- An edition is withdrawn during translation. The late job cannot make that edition accessible.
- The Sarvam credit balance reaches its limit. Existing stories, sources, and saved progress remain available.

[Web interaction latency](https://web.dev/articles/optimize-inp) · [React Native performance](https://reactnative.dev/docs/performance)
