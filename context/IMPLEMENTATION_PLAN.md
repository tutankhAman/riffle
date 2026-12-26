# Riffle implementation plan

[Product context](CONTEXT.md) · [Product requirements](PRD.md) · [Technical architecture](ARCHITECTURE.md)

The required outcome is a polished, deployed web app that a guest can use on a phone or desktop. Complete the web interface against realistic fixtures before connecting production services. Preserve that experience through integration. Optional native development starts only after the integrated web release passes its acceptance gate.

## Delivery rules for every phase

### Commits and pull requests

- Check the current branch, working tree, remote default branch, repository instructions, and required checks before changing files. Preserve unrelated work. If the remote is empty, establish its initial base with a minimal repository commit before opening the first feature PR. Never overwrite an existing default branch.
- Start each phase from the latest accepted base. Keep each branch focused on one reviewable outcome. A phase may need several sequential PRs. Finish each PR before opening its dependent successor.
- Commit regularly at coherent, working checkpoints. Keep commits in dependency order. Pair a behavior change with the tests that demonstrate it. Keep generated schema changes with the corresponding migration. Review the staged diff before each commit.
- Use Lefthook to run Bun lint and Biome format checks on staged source files before each commit.
- Use `chore[topic]: message` for every commit subject. Replace `topic` with the area changed and `message` with a short description starting with an action verb. Keep the square brackets and a single space after the colon.
- For example, a reader change might start with `chore[reader]: define source anchors for edition blocks`, followed by `chore[reader]: open a passage at its cited paragraph` and `chore[feed]: restore the feed after browser Back`. Avoid end-of-phase dumps, arbitrary empty commits, and unrelated cleanup.
- **Name each PR after the change delivered.** Use an action and a concrete result, such as `Restore the reader position after a language change`. Never include a phase number, "Codex", or an agent prefix in the title. The example titles below illustrate scope. Adjust each one to the actual diff.
- In the PR body, state the reader-visible outcome, relevant requirement IDs, acceptance evidence, local checks, remaining limitations, and any migration or rollback considerations. Include before-and-after UI captures for changed screens. Keep secrets and private content out of evidence.

### PR monitoring and advancement

1. Run applicable formatting, lint, type, test, and build checks locally. Run relevant Playwright tests locally for web changes and record their results in the PR. Fix failures before requesting review.
2. Open the PR against the intended base. Immediately monitor the latest head commit until all applicable checks finish. Keep responsibility for the PR while checks are queued, pending, or running.
3. Inspect failing logs, reproduce the problem where possible, fix the cause, and commit the correction on the same branch. Push and monitor the new head. Retry a transient infrastructure failure only after identifying it. Preserve required checks and assertions.
4. Address actionable review feedback and resolve conflicts. After any new push or base update, confirm the checks belong to the new head. A canceled run, missing expected workflow, or skipped required job does not satisfy the gate.
5. If credentials, unavailable runners, or required human approval block progress, record the blocker, link the run, and hold the phase. Resume monitoring when unblocked. Never treat an unavailable check as passed.
6. **Advance only after all applicable checks pass on the latest head, deliverables are verified, and required reviews are satisfied.** Follow repository merge policy and authorization. If merge requires a maintainer, wait for integration. Start dependent work from the accepted base.

Every phase closes with its listed deliverables plus the PR link, final commit identifier, check results, and acceptance evidence. Record these in the PR. The first PR establishes CI. A green build alone cannot establish interaction quality.

## Web interface

Use a deterministic local data adapter through the same client-facing operations intended for Eden. Include complete and partial editions, a new guest, a returning reader, translated text, and a nearly exhausted feed. Give fixtures stable IDs and resettable state. Separate fixture-only demonstrations from production routes and analytics.

### Phase 1. Web foundation and visual direction

**Outcome.** A fresh checkout runs a responsive web shell and a repeatable quality suite.

- Pin a Bun 1.5 release for local development and CI. Set up strict TypeScript, Bun Workspaces, Turborepo, `bun lint`, `bun check`, Biome formatting, Bun Test, and Lefthook. Set up Playwright for local browser verification. Add only the web app and shared packages that the shell needs.
- Build React and Vite with Tailwind CSS. Establish typography, spacing, motion, focus, contrast, and responsive tokens. Check font fallback on Indian scripts and long book titles.
- Define the browser routes and history behavior for discovery, book detail, reading, library, profile, and preferences. Design the desktop reading column and phone layout around the text.
- Provide a rights-cleared sample catalog, local cover assets, one translated passage, and playable sample audio. Establish a visual reference for a hook and its expanded reading state.
- Add pull-request CI for Biome format checks, `bun lint`, `bun check`, Bun unit tests, and the web production build. Keep browser checks local.

