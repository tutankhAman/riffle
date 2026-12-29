# Reader reliability verification

The initial checks below ran on the improvement branch based on `3076f8d`, before integration with `54285fc`. Checks used Bun 1.5, Chromium, disposable PostgreSQL 18 databases and the local Docker parser. The integrated release used one loopback origin. The public check used a fresh guest session at [riffle.aamn.dev](https://riffle.aamn.dev/).

| Revision            | Case                                                                  | Observed result                                                                                                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6296d91 and 1396849 | Upgrade fresh, production-shaped, through 0017 and through 0018 twice | All four passed. The old production shape rejected a null weekly date. The new schema retains opt-outs, OCR drafts and existing card choices. A restore recovered the draft and the original schema.                              |
| bb434b5             | Worker and redirect routing                                           | The simulated queue rescheduled a pending job once, accepted completion and rejected a redirect. Vercel's route compiler accepted the host rule. API paths bypass it.                                                             |
| 1cba651             | Broken feed, pagination, Book Mode and immediate reader exit          | A sample opens when the feed fails and the directory remains available. Retrying preserves the card. Pressing End and immediately leaving previously lost the bookmark. Both viewport tests now restore it.                       |
| aae8348 and 9c72d39 | Suggestions, voice permission failure and recall                      | The recommendation shows its reason. Denied microphone access returns to an editable draft. Later keeps the question due and Dismiss removes it.                                                                                  |
| dd0969b             | Library and Profile                                                   | At 320 pixels the shelf had 76 pixels of travel. The drag reached the end. The Profile link remained accessible with an avatar.                                                                                                   |
| 783b360             | Published directory                                                   | 48 books, 961 unique ideas. Search opened the shortest edition and a 30-card edition. Neither advanced past its final card.                                                                                                       |
| af5393c             | Private imports                                                       | Desktop and phone passed text, EPUB, PDF, OCR review, retry and deletion. Simulated cloud chunks tested interrupted uploads and cancellation before submission. The long PDF title and consent action fit above phone navigation. |
| 61ba78b             | Integrated authentication                                             | GET session returned 404 before the fix and 200 afterwards. The desktop and phone release walkthrough and signed-in upload checks passed.                                                                                         |

The pre-merge repository check passed all 32 tasks with 234 unit tests. The isolated database run passed 58 tests. The fixture run passed 121 with five viewport-specific skips. All 17 account tests passed, including lost acknowledgements, revoked sessions, invitations and blocking. Both viewport checks confirmed that disabling weekly suggestions in For You also disabled them in Stats with an isolated connector.

## Reproduction and remaining release checks

Run `bun run verify`, `bun test deploy/private`, `bash scripts/test-database.sh` and `bash scripts/build-vercel.sh`. The fixture suite runs with `cd apps/web && bun run e2e`. Live and catalog Playwright configurations require an isolated seeded test database. Run Docker imports with one worker. The local parser accepts one job at a time.

The production-shaped fixture used synthetic reader data. The pre-merge local catalog contained 24 editions. Keep the published catalog intact. Follow the [deployment checks](../deploy/README.md#reader-upgrade-checks) before promotion. Provider simulations do not verify real billing, queued delivery or production sign-in.

## Integration with main

The current release keeps the automatic import and PDF extraction flow from main. Readers choose Just read or opt in to private cards before submission. Voice samples use published media. The migration rehearsal on a Neon branch preserved 48 books and 961 ideas and verified the Friends tables, catalog revision and nullable weekly schedule. The local database suite also tested four upgrade histories and backup restoration.

The private Worker received a controlled text import through the canonical host. One book reached ready status. The test book and temporary reader were removed. The simulated queue test covers redelivery after a pending callback.
