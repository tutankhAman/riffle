![Riffle — Doomscrolling, but rather productive](https://riffle-art.tutankhaman.workers.dev/art/69b87b83e59528b1cd72a11b3c2c5f9151b0159dba7ef9a145a9a918ad235213.png)

Built for the **Read More Books** track at the **Sarvam Year-End Hackathon**.

**[Open Riffle](https://riffle.aamn.dev)** · **[Watch the demo on YouTube](https://youtu.be/gRO1yzmWjs8)** · [Try the walkthrough](#suggested-walkthrough) · [How Riffle uses Sarvam](#how-riffle-uses-sarvam)

Riffle is a web reader for discovering books through short, swipeable cards. Each card introduces an idea, links to the exact passage it came from and lets you continue reading the full book.

The [published directory](https://riffle.aamn.dev/v1/directory) lists the current books and ideas across eight genres. Each book has its own set of cards with English and Hindi introductions.

Try [Chapter 1 of _Pride and Prejudice_](https://riffle.aamn.dev/volume/pride-and-prejudice-v1-1/0). Select the first paragraph, choose **Translate**, then listen in Hindi. [Open the matching idea](https://riffle.aamn.dev/idea/pride-and-prejudice-v1-1) to return to its source.

For the hackathon review, follow [one card through the reader](docs/implementation.md), see [how recommendations work](docs/catalog.md) or inspect the [Sarvam integrations](docs/sarvam.md).

## Suggested walkthrough

Try the opening of Jane Austen’s _Pride and Prejudice_ as a guest. Keep the same browser tab open so Riffle can bring back your note.

1. **Read the opening.** [Open Chapter 1](https://riffle.aamn.dev/volume/pride-and-prejudice-v1-1/0) and read the first two paragraphs. Who thinks the new neighbor needs a wife?
2. **Hear it in another language.** Select the entire first paragraph, starting with “It is a truth universally acknowledged,” and choose **Translate**. Pick Hindi or another language, then press **Listen**.
3. **Save your interpretation.** Close the translation, select a phrase in the first paragraph and choose **Add note**. Write whose point of view you think Austen is describing, then choose **Save note**.
4. **Find the original again.** Open **Library → Your collection → Notes**, choose _Pride and Prejudice_ and select **Open passage**. Riffle takes you back to the words you marked.
5. **Try recalling the idea.** [Open the matching idea](https://riffle.aamn.dev/idea/pride-and-prejudice-v1-1), read the source passage and tap **Back**. The question becomes available 30 seconds after Riffle marks the passage as read. Swipe up in Discover, answer in your own words and choose **Submit** to compare your answer with the passage and your note.

## Features

- **Discover.** Browse a personalized feed or switch to Book Mode to see one book’s ideas in source order. A like applies to the book. A bookmark saves the individual idea.
- **Reader.** Jump between chapters, resume from your last position or listen with synchronized passage highlighting. Keep reading from the paragraph behind a card.
- **Translations and notes.** Compare English text with a translation in one of ten Indian languages. Notes on translated text link back to the original paragraph. Library groups notes by book.
- **Pico.** Ask a question by text or voice about a selected phrase, character or passage. Text replies include source links that open the relevant paragraphs.
- **Recall.** Answer a question from memory, then compare your answer with the source and your notes. Reading stats show active days, time spent reading and reviews due.
- **[Friends](#friends).** Add readers, compare streaks, cheer each other on and set a weekly goal together. Open **Friends** in the desktop sidebar or **Profile → Friends** on a phone. A red dot marks pending requests.
- **Private books.** Import EPUB, PDF or UTF-8 TXT files up to 16 MiB each. Save directly to Library with automatic text extraction and optional private cards for Discover.

## How Riffle uses Sarvam

Riffle prepares cards, recordings and related passages before you open a book. Other tools respond while you read, ask questions or review an idea.

| Sarvam product                                          | What it powers in Riffle                                                                                                                                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Sarvam 105B](packages/ai/src/analysis.ts)              | Creates bilingual Discover cards from book excerpts, [translates book text](packages/ai/src/translation.ts) and [answers Pico questions](apps/api/src/pico.ts) with links to relevant passages. |
| [Content Studio](apps/worker/src/publish/preview.ts)    | Dubs the English introduction to _Pride and Prejudice_ into Hindi for the book preview.                                                                                                         |
| [Sarvam Translate](apps/api/src/compare.ts)             | Translates selected text so readers can compare it with the original in ten Indian languages.                                                                                                   |
| [Bulbul](packages/ai/src/speech.ts)                     | Narrates book passages, [translated selections](apps/worker/src/publish/comparisons.ts) and [recall questions](apps/worker/src/publish/questions.ts).                                           |
| [Dictate](apps/api/src/transcribe.ts)                   | Turns a signed-in reader’s spoken note into editable text attached to a passage.                                                                                                                |
| [Voice Agents](apps/api/src/pico.ts)                    | Powers spoken conversations with Pico. A [separately configured agent](apps/api/src/conversation.ts) lets readers talk through a recall question.                                               |
| [Saaras](apps/web/src/recall/useDictation.ts)           | Transcribes signed-in readers’ spoken recall answers so they can edit them before submitting.                                                                                                   |
| [Prism](packages/ai/src/prism.ts)                       | Checks an answer against the source passage and a reviewed answer. Readers can assess uncertain results themselves.                                                                             |
| [Token Factory](apps/worker/src/publish/connections.ts) | Uses embeddings to find related ideas across the catalog. Riffle publishes 28 curated connections.                                                                                              |
| [Cowork](apps/api/src/weekly.ts)                        | Enabled by default for signed-in readers with a connected workspace, Cowork chooses a next step for **This week** in Reading Stats. Guests get a local suggestion.                              |
| [Document AI](apps/api/src/cloudBooks.ts)               | Automatically reads scanned PDF pages within the shared OCR budget. Digital text stays local during extraction.                                                                                 |

The walkthrough uses prepared translations and audio. Guests can type notes and answers without a microphone. See [Sarvam integrations](docs/sarvam.md) for live service requirements and fallbacks.

## Local setup

Install Bun 1.5.0 and Node.js 22.13+. Start Docker, then run from the repository root.

```sh
bun install --frozen-lockfile
bun run local
```

Open [127.0.0.1:4176](http://127.0.0.1:4176). The first install downloads the [verified catalog](docs/catalog.md#catalog-files) from R2. Later runs reuse the local cache. The launcher starts PostgreSQL 18, runs migrations, loads the catalog and builds the reader. The catalog and bundled recordings work without API keys.

Press Ctrl+C to stop the app. Run `docker stop riffle-reader` to stop PostgreSQL. The next launch reuses the Docker volume and the credentials in `.riffle/reader.env`.

| Optional setup                                            | Instructions                                                                                                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Private imports](docs/implementation.md#private-imports) | Start with `bun run local --imports` to build the Docker parser.                                                                     |
| [Live services](docs/sarvam.md)                           | Configure server-side credentials for new translations, [narration](docs/sarvam.md#while-reading), Pico and private card generation. |
| UI development                                            | Run `bun run dev` for a small sample catalog without Docker or account sync.                                                         |

## Architecture

[riffle.aamn.dev](https://riffle.aamn.dev/) serves the React app and its API on one origin through Vercel. Local builds can serve both from Bun. Catalog preparation happens separately, so browsing published cards needs no model call.

```mermaid
flowchart LR
    Web["React reader"] <--> Local["IndexedDB and local preferences"]
    Web <-->|Same origin| API["Vercel · Bun and Elysia"]
    Web -->|Published media| Media["Public Cloudflare Worker"]
    Media --> Public[("R2 · published assets")]
    API --> Auth["Better Auth"]
    Auth --> DB[("Neon · PostgreSQL 18")]
    API <-->|Drizzle| DB
    Catalog["Catalog worker"] -->|Publish editions and cards| DB
    API -->|Authenticated requests| Private["Private Cloudflare Worker"]
    Private <--> Store[("R2 · private files and recordings")]
    Private -->|Import job IDs| Queue["Cloudflare Queue"]
    Queue -->|Worker callback on riffle.aamn.dev| API
    API -->|Translation, narration, Pico, recall and OCR| Sarvam["Sarvam"]
```

| Component                   | Responsibility                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------- |
| [Web app](apps/web/src)     | Renders the feed and reader, controls audio and stores guest activity and notes.                |
| [API](apps/api/src)         | Checks sessions and publication rights, serves book text and processes reading events.          |
| [Worker](apps/worker/src)   | Validates and publishes editions, prepares narration and runs catalog maintenance commands.     |
| [Core](packages/core/src)   | Shares ranking, reading progress, recall scheduling and sync rules between the browser and API. |
| [Database](packages/db/src) | Defines the PostgreSQL schema, migrations and catalog publication logic.                        |

## Data flow

The browser can load the directory while checking the session. It prefetches the next page based on swipe speed and network conditions. Opening a passage loads only the requested section of the book.

```mermaid
sequenceDiagram
    participant Web as Browser
    participant API as Riffle API
    participant DB as Neon
    par Public metadata
        Web->>API: GET /v1/directory
        API-->>Web: Editions, idea references and catalog revision
    and Identity
        Web->>API: Check session
        API-->>Web: Guest or signed-in reader
    end
    Web->>API: POST /v1/feed with preferences or cursor
    API->>DB: Read session and catalog revision
    opt Candidate cache missing or revision changed
        API->>DB: Load eligible candidates
    end
    API->>API: Rank or replay a saved page
    API->>DB: Check publication rights and load selected cards
    API-->>Web: Up to 15 cards and next cursor
    Web->>API: GET /v1/editions/:id/volume
    API-->>Web: Text and chapter metadata
    alt Signed in
        Web->>API: Sync pending reading events
        API->>DB: Apply events and update progress
    else Guest
        Web->>Web: Keep progress on this device
    end
```

### Catalog and feed ranking

Each [edition](docs/catalog.md) contains ordered text blocks, chapter information and card references. Each quote must match exactly once in its block. The block reference and character offsets locate the passage even when font size or screen width changes.

### How recommendations work

[Discover](apps/api/src/feed.ts) builds a page at a time. The [ranker](packages/core/src/ranking.ts) uses reading activity, likes, saves, skips and chosen genres. Displaying a recommendation alone does not count as reading.

```mermaid
flowchart TD
    Request["Request a page"] --> Replay{"Already selected?"}
    Replay -->|Yes| Check["Recheck publication rights"]
    Replay -->|No| Filter["Exclude ideas already delivered in this session"]
    Filter --> Mode{"Book Mode?"}
    Mode -->|Yes| Order["Take the next ideas in edition order"]
    Mode -->|No| Signals["Combine reader signals with eligible public ideas"]
    Signals --> Tier["Use fresh ideas first, then less preferred ideas, then revisits"]
    Tier --> Pools["Group by due review, active book, preferred genre, related or unfamiliar"]
    Pools --> Rotate["Balance available groups and rotate books when possible"]
    Rotate --> Page["Save up to 15 selections, balances and the next cursor"]
    Order --> Page
    Page --> Check
    Check --> Show["Return available cards"]
    Show -->|Reading, saves and skips| Signals
```

With no active books, the target mix is 80% preferred, 10% related and 10% unfamiliar. Once a reader has active books, the targets shift to 50% active, 25% preferred, 10% related, 10% unfamiliar and 5% due reviews. Empty groups redistribute their share. Balances carry across pages, so a single page can differ from those targets.

[For You](apps/web/src/for-you/plan.ts) builds a weekly plan separately. It checks suggested slots against eligible reviews, bookmarks and related passages, then fills open slots with available reading. A short caption explains why a book was suggested.

### Progress and recall

Signed-in clients send batches of reading events to `POST /v1/me/events`. The API records event IDs to prevent duplicate updates on retry. A revision identifies the current library state. Clearing history advances a separate counter so pending events from another device cannot restore erased progress.

The first [recall question](docs/implementation.md#recall) becomes eligible 30 seconds after a passage counts as read. An incorrect answer schedules another review in ten minutes, a partial or uncertain answer in one day and a correct answer in one week. Skipping retires the question.

### Friends

To try the live flow, run `bun run local` and sign in with two accounts in separate browser profiles. Edit your name, photo and @username from **Profile**.

1. In **Friends → People**, search for the other reader’s exact @username or browse suggested readers. Send a request and accept it in the second account. You can also share a single-use invitation link or QR code.
2. Open your friend’s profile to compare reading days and streaks. Set a weekly goal together. A shared day counts when both of you read. The **Leaderboard** scores each reader separately, one point per reading day from Monday through Sunday. Ties share a rank.
3. Use **People → Sharing & privacy** to opt into suggestions, control book and time sharing, leave the leaderboard or block someone. Titles, finished books, genres and minutes start private. Suggestions prioritize mutual friends and exclude existing friends, pending requests and blocked readers.

#### How Friends works

- **Data and deployment.** Run `bun run db:migrate` against the existing PostgreSQL database before deploying the API and `bun run build:site` bundle. The [Friends tables](packages/db/migrations/0015_friends.sql) store profiles, requests, friendships, blocks and manual reading logs. The [discovery migration](packages/db/migrations/0017_friend_discovery.sql) adds opt-in discovery and its index.
- **API and privacy.** [Friends routes](apps/api/src/friends.ts) use the signed-in session and matching `x-riffle-owner` header, with an origin check on writes. `GET /v1/me/friends` returns a journal filtered for the viewer. `POST` applies an action and returns the updated journal. Under the same path, `/summary` powers Profile, `/search` looks up a username, `/suggestions` returns eight readers at a time and `/invite/:code` previews an invitation.
- **Updates.** The [journal](apps/api/src/friendsJournal.ts) combines synced catalog activity with manual **Log reading** entries. Manual entries leave Library progress unchanged. [The client](apps/web/src/friends/live.ts) refreshes on open, focus, reconnect and every 30 seconds while visible. Failed social actions require a retry.
- **Demo and tests.** `bun run dev` uses local sample readers. Set `VITE_RIFFLE_FRIENDS=demo` for an explicit demo build or `VITE_RIFFLE_FRIENDS=off` to hide the UI. Run `bun run e2e friends.spec.ts` for the sample flow.

## Storage and privacy

| Data                                          | Where it lives                                                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest activity                                | Detailed progress and recall history stay in the browser. The API keeps temporary feed sessions for pagination.                                                                                         |
| Signed-in activity                            | PostgreSQL stores [synced progress](docs/implementation.md#progress-and-privacy), preferences and saved ideas.                                                                                          |
| Passage notes                                 | Notes stay in the browser, including after sign-in.                                                                                                                                                     |
| Private imports                               | The local setup stores files and extracted text in PostgreSQL. [Production](deploy/README.md) stores originals and recordings in private Cloudflare R2 storage. Imports never enter the public catalog. |
| [Pico conversations](docs/sarvam.md#ask-pico) | Riffle keeps chat history in memory until the chat closes. Sarvam receives questions and relevant book excerpts. Voice calls also send microphone audio.                                                |

## Development checks

| Command                                      | Checks                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `bun run catalog:report`                     | Validates the catalog and reports edition, paragraph and idea counts without a database. |
| `bun test packages/core/src/ranking.test.ts` | Tests feed selection, topic preferences and repeat avoidance.                            |
| `bun test packages/core/src/sync.test.ts`    | Tests how reading events update library state.                                           |