**Deliverables**

- A runnable web workspace, setup instructions including Lefthook installation, reproducible lockfile, fixture adapter, and CI workflow.
- Desktop and phone captures of the shell, card, and reader typography. Include enlarged text and a non-Latin script.

**Exit check.** A clean checkout can install, run, test, and build the web app without production credentials. Lefthook catches lint and format errors before a commit. The PR shows passing CI results and a recorded local browser smoke test.

**Example PR title:** Establish the responsive Riffle web shell and quality checks

### Phase 2. Discovery cards and swipe behavior

**Outcome.** A guest can browse a convincing book feed with touch, pointer, or keyboard. Covers R4 and R5.

- Build curiosity gaps, direct quotes, and mini stories with artwork, book identity, attribution, estimated reading time, and a story-specific action. Label original, generated, and translated material.
- Exercise the three Greene examples in the PRD as editorial mockups. Use a permitted source for the full chapter demonstration.
- Implement snap paging, directional gesture resolution, trackpad and keyboard controls, accessible buttons, focus management, and reduced motion. Keep swipe actions away from browser edge gestures.
- Add independent like, bookmark, and playback controls. Start playback only on request. Handle rapid swipes and late media events.
- Window rendered cards, prefetch nearby content, and simulate loading, exhausted pages, unavailable assets, and connection failures.

**Deliverables**

- A navigable feed with three card formats, reversible actions, working sample audio, and recoverable loading states.
- Interaction tests and phone and desktop recordings showing fast paging, accurate snapping, and one active audio source.

**Exit check.** Repeated vertical swipes never trigger expansion accidentally. A prepared card opens without waiting for a request. Keyboard users can perform every advertised action.

**Example PR title:** Build the swipeable book discovery feed

### Phase 3. Reveal, source reader, and Book Mode

**Outcome.** A reader can follow a hook into the original work and return without losing their place. Covers R6 and R8.

- Make the first reveal answer the hook. Link context, story, deep dive, and full reading according to availability. Anchor direct quotes to their exact source.
- Build book detail, chapter navigation, typography controls, text selection, source labels, and a mismatch report interaction. Show a clear endpoint for partial editions.
- Add Book Mode with a single-edition boundary, ordered cards, start, resume, and return to the independently preserved mixed feed.
- Persist anchors through browser Back, refresh, deep links, resized windows, and font changes. Show a sensible return destination for a direct link opened in a fresh tab.

**Deliverables**

- A complete sample journey through a hook, reveal, book detail, source, next chapter, Book Mode, and return.
- Browser tests for deep links, partial access, reading position, and restored focus.

**Exit check.** A first-time reader finds the answer in one action. A returning reader resumes the same paragraph after a layout change. No other title enters Book Mode.

**Example PR title:** Connect curiosity cards to the full reader and Book Mode

### Phase 4. Onboarding, library, and profile

**Outcome.** A guest can shape the feed and see evidence of their reading. Covers R1 to R3 and R9 to R11.

- Implement skippable genre selection, language choice, sample calibration, editable preferences, and a diverse default. Show how preferences change fixture recommendations.
- Record settled encounters, direct opens, skips, saves, book likes, and active reading locally. Use a shared pure function for source-range unions and idea completion.
- Build discovered, current, completed, liked, and saved views. Display resume actions, separate coverage measures, streak, reading time, page data where available, recall counts, and Reading DNA.
- Design signed-out and signed-in states, guest merge consent, conflict resolution, deletion confirmation, and preference reset. Simulate authentication locally with clearly identified test accounts.

**Deliverables**

- Usable onboarding, a persistent IndexedDB guest library, progress calculations, profile views, and account-state previews.
- Tests for empty history, overlapping passages, a translation reread, an incomplete catalog, and clearing one book.

**Exit check.** The PRD example reports 25% of ideas explored and 6% of source text read. A skip records discovery only. A prefetched card adds nothing. Reloading preserves the result.

**Example PR title:** Personalize onboarding and show reading progress by book

### Phase 5. Multilingual reading, recall, and web UI acceptance

