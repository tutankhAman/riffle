![Riffle — Doomscrolling, but rather productive](docs/visuals/readme-banner.png)

**[Open Riffle](https://riffle.aamn.dev)** · **[Watch the demo on YouTube](https://youtu.be/Y431HiROpr4)** · [Try the walkthrough](#suggested-walkthrough) · [How Riffle uses Sarvam](#how-riffle-uses-sarvam)

Riffle is a web reader for discovering books through short, swipeable cards. Each card introduces an idea, links to the exact passage it came from and lets you continue reading the full book.

The catalog covers **24 public-domain classics across eight genres**. Each book has 30 cards, for a total of **720 ideas** with English and Hindi introductions.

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
| [Cowork](apps/api/src/weekly.ts)                        | With a connected workspace and reader opt-in, chooses a next step for **This week** in Reading Stats. Guests get a local suggestion.                                                            |
| [Document AI](apps/api/src/cloudBooks.ts)               | Automatically reads scanned PDF pages within the shared OCR budget. Digital text stays local during extraction.                                                                                 |

The walkthrough uses prepared translations and audio. Guests can type notes and answers without a microphone. See [reading tools and service checks](docs/reading-tools.md#service-checks) for live service requirements, tested examples and fallbacks.

## Local setup

Install Bun 1.5.0 and Node.js 22.13+. Start Docker, then run from the repository root.

```sh
bun install --frozen-lockfile
bun run local
```

Open [127.0.0.1:4176](http://127.0.0.1:4176). The launcher starts PostgreSQL 18, runs migrations, loads the catalog and builds the reader. The catalog and bundled recordings work without API keys.

Press Ctrl+C to stop the app. Run `docker stop riffle-reader` to stop PostgreSQL. The next launch reuses the Docker volume and the credentials in `.riffle/reader.env`.

| Optional setup                           | Instructions                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [Private imports](docs/private-books.md) | Start with `bun run local --imports` to build the Docker parser.                                                          |
| [Live services](docs/reading-tools.md)   | Configure server-side credentials for new translations, [narration](docs/narration.md), Pico and private card generation. |
| UI development                           | Run `bun run dev` for a small sample catalog without Docker or account sync.                                              |

## Architecture

The local Bun process serves the built React app and the API on the same origin. Catalog preparation runs separately. Browsing published cards requires no background worker or model calls.

```mermaid
flowchart TD
    Web["React + Vite"] <-->|HTTP| API["Bun + Elysia API"]
    Web <--> Local["Browser storage"]
    API <-->|Drizzle ORM| DB[("PostgreSQL 18")]
    Worker["Catalog worker"] -->|Publish editions and cards| DB
    API -->|Sessions| Auth["Better Auth"]
    Auth --> DB
    Worker -->|Card generation, audio and embeddings| Sarvam
    API -->|Translation, Pico, recall and document processing| Sarvam
```

| Component                   | Responsibility                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------- |
| [Web app](apps/web/src)     | Renders the feed and reader, controls audio and stores guest activity and notes.                |
| [API](apps/api/src)         | Checks sessions and publication rights, serves book text and processes reading events.          |
| [Worker](apps/worker/src)   | Validates and publishes editions, prepares narration and runs catalog maintenance commands.     |
| [Core](packages/core/src)   | Shares ranking, reading progress, recall scheduling and sync rules between the browser and API. |
| [Database](packages/db/src) | Defines the PostgreSQL schema, migrations and catalog publication logic.                        |

## Data flow

The browser requests cards in pages. Opening the full reader fetches a section of the selected edition, so the initial feed response can omit the book text.

```mermaid
sequenceDiagram
    participant Web as Browser
    participant API as Bun API
    participant DB as PostgreSQL
    Web->>API: POST /v1/feed
    API->>DB: Load eligible ideas and feed session
    DB-->>API: Candidates and session state
    API->>API: Rank ideas against reader preferences
    API-->>Web: Cards and next cursor
    Web->>API: GET /v1/editions/:id/volume
    API->>DB: Check access and fetch source segments
    DB-->>API: Text and chapter metadata
    API-->>Web: Requested section of the book
    alt Signed in
        Web->>API: POST /v1/me/events
        API->>DB: Save reading progress
        API-->>Web: Updated reader state
    else Guest
        Web->>Web: Save progress locally
    end
```

### Catalog and feed ranking

Each [edition](docs/catalog.md) contains ordered text blocks, chapter information and card references. Each quote must match exactly once in its block. The block reference and character offsets locate the passage even when font size or screen width changes.

`POST /v1/feed` returns up to 15 cards and a cursor. The [ranking algorithm](packages/core/src/ranking.ts) balances books in progress, preferred genres, related topics, unfamiliar books and due reviews. It avoids repeating an idea within a session, even if the reader changes languages. The API rechecks publication rights when serving a saved page.

### Progress and recall

Signed-in clients send batches of reading events to `POST /v1/me/events`. The API records event IDs to prevent duplicate updates on retry. A revision identifies the current library state. Clearing history advances a separate counter so pending events from another device cannot restore erased progress.

The first [recall question](docs/recall.md) becomes eligible 30 seconds after a passage counts as read. An incorrect answer schedules another review in ten minutes, a partial or uncertain answer in one day and a correct answer in one week. Skipping retires the question.

## Storage and privacy

| Data                                                 | Where it lives                                                                                                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest activity                                       | Detailed progress and recall history stay in the browser. The API keeps temporary feed sessions for pagination.                                                                                         |
| Signed-in activity                                   | PostgreSQL stores [synced progress](docs/account-sync.md), preferences and saved ideas.                                                                                                                 |
| Passage notes                                        | Notes stay in the browser, including after sign-in.                                                                                                                                                     |
| Private imports                                      | The local setup stores files and extracted text in PostgreSQL. [Production](deploy/README.md) stores originals and recordings in private Cloudflare R2 storage. Imports never enter the public catalog. |
| [Pico conversations](docs/reading-tools.md#ask-pico) | Riffle keeps chat history in memory until the chat closes. Sarvam receives questions and relevant book excerpts. Voice calls also send microphone audio.                                                |

## Development checks

| Command                                      | Checks                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `bun run catalog:report`                     | Validates the catalog and reports edition, paragraph and idea counts without a database. |
| `bun test packages/core/src/ranking.test.ts` | Tests feed selection, topic preferences and repeat avoidance.                            |
| `bun test packages/core/src/sync.test.ts`    | Tests how reading events update library state.                                           |
