# Riffle

Explore 720 ideas from 24 public-domain classics across eight genres. Follow a card into the book, compare a passage in an Indian language and save a thought. Come back to see what stayed with you. Guest reading data and passage notes live on the device. Accounts sync reading progress through the API and PostgreSQL.

[Watch the 90-second reading journey](docs/visuals/release/reading-journey.mp4) · [English captions](docs/visuals/release/reading-journey.en.vtt) · [Live service setup](docs/reading-tools.md)

[Hear one passage in ten Indian languages](docs/visuals/release/languages.mp4) · [Multilingual captions](docs/visuals/release/languages.vtt) · [Integration evidence](docs/reading-tools.md#what-the-demos-show)

## Run the integrated reader

Use Bun 1.5.0, Node 22.13+ and Docker with PostgreSQL 18 available. From the repository root run

```sh
bun install --frozen-lockfile
bunx lefthook install
bun run local
```

Open [Riffle on this computer](http://127.0.0.1:4176). The launcher creates a private local database and auth secret, applies migrations, publishes the reviewed catalog and builds the web app. No cloud credentials or provider calls are needed. Stop the site with Ctrl+C. Stop the database with `docker stop riffle-reader`. Running the launcher again reuses the volume.

Discover narrates the settled hook automatically. Mute it with the speaker button. Choose **Read or listen** on the book page to open the full English text. Jump to a chapter or listen with passage highlighting. Resume from Library or Profile. [See the reader walkthrough and UI audit](docs/ui-audit.md). Default local mode serves cached audio. To generate missing recordings, use the [limited Sarvam trial or Deepgram development setup](docs/narration.md). No bulk synthesis or worker is needed for playback.

For EPUB, PDF and TXT uploads, see [Private books](docs/private-books.md). You can read immediately or choose private Sarvam cards in Discover.

[Watch the phone walkthrough](docs/visuals/release/riffle-phone-demo.webm) · [Local acceptance and recovery](docs/release.md) · [Recommendation measurements](docs/ranking.md) · [Recall privacy](docs/recall.md)

## Try the reading journey

1. Open [Pride and Prejudice](http://127.0.0.1:4176/#/book/pride-and-prejudice-v1-1) for the English or Hindi audio preview and transcript. In Discover, swipe **left** on a card to open its passage. The phone wordmark hides as you scroll down and returns when you scroll up.
2. Open [the first passage](http://127.0.0.1:4176/#/read/pride-and-prejudice-v1-1). Select text in one paragraph or tap **Passage tools**. Choose **Translate** on the opening paragraph, pick one of ten Indian languages and tap **Listen**. **Add note** saves a thought on this device. Reopen, edit or remove it in Library.
3. Read the highlighted passage with the tab in focus. Once it counts as read, wait 30 seconds. Open **Reading stats → This week** or move to the next Discover card. Type, use **Dictate**, or choose **Talk it through** for an English or Hindi question. Review your draft before submitting. Compare the answer to the source, revisit your note and continue reading.
4. Return to **Reading stats** for active days, reading time and one next step. Signed-in readers can opt into weekly Cowork suggestions on configured installations.

Tap the tabby at the bottom right of a full book to [ask Pico](docs/reading-tools.md#ask-pico) about the passage or a character. Select a phrase first to include it in the chat.

The [reading tools guide](docs/reading-tools.md) covers live services, budgets, publishing, privacy, tests and setup for Voice Agents and Cowork. The [release plan](docs/sarvam-release-plan.md) maps the features to the judging criteria.

## Offline fixture development

The remaining setup and interaction examples describe the small fixture catalog used for deterministic UI tests.

Install Bun 1.5.0 (pinned in .bun-version) and Node 22.13+ for Vite and Playwright. Run these commands at the repository root.

```sh
bun install --frozen-lockfile
bunx lefthook install
bun run dev
```

Open the local URL printed by Vite. Use Up and Down to move between stories, Right to read and Escape to return. The bookmark adds an idea to Library. Preferences changes the reading size and preferred text language.

## Verification

The repository type check also covers the video studio, which has its own npm lockfile. Install its dependencies once for verification. Running the reader only requires the setup above.

```sh
npm ci --prefix apps/video/studio --ignore-scripts --no-audit --no-fund
bun run verify
bun apps/worker/src/publish/comparisons.ts --check
cd apps/web
bunx playwright install chromium
cd ../..
bun run e2e
```

The first command runs Biome formatting checks, Bun lint, Bun type checks, Bun Test and the Vite production build through the workspace scripts. Lefthook checks staged source files before each commit. Playwright runs locally on port 4173 with desktop and touch viewports. Screenshots land in apps/web/test-results. Build output goes to apps/web/dist.

## Structure and fixtures

- [Web](apps/web/src) contains the app shell, hash navigation, feed and reader. Hash links work on a static host at the domain root.
- [Catalog](packages/core/src/fixtures/catalog.ts) provides a fresh guest, a returning reader and a final-page scenario. Browser sessions start as guests. The test scenarios use the same operations without special URLs.
- [Requirements](context/PRD.md), [architecture](context/ARCHITECTURE.md) and [delivery plan](context/IMPLEMENTATION_PLAN.md) describe the intended release and remaining work.

The crow story is a new English retelling of the traditional Aesop fable with a Hindi translation. The tide story is original fiction available as an excerpt. Both SVG illustrations were made for this sample. The English hook is an offline synthetic fixture rendered with meSpeak 2.0.2, US English at speed 145. No provider is called during playback. Fontsource packages supply DM Sans, Newsreader and Noto Serif Devanagari under the SIL Open Font License. Lucide supplies the interface icons.

## Discovery

Swipe vertically or use the wheel to page. Swipe left away from the screen edge to open a story. The heart applies to a whole book, and the bookmark saves just that idea. The feed renders the current card and up to two neighbors. Four stories ship on the first fixture page. A local JSON request selects the remaining three as you browse. A failed request leaves the prepared cards usable.

The three Greene hooks and payoffs use the [PRD’s editorial examples](context/PRD.md). They are labeled retellings without access to the underlying edition. The train story and _The Lightkeeper’s Ledger_ are original samples. The quote is drawn directly from the [first chapter](packages/core/src/fixtures/ledger.ts). The additional illustrations are original SVGs.

Set `RIFFLE_RECORD=1` when running `bun run e2e` to capture silent browser videos. The [discovery recordings](docs/visuals/discovery) show rapid paging, control states and offline opening. Playwright checks the old audio element’s paused state when switching cards.

## Source reading and Book Mode

From the lighthouse quote, open the ledger and choose **Read the passage** for the continuous three-chapter edition. Source links such as `#/source/mirror/3` address one-based paragraphs. The sticky toolbar shows the active chapter and paragraph. **Options** can flag a mismatch locally, switch to Book Mode or return to discovery.

Open book details to read cards from the beginning or resume. Guest positions in continuous reading and Book Mode are stored separately in IndexedDB. The mixed feed keeps its own browser history anchor. A partial edition ends at its available excerpt. Editorial retellings do not provide source text.

## Guest library

Choose interests from discovery or edit them under Preferences. Optional samples refine the next feed without liking a book. The Library separates active and finished source reading from discovery. Reading DNA covers the last 30 days of active source reading. The fixture catalog has no page numbers.

Visible paragraphs accrue dwell time while the page has focus, up to one minute without input. The sample threshold is 30 ms per normalized source code point with a 1.4 second minimum. Shared progress calculations merge overlapping source ranges and keep idea counts separate. These thresholds need validation with real reading sessions.

Profile offers a clearly labeled local test account. The preview can keep local records separate or merge guest data after consent. It does not authenticate or synchronize across devices. Clearing history removes progress and resume points while retaining explicit likes and saves.

## Languages and memory

**Switch text language** changes the active card. The expanded reader and source options share this preference. Choose narration separately in Preferences or next to the expanded player. The MP3 samples were synthesized offline with eSpeak NG via espeakng-loader 0.2.4. They demonstrate playback and alignment. Voice quality and translation review remain release work.

Finish reading all paragraphs in a reveal, then return to Discover. After 30 seconds, scroll to the next card to answer the recall question. The preview matches bilingual keywords locally and offers self-review when uncertain. A question appears once per explored idea. The profile groups assessed outcomes by delay and counts skips and unassessed answers separately. The typed draft is discarded when leaving the page. Clear history to remove saved outcomes.

See the [browser acceptance report](docs/web-acceptance.md) for reproduction steps, captures and limitations.

## Accounts and synchronized reading

The default build keeps the local preview. For authenticated sessions, follow the [API and database guide](docs/account-sync.md). The API and background services use server-only environment variables. Only the public feature switch belongs in Vite configuration.

See [prepared editions](docs/catalog.md) for local publication, rights, source verification and rollback.

See [operator commands](docs/operator.md) for private ingestion, review, publication, narration and recovery.