**Outcome.** The complete web baseline can be reviewed without live AI or authentication dependencies. Covers R12 to R14 and the web interaction requirements.

- Add independent reading and narration languages, translation toggle, seek, speed, pause, resume, and fallback behavior. Use mapped sample media and preserve the source anchor.
- Build delayed recall with a typed answer, skip, assessed and uncertain responses, and a source link. Simulate scoring in fixtures. Confirm that typed recall and playback never request microphone access.
- Review the entire route set in Chromium, WebKit, and Firefox. Inspect widths around 320, 390, 768, and 1440 pixels, landscape, enlarged text, keyboard-only use, screen-reader order, and reduced motion.
- Inspect empty, long-content, loading, stale, offline, unavailable-media, and failure states. Fix clipping, layout jumps, conflicting gestures, unreadable text, focus loss, and competing audio. Capture repeatable screenshots after corrections.

**Deliverables**

- A reviewable web preview with all baseline screens and fixture transitions, plus a browser and accessibility acceptance matrix.
- Visual regression references, a walkthrough recording, and issue resolutions for each blocking or major UI defect.

**Exit check.** Complete onboarding, discovery, expansion, source reading, listening, saving, resuming, and recall on phone-sized and desktop browsers. Resolve major usability defects and inspect the corrected screens before starting live integration. A simulated response demonstrates UI behavior only.

**Example PR title:** Complete multilingual reading and polish the responsive web experience

## Live web integration

Keep the accepted web screens as the visual reference. Replace each fixture operation behind the existing interface. Preserve fixture mode for deterministic tests.

### Phase 6. Accounts, database, and synchronized history

**Outcome.** Readers can carry their library and position across browsers.

- Add Elysia, Eden Treaty, TypeBox, Drizzle, Neon, and Better Auth. Separate type exports, browser code, and server secrets. Review generated migrations and constraints against an isolated database.
- Seed a small fixture subset with stable edition and idea IDs. Expose book, reader, profile, report, and library endpoints. Validate ownership and permitted depth. Connect web queries through TanStack Query.
- Implement consented merges, session renewal, sign-out, event deduplication, revision conflicts, offline replay, deletion epochs, and account erasure. Keep pending events scoped to the correct account.
- Test concurrent updates, revoked sessions, malformed events, and two-account isolation. Ensure that old devices cannot restore erased history.

**Deliverables**

- A working API, reviewed migrations, reproducible catalog seed, generated type inference through Eden, and integrated account and library screens.
- Integration evidence from two browser sessions, including guest merge replay, denied cross-account access, and deletion recovery.

**Exit check.** Reading in one browser and resuming in another preserves the correct anchor and unique coverage. Replaying a batch or merge adds no duplicate credit.

**Example PR title:** Sync guest reading progress and libraries through authenticated accounts

### Phase 7. Prepared catalog, book processing, and test narration

**Outcome.** The prepared catalog can be loaded repeatedly. A new book can independently run through the full processing pipeline.

- Prepare versioned catalog files for eight genres with three books each. Target 30 reviewed ideas per title, about 720 cards with English and Hindi hooks. Seed the catalog twice and verify stable IDs, unchanged reader state, and zero model calls during seeding.
- Provide an operator CLI to upload a book, inspect stage status, resume failed jobs, review results, and export the same catalog format. Parse EPUB, TXT, and text PDFs locally. Use Document AI for scanned pages.
- Document rights by edition and permitted use. Include complete and partial editions. Normalize chapter text, retain source references, and verify quote spans against immutable source text.
- Connect the transactional outbox, Cloudflare Queues HTTP publisher and pull consumer, Bun worker, and R2. Separate private inputs from approved public assets. Configure CDN caching and withdrawal.
- For new books, use Sarvam 105B to propose hooks, retellings, topics, and recall prompts. Validate structured output and inspect the promise, answer, attribution, and supporting span before publication.
- Prepare bilingual hooks and use Mayura or Sarvam Translate for additional translations as needed. Add separate Deepgram Flux TTS and Bulbul adapters. Generate test clips with Deepgram only on demand. Use fixtures in CI.
- Persist generated narration in R2 under provider-specific keys. Coalesce concurrent misses. Track per-book, card, language, and provider spend. Enforce budget ceilings, retry bounds, leases, and dead-letter handling.
- Exercise duplicate delivery, partial publication, provider timeout, credit exhaustion, and withdrawal during generation.

