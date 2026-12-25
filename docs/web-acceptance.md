# Web preview acceptance

Run the [local setup](../README.md) and open the Vite URL. For the production build, run the following from the workspace root.

```sh
(cd apps/web && bunx playwright install chromium webkit firefox)
bun run verify
bun run e2e
RIFFLE_RECORD=1 bun run e2e -c acceptance.config.ts
```

The last command serves the compiled app on loopback port 4174. In a restricted macOS session where Firefox could not find its profile, the run used a temporary directory with a Library/Application Support/Firefox/Profiles subdirectory, CFFIXED_USER_HOME pointing at the temporary root and MOZ_LEGACY_PROFILES=1. It used Playwright's bundled Firefox. No profile from a reader was used.

## Matrix

Each cell covers a route sweep, an end-to-end journey and keyboard navigation in a reduced-motion browser context.

| Engine   | 320 × 568 | 390 × 844 | 768 × 1024 | 1440 × 960 | 844 × 390 |
| -------- | --------- | --------- | ---------- | ---------- | --------- |
| Chromium | Pass      | Pass      | Pass       | Pass       | Pass      |
| WebKit   | Pass      | Pass      | Pass       | Pass       | Pass      |
| Firefox  | Pass      | Pass      | Pass       | Pass       | Pass      |

- The route sweep checks focus, headings, runtime errors and document width with large text. It includes an empty library, long titles, Book Mode, preferences, onboarding, an anchored source, profile, empty recall and an invalid link. Tall cards scroll within the discovery area.
- The walkthrough skips calibration, saves an excerpt, listens, reads, resumes from Library, answers a delayed prompt, opens the cited paragraph, returns to the mixed card and reloads the profile. The browser clock advances through dwell and delay. A microphone request fails the test.
- Keyboard checks exercise Right, Tab, Escape, restored focus, reading order in the accessibility tree and exclusion of adjacent cards. These checks do not establish physical-device or VoiceOver, TalkBack or NVDA compatibility.
- The additional Chromium suite covers touch, default motion, Hindi, a blocked recording and retry, failed artwork, offline opening, delayed pagination, denied source access, browser history, guest erasure and local test accounts. The static bilingual catalog cannot exercise live translation failures or remote withdrawal.

## Corrections and evidence

Changing languages now keeps the source paragraph and selected narration independent. Changing cards pauses detached media. The seek control updates immediately on input. The source menu stays mounted when the active paragraph moves and scrolls internally in landscape. The reader owns scroll restoration so browser Back and the initial resize notification cannot overwrite the reader's anchor. Book details show current coverage and the shared book like.

[Before and after references](visuals/language) include phone and desktop screens. [Watch the local fixture walkthrough](visuals/language/walkthrough.webm). The video is silent and slowed for inspection. The browser tests check playback state separately.

This is a local fixture preview. Feedback uses keyword examples and can misread meaning. No live evaluation, account synchronization, deployed service or performance guarantee is claimed.
