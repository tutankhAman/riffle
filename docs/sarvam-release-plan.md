# Riffle · Read More Books

Release plan for December 27–29, 2026 · All times IST · Proposed scope

**Help someone who came to scroll leave with a book they want to continue and an idea they can explain tomorrow.** Start in Discover with no account, title selection or upload required. Keep the current navigation, quiet reader, cover grid and Profile settings. Every addition should help someone open a book, understand a line, remember an idea or return to it.

## The experience to ship

Imagine a reader finds the opening of _Pride and Prejudice_ in Discover. They open the original, compare a sentence in Hindi and leave a note about why Mrs Bennet is excited. Later, the feed asks what the new arrival means to her. The reader answers in their own words. Riffle shows the passage behind the feedback, then offers to continue the chapter. A week later, Reading Stats brings them back to that same idea.

The memorable moment is **seeing your own earlier thought beside the source after you try to remember it**. Hide the note and the answer until the attempt ends. Keep personal reflections out of grading. If there is no note, the passage stands on its own.

| Existing surface         | Change                                                                                                    | Keep out of the way                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Discover and book detail | A short, optional narrated introduction for selected books. Keep Read or listen primary.                  | No extra feed slide, forced preview or competing playback.                      |
| Reader                   | Select a sentence for Translate or Add note. Offer the same actions for a paragraph by keyboard or touch. | Preserve native copy, page turns, font settings and source position.            |
| Library                  | A saved note opens the relevant passage in the existing book view.                                        | No separate notebook destination.                                               |
| Delayed recall           | Keep text and short spoken answers. Offer Talk it through for a brief conversation about the due idea.    | No floating assistant or unsolicited calls.                                     |
| Reading Stats            | This week shows one observation and one action, such as Revisit this passage.                             | Keep the existing calendar, delayed recall and cover grid. No second dashboard. |

## What the score rewards