**Deliverables**

- A versioned 24-book seed, rights and coverage report, operator upload tool, and a deployed worker in an isolated environment. Include one newly processed book with verified bilingual clips.
- Trace evidence linking a published card to its original source and generation record. Include credit usage and recovery evidence for failed jobs.

**Exit check.** A deliberately mismatched quote is blocked. A completed job replay, repeated playback, and a cold CDN reuse the stored asset. Concurrent requests create one generation job. Existing cards remain readable during provider failure. Private files stay inaccessible through public URLs.

**Example PR title:** Seed the bilingual catalog and process uploaded books

### Phase 8. Live feed and adaptive recommendations

**Outcome.** Actual reading behavior changes future recommendations while the current session stays stable. Covers R7 and the integrated feed.

- Connect eligible catalog pools and the shared signal model. Start with the PRD distributions. Apply explicit book interest, repeated engagement, topic decay, exploration, and delayed recall eligibility.
- Enforce one idea per language variant group. Prefer unread sections of a frequently opened title. Respect Book Mode, edition permissions, and empty-pool fallbacks.
- Implement scoped cursors, retry-safe selection, and bounded page caching. Handle stale sessions and withdrawn items. Keep guests' detailed history local.
- Test scripted readers with no preferences, one favorite book, broad interests, depleted genres, and repeated skips. Compare the mix across a sufficiently large rolling window with the intended distribution.

**Deliverables**

- An integrated mixed feed and Book Mode with reproducible ranking fixtures and a report showing sample allocations and fallback reasons.
- Pagination, retry, language deduplication, access control, and cold-start tests. Include a network trace for prepared swipes.

**Exit check.** Repeated engagement increases the chosen title's future presence when unread content exists. Unfamiliar material still appears in mixed discovery. Retried pages preserve order without introducing duplicates.

**Example PR title:** Adapt discovery to reading habits while preserving feed position

### Phase 9. Live narration, language switching, and memory

**Outcome.** A web reader can hear, understand, and revisit a passage using live services.

- Automatically narrate the active settled hook by default. Persist mute and stop on mute, swipe or language change. Provide a gesture fallback. Never generate all variants.
- Stream approved text on demand, share server cache misses, reject truncated results and preserve punctuation without an LLM. Test Deepgram first, then Bulbul with a ₹30 test ceiling.
- Add continuous book listening from a source anchor with bounded lookahead, pause, resume, speed, cancellation and readable fallback. Verify cache reuse and withdrawal.
- Select due ideas from actual history. Assess submitted typed answers directly with Sarvam Prism against the authorized source. Keep skip available.
- Show the captured idea, missed detail if supported, and original passage. Route uncertain results to self-review. Update recall statistics without counting skipped or unassessed attempts.
- Validate privacy boundaries for reflections. Ensure the budget limits applied to catalog generation also cover interactive calls.

**Deliverables**

- A working multilingual web session with real narration, a typed reflection, and a later source-linked review.
- An integration matrix covering autoplay, mute, language pairs, segment transitions, cache reuse, interruption, uncertain scoring, network failure and credit exhaustion.

**Exit check.** Changing languages or replaying audio preserves reading coverage. A switched card cannot start a stale clip. A reader can complete recall with speech recognition disabled. Production playback makes zero Deepgram calls.

**Example PR title:** Serve cached Bulbul narration and assess typed recall with Prism

### Phase 10. Integrated web polish and release

**Outcome.** A guest can use Riffle at a public URL with real content and working services.

- Re-run the complete web UI acceptance suite against production-like data. Review every changed screenshot. Inspect long sessions, browser navigation, memory growth, real phone browsers where available, and failure recovery.
- Measure the architecture budgets for first card, warm and cold feed requests, interaction latency, prepared swipes, frame timing, and preloaded audio. Document device, network, build, and sample size. Keep lab results separate from field percentiles.
- Verify access controls, session cookie routing, asset withdrawal, deletion, logging redaction, job health, budget alerts, production configuration, database recovery, and rollback. Confirm that fixture accounts and mock providers cannot appear in the public build.
- Deploy the static web app and API with correct deep-link routing, the worker, and isolated production resources. Smoke-test the actual public URL in a clean browser. Fix regressions and repeat verification.
- Prepare setup instructions, a working link, and a concise demo of curiosity, reading, language switching, and retention. Document real Sarvam integrations and keep project updates distinct from final submission.

