# Riffle

Explore 720 ideas from 24 public-domain classics across eight genres. Switch the opening between English and Hindi, follow the English source and answer a delayed question directly in Discover by typing or dictating. Guest reading data stays in IndexedDB. Accounts synchronize through the local API and PostgreSQL.

## Run the integrated reader

Use Bun 1.5.0, Node 22.13+ and Docker with PostgreSQL 18 available. From the repository root run

```sh
bun install --frozen-lockfile
bunx lefthook install
bun run local
```

Open [Riffle on this computer](http://127.0.0.1:4176). The launcher creates a private local database and auth secret, applies migrations, publishes the reviewed catalog and builds the web app. No cloud credentials or provider calls are needed. Stop the site with Ctrl+C. Stop the database with `docker stop riffle-reader`. Running the launcher again reuses the volume.

Discover narrates the settled hook automatically. Mute it with the speaker button. Choose **Read or listen** on the book page to open the full English text. Jump to a chapter or listen with passage highlighting. Resume from Library or Profile. [See the reader walkthrough and UI audit](docs/ui-audit.md). Default local mode serves cached audio. To generate missing recordings, use the [limited Sarvam trial or Deepgram development setup](docs/narration.md). No bulk synthesis or worker is needed for playback.

For EPUB, PDF and TXT uploads, see [Private books](docs/private-books.md). Open [Reading room](docs/reading-room.md) from Library to search the catalog or compare passages.

[Watch the phone walkthrough](docs/visuals/release/riffle-phone-demo.webm) · [Local acceptance and recovery](docs/release.md) · [Recommendation measurements](docs/ranking.md) · [Recall privacy](docs/recall.md)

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

```sh
bun run verify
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

Swipe vertically or use the wheel to page. Swipe right away from the screen edge to open a story. The heart applies to a whole book, and the bookmark saves just that idea. The feed renders the current card and up to two neighbors. Four stories ship on the first fixture page. A local JSON request selects the remaining three as you browse. A failed request leaves the prepared cards usable.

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