The supplied rubric matches the [event points table](https://www.sarvam.ai/year-end-hackathon#points). The leaderboard contributes **10%** of the final result. Judges review the whole submission for the other **90%**. The five questions below make up the 50-point leaderboard project score. Separate judge weights were not published there.

| Project question, 10 each | Evidence to aim for before release                                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Does it work?             | A first-time guest on a phone opens a real source, finishes a passage, answers a due question, sees evidence and resumes after reload without assistance. Repeat with the mic denied.            |
| Sarvam depth              | Follow one idea ID from a grounded card to multilingual reading, speech and assessment. Include a redacted real run and source links for each claimed product.                                   |
| Usefulness                | Watch three new readers try the flow without coaching. Record how many opened the book, finished the passage, attempted recall and returned the next day. Report actual counts and time windows. |
| Originality               | Show a thought saved in one language resurfacing after a delayed answer in another, next to the exact source. Test that the feedback distinguishes meaning from verbatim wording.                |
| Polish                    | Test touch, keyboard, reduced motion, muted playback, large text and slow service. Publish a short captioned walkthrough and test setup from a clean checkout.                                   |

| Leaderboard item       |    Points available | Release action                                                                                                                            |
| ---------------------- | ------------------: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Progress               |                  50 | Latest stage only. Started 10, Building 30, Shipped 50. Complete final submission with setup and a live link or video.                    |
| Sarvam products        |                  70 | First three earn 10 each, eight further products earn 5 each. Verify real use in public code.                                             |
| Build streak           |                  40 | Five days at 5 plus 15 for all five. Local history shows Dec 25–27. Confirm public credit and publish meaningful work on Dec 28 and 29.   |
| Project                |                  50 | Use the five checks above. Reviewers award these points.                                                                                  |
| Indian languages       |                  20 | Demonstrate ten working Indian languages at 2 each. English is additional.                                                                |
| Live app, demo, README |                  25 | 10 for public access, 10 for working video, 5 for clear setup. Deliver all three.                                                         |
| Sharing                | 4 per approved post | Up to five daily, resetting at midnight IST. Link each real update separately with @SarvamAI, @SarvamForDevs and #SarvamYearEndHackathon. |
| Feedback               |                  10 | Submit once using the registered email, with a reproducible example, actual result and suggested improvement.                             |

These categories yield a **265-point scenario before posts** if all listed checks earn full credit. Add four per approved eligible post. This is a planning calculation, not a prediction or a final-score conversion. Moving from six credited products to eleven adds 25 points. Securing the last two commit days is worth the same if the first three qualify. A working public link, demo and setup guide together also earn 25.

## Eleven products, one reading journey

Code inspection establishes the following starting point. Hosted availability, live output and organizer credit still need verification.

| Product                   | Existing path or proposed proof                                                                                                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sarvam 105B               | [Analysis](../packages/ai/src/analysis.ts) and [prose translation](../packages/ai/src/translation.ts). Show a generated card opening the correct edition and paragraph.                               |
| Token Factory             | [Sarvam documents](https://docs.sarvam.ai/api/token-factory) 105B and Prism on this platform. Separate credit is uncertain. Use its embeddings endpoint for a distinct related-passage feature below. |
| Prism                     | [Assessment](../packages/ai/src/prism.ts). Test paraphrase, partial answer, contradiction and uncertainty against a reviewed answer.                                                                  |
| Saaras                    | [Short spoken recall](../apps/api/src/transcribe.ts). Demonstrate editable transcription and cancellation on a signed-in hosted session. The current Dictate button uses Saaras.                      |
| Bulbul                    | [Speech](../packages/ai/src/speech.ts). Show the heard sentence tracking the displayed translation and correct resume after pausing. Verify the recording provider.                                   |
| Document AI               | [Cloud import](../apps/api/src/cloudBooks.ts). Use an authorized scanned sample, show extracted text and open the private reader. A local text upload alone proves little here.                       |
| Mayura / Sarvam Translate | Add selected-text translation. Existing whole-page translation uses 105B.                                                                                                                             |
| Dictate                   | Add editable spoken notes attached to source passages.                                                                                                                                                |
| Content Studio            | Dub a short original introduction through a reproducible publishing job and play it on the book detail page.                                                                                          |
| Voice Agents              | Start a bounded browser conversation on a due recall card.                                                                                                                                            |
| Cowork                    | Have an agent prepare a weekly recommendation for the Reading Stats card through a restricted connector.                                                                                              |

### 1. Translate a line and save a thought

Build one selection menu in [Volume](../apps/web/src/reader/Volume.tsx). Anchor each action to edition revision, block ordinal and source range. Start with single-block selections in original text. On translated pages use the corresponding whole paragraph until exact alignment is available. Never apply translated character positions to the original.

- **Translate** opens a small comparison sheet with the original, translation and language control. Resolve the range on the server, enforce supported pairs and length limits, and call [Sarvam Translate](https://docs.sarvam.ai/api/api-guides-tutorials/text-processing/overview). Reuse the reader preference as a default. Closing the sheet leaves the book language, audio and position unchanged. Cache public results by source revision, range, pair and model. Cancel stale requests. Preserve the [existing translation consent](../apps/web/src/reader/useTranslation.tsx) for imports.
- **Add note** opens a text draft. Signed-in readers can record a short clip with [Dictate](https://docs.sarvam.ai/api/api-guides-tutorials/dictate/overview). Pause narration, show recording state and Stop/Cancel, then return editable text. Pass public character names as vocabulary where useful. Keep audio transient. Save only confirmed text. Label the Saaras recall action “Speak answer” so the two jobs are clear.
- Store notes by reader, ID, anchor, text and update time in IndexedDB for the first release. Label them “On this device”. Support edit, delete and return to passage. Isolate accounts, purge related notes on import deletion and handle changed editions without silently jumping to the wrong line. Defer cross-device notes until sync and deletion are tested.
- **Pass when** Hindi and English notes survive reload and font changes, cancel saves nothing, denied mic leaves typing usable, and another reader cannot see a note. Start on public books. Disable cloud actions on private text until authorization, consent and deletion are covered.

### 2. Give the reader one reason to continue

Use Token Factory embeddings at catalog publication time for reviewed public passages. Precompute one related idea from a different book per eligible idea. Exclude duplicates and unavailable editions. Curate a small evaluation set and compare the matches with existing genre recommendations. Publish links only where the relationship is clear. After feedback, keep Continue reading primary and offer one related passage when useful. If the match is weak, omit it. Never embed private notes or alter feed ranking for this experiment.

Use the [Content Studio dubbing API](https://docs.sarvam.ai/creative/studio-overview) from an operator script for one original 15–20 second, spoiler-free book introduction. Start with English source and a reviewed Hindi dub. Save job provenance, captions, locale and asset revision in a catalog manifest. Serve the result on demand with a transcript and a route to the first passage. Check that leaving stops playback, the intro never counts as reading time, and a missing asset hides the control. Expand to more books after the first passes.

### 3. Let readers talk through one idea

[Voice Agents supports web sessions](https://docs.sarvam.ai/voice-agents/overview). Test deployment access, session authorization, transcript delivery, provider retention and cost on day one. Begin with one public book in Hindi and English. No phone number is needed.

1. Offer Talk it through only on a due question. Explain audio handling before microphone access. The server validates the session, idea and budget and supplies a short-lived session credential. Keep provider keys server-side.
2. Give the agent the reviewed question and only the relevant public context. Ask one neutral follow-up at most. Do not reveal the answer, discuss later chapters or let the agent update progress.
3. End on demand or after 60 seconds. Show the reader's own words for correction. Only explicit submission goes through the existing [recall path](recall.md). If the agent provides a hint, mark the session as practice and exclude it from independent recall results.
4. Show source evidence, then the saved note and Continue reading. Preserve the existing 30-second eligibility and review intervals. Disconnect, cancellation and duplicate callbacks must never create attempts. Release the microphone on navigation. If transcript separation fails, keep conversation practice-only and offer the standard answer field.

### 4. Turn the week into a next step

Use [Reading Stats](../apps/web/src/profile/ReadingStats.tsx) and its calendar to compute the last seven local dates, active days and reading minutes. Keep latest recall outcomes separate from weekly totals unless dated attempts exist. Riffle selects eligible public passages and resolves all links. Prioritize a due review, then an unfinished book, then a related idea.

For opt-in accounts, test a [Cowork custom connector](https://docs.sarvam.ai/changelog/2026/11/30) that fetches a short-lived job containing aggregates and opaque candidate IDs, then returns one ID and a short reason. Riffle renders the numbers locally and validates the choice against the current reader. Use a scoped credential, expiry, single-use write and a weekly deduplication key. Exclude emails, notes, audio, answers, filenames and private book metadata. Reject stale, invented or cross-account results. Disable future jobs on opt-out.

An example card might read “You read on three days this week. Revisit the opening of Pride and Prejudice.” Show one button that opens the actual passage. With no activity, offer a first read. With no agent response, use the local suggestion. Confirm connector and scheduling access before promising automatic reports. A local fallback earns no Cowork claim.

## Delivery order and release checks

| Date             | Work and decision                                                                                                                                                                                                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dec 27           | Verify the public guest journey and the five existing model/service paths. Test access for Voice Agents, Cowork and dubbing immediately. Pick one reviewed passage. Build selection, comparison and anchored notes. Invite testers early enough for a next-day return.                                     |
| Dec 28           | Finish Dictate and connect notes to feedback. Integrate the browser conversation if the access test passed. Publish one dub and related passage. Connect the weekly card. Commit tested increments. Start language and mobile checks.                                                                      |
| Dec 29 morning   | Freeze new features. Complete language checks, next-day reader observations, failure tests and clean setup. Hide incomplete controls. Commit release fixes, record the working build and submit a progress update early.                                                                                   |
| Dec 29 afternoon | Check the public repo, anonymous live link and video in a fresh browser. Submit the final entry via the announced channel, verify receipt and leave time for fixes. The [FAQ](https://www.sarvam.ai/year-end-hackathon/faq) places closing at the start of Dec 30 IST. The leaderboard update is separate. |

**If time tightens**, protect guest reading, real delayed recall, source return, ten working language paths and the submission package. Cut extra trailers, note sync and expanded agent coverage first. A failing optional service should cost at most its own feature. Set per-reader limits and a shared spending ceiling, reserve credits for verification and the live demo, and keep paid calls out of CI.

### Evidence required before claiming coverage

- Test [all configured Indian languages](../packages/core/src/languages.ts) individually — Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi and Odia. For each, record a real card, legible passage, matching narration, pause/resume and return to original. Check Odia tag conversion. Record separately which languages support selection, notes, conversation and assessment. Never count a silent English fallback as success.
- Run `bun run verify` and `bun run e2e` with deterministic fixtures. Add browser cases for selection gestures, note recovery, audio interruption, stale sessions and report isolation. Repeat the core flow against the hosted build on mobile and desktop with real services, then simulate unavailable services and depleted credits.
- For each product, publish the reader action, code permalink, setup requirement, redacted result, demo timestamp and fallback. Distinguish live requests, publishing jobs and locally cached results. Verify the README against current navigation and language behavior.
- Record 90 seconds. Spend 0–15 seconds discovering the book, 15–40 reading, translating and leaving a thought, 40–70 returning to a genuinely due question and comparing the answer to the source, and 70–90 opening Stats and resuming. Label time cuts. Use a separate short evidence reel for imports, publishing jobs and language coverage. Keep the main video centered on the reader.