**Deliverables**

- A verified public web release, reproducible setup guide, deployment and rollback notes, demo recording, and source attribution record.
- A release report mapping R1 through R14 to evidence, with screenshots, browser results, performance traces, access checks, and any remaining minor limitations.

**Exit check.** The production guest and authenticated journeys both pass. Resolve blocking or major defects, broken source attribution, private-data exposure, and failed required checks. Record unmet performance targets with evidence and an explicit acceptance decision. Verify the final deployed revision. This completes the required project.

**Example PR title:** Harden and release the responsive Riffle web app

## Optional extensions after web acceptance

Each optional phase has its own decision to proceed. Skipping an extension leaves the web release complete. The native client can start directly after Phase 10. If an extension changes the shared contract, repeat the web regression checks before accepting it.

### Phase 11. Optional richer web discovery

**Outcome.** Readers can try deeper editorial formats without losing source clarity.

- Add selected dilemmas, hot takes, plot hooks, questions, challenges, and clearly attributed imagined conversations. Connect opposing views to their respective sources. Keep poll responses distinct from book likes.
- Evaluate kinetic typography with verified timing, licensed atmospheric audio with independent mute, and richer artwork under reduced-motion and low-bandwidth conditions.
- If spoken answers are selected, add an opt-in microphone control and Saaras v4 transcription. Allow cancel, transcript correction, and explicit submission to the existing typed assessment endpoint. Keep recordings transient. Test denial, silence, cancellation, and a failed transcription without losing a typed draft. Deepgram speech recognition is unnecessary.
- Add adaptive recall spacing and an optional monthly Reading DNA portrait based on aggregate behavior. Explain the reporting window and handle sparse history.

**Deliverables**

- A preview of each selected format with sources, accessible alternatives, privacy checks, and performance comparisons against the accepted feed. If enabled, include a voice recall demonstration with failure and cancellation tests.

**Exit check.** Readers can identify generated material, navigate with motion and sound disabled, and reach each supporting passage. The web release suite remains green.

**Example PR title:** Add source-linked debates and interactive reading cards

### Phase 12. Optional private book imports

**Outcome.** Readers can use Riffle with an edition they provide privately.

- Expose the Phase 7 operator pipeline through an owner-scoped web upload screen for EPUB, TXT, and PDF. Show OCR review, progress, retry, and deletion controls.
- Reuse the source and narration pipeline within the owner's permission scope. Keep private assets separate from public generation caches, recommendations, and logs.
- Test corrupt files, interrupted processing, duplicate uploads, unauthorized access, and deletion during a running job.

**Deliverables**

- A private import interface, representative test files with documented rights, and evidence of owner isolation and deletion.

**Exit check.** A private book appears only in its owner's library. A second account cannot retrieve it. A late job cannot restore a deleted import.

**Example PR title:** Import personal books into a private reading library

### Phase 13. Optional iOS and Android client

**Outcome.** A native client delivers the accepted web reading behavior through platform-specific interactions.

- Confirm the web release gate first. Set up Expo, compatible Node.js LTS tooling, Xcode Simulator, and an Android virtual device on macOS. Verify Metro resolution and shared types without bundling server code.
- Connect Better Auth with SecureStore and authenticated Eden requests. Reuse query keys, domain rules, source anchors, and design tokens. Use a native persistence adapter for pending events.
- Build the native interface with Expo Router, a virtualized feed, Reanimated, Gesture Handler, Expo Audio, and optional haptics. Introduce Skia only for effects justified by profiling.
- Verify onboarding, reader depth, Book Mode, library, profile, typed recall, optional spoken answers when enabled, permissions, interruptions, offline recovery, and cross-device synchronization. Check accessibility, screen sizes, and reduced motion.
- Exercise both simulators. Measure release-like builds on physical devices for frame timing, audio focus, microphone behavior when enabled, and haptics. Record untested device combinations explicitly.

**Deliverables**

- Runnable iOS and Android builds, platform setup instructions, a native walkthrough, and a feature parity matrix against the accepted web experience.
- Physical-device results for each claimed performance target, authentication and continuity evidence, and a passing web regression suite.

**Exit check.** A reader starts a book on web, continues on either native platform, and returns without losing position or double-counting coverage. Native release readiness requires device evidence. Web delivery remains independent.

**Example PR title:** Bring the Riffle reader and synchronized library to iOS and Android
