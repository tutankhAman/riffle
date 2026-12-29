# For you implementation plan

The reader should be able to open For you, see a useful next step and start it in one click. Use the approved prototype as the visual reference. The sample books, dates, estimates and questions are examples only.

## 1. Add the page and navigation

- Register `/for-you` in [navigation](../apps/web/src/navigation.ts) and [App](../apps/web/src/App.tsx). Support direct entry, title, back navigation and focus restoration.
- Put **For you** after Discover in the [shared sidebar](../apps/web/src/Sidebar.tsx), including its compact and mobile versions. Use the approved open-book sunrise SVG. Keep existing mobile navigation behavior.
- Build the page in `apps/web/src/for-you/`. Reuse the Stats paper surface, typography, tinted panels, ink illustrations and green controls. Keep the mint pick above the plan, with lavender recall and amber connections beside it on desktop and below it on phones.
- Reserve the header’s right side for Sarvam’s official Indus Cowork mark and name. Use the prototype asset bundled locally. Keep the attribution separate from Riffle navigation.
- Leave Library, Discover content, the reader layout and Reading Stats layout unchanged.

## 2. Build the reading plan locally

[weekly.ts](../packages/core/src/weekly.ts) currently returns at most five options from one priority group. Extract the underlying review, resume and related candidates into a shared helper. Preserve the current weekly ranking, limits and server contract. Test parity before using the groups independently.

- Build a pure planner from reader data, accessible stories, local date, clock and an optional valid weekly selection. Use Monday through Sunday via `weekOf` and local calendar dates. Keep rolling Stats totals separate.
- Start with one main reading activity and at most one due review per day. Favor the most recent unfinished book for the reading slot. Use a reviewed connection or an accessible starting passage when there is no bookmark. Never invent a chapter, estimate, review or pairing to fill a slot.
- Derive past activity from recorded reading dates. Label it “days read” unless exact task completion can be verified. Mark today independently of the selected day. Changing the selected day updates only the agenda.
- Treat future days as tentative. Avoid repeated passage IDs, leave open days when candidates run out and replan remaining days after progress, completion or local midnight. Keep the same order for unchanged inputs. No missed-day backlog.
- Start with existing guest storage and signed-in sync. Recompute on account changes. No new database table for the first release.

## 3. Connect each action

| Surface          | Behavior                                                                                                                                             | Fallback                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Today’s pick     | Use the existing resume target, cover and available passage metadata. Show a supported time estimate.                                                | Offer a first read with no history. Hide unsupported details.                          |
| Listen           | Pass a one-time playback intent to the existing reader after a user click. Start at the saved position and respect consent.                          | Hide for unavailable audio. Keep a manual play control if the browser blocks playback. |
| Weekly plan      | Let readers select any day and open a valid activity. Refresh on return.                                                                             | Show an open day when no activity fits.                                                |
| Worth revisiting | Share the review dialog and eligibility checks from [ThisWeek](../apps/web/src/profile/ThisWeek.tsx). Count due reviews only.                        | Explain when reviews appear for new readers. Never equate a save with a due review.    |
| Between books    | Use [reviewed pairs](catalog.md#catalog-files) (`related.json`) and their supplied rationale. Identify both works and link to the relevant passages. | Omit when no accessible match exists.                                                  |

## 4. Connect Indus Cowork

The [existing connector](reading-tools.md#connect-sarvam-cowork) supports **one lead option and up to six future selections per reader per week**. Riffle builds the rest of the plan.

- Share the existing preferences and weekly selection logic with Stats. Make the same control reachable from For you. Do not require sign-in to view the local plan.
- Use a verified current-week choice in its matching slot. A selected review belongs in recall. A selected resume or related passage can lead the reading plan. Avoid duplicate assignments. Keep a completed choice from resurfacing.
- Use the official header label as a settings control. Identify local plans explicitly. Let it explain what Cowork picked and provide access to settings. For enabled readers awaiting a result, indicate pending status in settings. Keep the page usable without a response. Remove attribution on opt-out, expiry or invalidation.
- Keep titles, notes, answers, audio, imports and identity out of connector requests. Reuse the existing restricted credential and single-use jobs. No additional external API calls on page load.
- Separately verify the private workspace with an opted-in test account. Confirm claim, selection, attribution and opt-out. Verify scheduled execution before describing it as automatic.

## 5. Release checks

- Unit tests cover priority parity, empty history, duplicate targets, completed books, stale selections, missed days, Sunday rollover, daylight saving and year boundaries.
- Browser tests cover direct entry, guest and signed-in use, day selection, resumed position, audio fallback, recall completion, connections, account switching and keyboard focus. Compare desktop and phone screenshots with the prototype. Check long titles, zoom and narrow screens.
- Confirm Library has no new content, Stats still works and the reader never autoplays from ordinary navigation. Test connector disabled, waiting, accepted, rejected and revoked states.
- Run `bun run verify`, targeted catalog browser tests and the signed-in integration suite. Record live Cowork verification separately from simulated responses.

## Operator follow-up

The optional multi-day mode uses the same preference and weekly job. Follow the [connector instructions](reading-tools.md#optional-multi-day-suggestions) to configure the private agent and verify a live run.
