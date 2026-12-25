# Reader journey audit

[Local rehearsal](http://127.0.0.1:4280) · [Acceptance matrix R1–R14](release.md) · [Reading room](reading-room.md) · [Private books](private-books.md)

## What changed

The previous continuous reader traversed the passages selected for the 30 ideas in a book. That left readers without a way to read the paragraphs in between. Each authorized complete edition now opens in a full English reader. The book page labels the short and long paths separately. Selected passages still have stable links.

1. Open **Library → Reading room → Browse all books**, search for a title and open it. A book cover in Discover gets to the same book page.
2. Choose **Read or listen** for the original. From a selected idea or passage, **Open full book here** keeps its source anchor. Use the chapter menu, text size control or section buttons. Each section fetches up to 24 paragraphs. Moving between sections does not request speech.
3. Choose **Listen from here** or **From beginning**. The player highlights the current spoken span in the text, follows it across sections and clears the mark on stop. It can prepare one following audio segment. Timing is at speech segment level. The opening cards have separate English and Hindi narration. [Provider setup and limits](narration.md)
4. Return through **Library → Current** or **Profile → Continue reading**. A resume point can exist before the dwell threshold awards reading credit. The same original text reached through different ideas counts once. Account sync validates coverage against the edition. Playback bookmarks and the last visible reading position are separate.

## Screen review

| Destination                                    | What was checked                                                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Discover and Book Mode                         | Opening hook, title, language, audio controls, save, like, next and previous, return to the original feed position                          |
| Interests and Preferences                      | Optional onboarding, interest edits, sample, larger text, independent text and narration languages                                          |
| Expanded idea, selected source and book detail | Source attribution, answer, selected passages, complete edition, return navigation                                                          |
| Full reader                                    | Chapter menu, section boundaries, text size, audio follow, resume and retry. The mobile bottom bar hides while reading.                     |
| Library and Reading room                       | Filters, continue reading, all titles, search, editorial prompts and links to both sources                                                  |
| Private books                                  | Guest sign-in, private shelf, upload, scan review, recovery, playback consent and deletion                                                  |
| Profile                                        | Account and preferences shortcuts above statistics, recall and Reading DNA. The account shortcut moves keyboard focus as well as scrolling. |
| Unavailable route                              | Recovery to Discover                                                                                                                        |

The persistent destinations remain Discover, Library and Profile. Account actions stay in Profile, with sign-in also available at import. Recall appears in the feed and its history appears in Profile.

## Visual evidence

Chromium with reduced motion and muted hooks, using the same prepared catalog. The earlier sheets show the ten original routes sampled. The final sheets include Reading room, Private books and the new full reader. Signed-in import states are documented [separately](private-books.md).

| Viewport   | Before                                   | After                                   |
| ---------- | ---------------------------------------- | --------------------------------------- |
| 320 × 650  | [Narrow](visuals/audit/before-320.jpg)   | [Narrow](visuals/audit/after-320.jpg)   |
| 390 × 844  | [Phone](visuals/audit/before-390.jpg)    | [Phone](visuals/audit/after-390.jpg)    |
| 1440 × 900 | [Desktop](visuals/audit/before-1440.jpg) | [Desktop](visuals/audit/after-1440.jpg) |

[Book detail](visuals/audit/book.png) · [Full reader](visuals/audit/volume.png) · [Profile](visuals/audit/profile.png)

## Verification and limits

The [reader test](../apps/web/catalog/volume.spec.ts) opens Pride and Prejudice, checks the 61 chapters, jumps to chapter seven, advances and resumes without requesting synthesis. The [audio suite](../apps/web/catalog/book-audio.spec.ts) supplies a recording to test highlighting, pause, stop, retry and bounded lookahead. The [account test](../apps/web/catalog/account.spec.ts) compares a second browser's resume link with the saved paragraph.

The audit uses browser emulation. Physical mobile browsers, screen readers, field performance and a public host still need validation. Public reading requires network access to load a new section. The local rehearsal serves cached audio only. The separate opt-in Sarvam preview can generate missing segments. No native app is included.

The final [Chromium lab rerun](visuals/audit/benchmark.json) used the [same network profile](release.md#local-performance) with five starts per viewport. The first usable card took 1,038–1,111 ms at desktop width and 1,024–1,067 ms at phone width. Each navigation run reached 151 unique ideas with zero recorded waits or errors. No speech generation was enabled during measurement.
