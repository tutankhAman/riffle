# Riffle product context

Riffle is a web-first reading app for people who open a feed more often than they open a book. A reader can discover a book in a few seconds, follow a question into the original passage, and come back tomorrow exactly where they stopped.

| Document | Use it to answer |
| --- | --- |
| [Product requirements](PRD.md) | What does the reader see? What counts as progress? How should recommendations change? |
| [Technical architecture](ARCHITECTURE.md) | Which system owns each decision? How do content, sessions, and reading events move through Riffle? |
| [Implementation plan](IMPLEMENTATION_PLAN.md) | What does each phase deliver, and what must pass before the next phase starts? |

These documents describe the intended product. The product requirements own behavior. The architecture owns technical boundaries. Numeric tuning values and proposed defaults are open to measurement.

## What a session feels like

A reader picks psychology and history. Their first card shows a banknote above an original hook inspired by Robert Greene's *The 48 Laws of Power*.

> A con man borrowed $50,000 from Al Capone. He gave it all back.
>
> So how did he make a profit?

The reader swipes right or selects **Follow the money**. The first line answers the question. Capone paid the con man. A short, labeled retelling explains why. The reader can open the source passage if the edition permits it, listen in a preferred language, save the idea, or keep reading the chapter.

Back in the feed, the next card comes from another book. The reader keeps returning to Greene, so Riffle shows more unread material from that book. **Book Mode** lets them stay with it exclusively. Later, a recall prompt asks why returning the money made the trick work. The reader can type an answer or skip. An optional voice input can transcribe a spoken answer for review.

This example illustrates the interaction. The hook and retelling are Riffle copy. Publication of source text depends on the edition's permissions. [Story reference for Law 12](https://www.litcharts.com/lit/the-48-laws-of-power/law-12)

## Product decisions

- **Web first.** The initial product is a responsive reading application that works at a public URL. It supports touch, mouse, and keyboard. The web release includes a polished phone-browser experience. A separate React Native app for iOS and Android is optional after web acceptance.
- **A swipe earns a payoff.** A card asks a specific question or offers a striking passage. The reader gets the promised answer immediately on expansion and can choose how deeply to read.
- **Reading depth is optional.** A short hook can lead to context, a story, a longer source passage, and the full book. Availability follows the source edition.
- **Personalization starts with taste.** Genre choices seed the feed. Behavior changes it. A small share of unfamiliar material gives readers room to discover new interests.
- **Continuity matters.** Track every book the reader touches, preserve the exact reading location, and distinguish discovered books, active reading, and completed books.
- **Reading and memory have separate evidence.** Track ideas explored, unique source text read, and recall attempts independently. A reader can explore every idea and still have most of the book left.
- **Languages are part of reading.** Readers can change language, hear narration, and respond to prompts in a supported language without losing their place.
- **Speed comes from preparation.** The next card is ready before the swipe. A model call never blocks normal feed navigation.

## Experience map

| Area | Reader experience |
| --- | --- |
| Onboarding | Pick genres, preferred language, and optional sample passages to refine the first feed. Skip to a diverse feed or edit tastes later. |
| Discovery | Browse quotes, curiosity gaps, dilemmas, plot hooks, provocative questions, challenges, debates, and short stories. |
| Reader | Reveal context, inspect the source, change language, listen, and continue through chapter boundaries. |
| Book Mode | Follow one book in order. Return to the mixed feed with its position intact. |
| Library | Find touched books, bookmarks, liked books, current reads, finished titles, and private imports. |
| Profile | See progress by edition, reading history, streaks, genre mix, and recall results. Reading DNA describes how interests change. |
| Recall | Revisit a previously explored idea, explain it, and compare the response with the relevant passage. |

The visual direction combines expressive book typography with restrained motion, story-specific imagery, and a quieter long-form reader. The feed should feel inviting even with audio muted and motion reduced.

## Origin and constraints

Riffle was conceived for Sarvam's December 2026 Year-End Hackathon, under **Read More Books**. The track asks teams to help people read more and remember what they read. The distinction that drives Riffle is when the experience starts. A newcomer can begin without choosing a title, owning an ebook, or committing to a reading goal.

The early public wall showed ScrollSensei exploring a bilingual reading game, Read and Recall using photographed pages, and SMRITI turning memory into a visual experience. These were early project descriptions. Only ScrollSensei explicitly identified the track in the posts reviewed. [Hackathon wall](https://www.sarvam.ai/year-end-hackathon/wall)

The event runs from December 25 until midnight IST at the start of December 30, 2026. December 29 is the last full build day. The FAQ lists 1,000 credits. Judges account for 90% of the score and the leaderboard accounts for 10%. See the [release plan](../docs/sarvam-release-plan.md) for the December 27 scoring table, product evidence and release checks.

Teams can enter solo or with up to four people. Each member registers individually and uses the same team name for updates. Teams choose one of nine tracks at final submission. Each track has one winner. Use the registered email, a public repository, and actual Sarvam integrations for leaderboard updates.

A working core flow shown by a live link or demo earns the Building milestone. The Shipped milestone also requires final submission and setup instructions. The first three verified products earn 10 points each and additional products earn 5 each. Each commit day earns 5 points, with 15 extra for all five days. Up to five approved posts per day earn 4 points each. Each post uses `@SarvamAI`, `@SarvamForDevs`, and `#SarvamYearEndHackathon` and needs its own link submission. Detailed feedback earns 10 points once. Allow about three hours for review, with reviews paused between midnight and 8 a.m. IST.

The event requires at least one Sarvam product. A public repository, setup instructions, and a working link or demo video support verification. The progress form only updates the leaderboard. Sarvam directs participants to Discord for final submission details. [Event rules](https://www.sarvam.ai/year-end-hackathon#points) · [FAQ](https://www.sarvam.ai/year-end-hackathon/faq)

## Engineering decisions to preserve

Use a TypeScript monorepo managed by Bun 1.5 Workspaces and Turborepo. Bun provides linting and type checks. Biome handles formatting. Lefthook runs pre-commit checks, and Playwright runs locally. React and Vite power the web app. Expo, React Native, Reanimated, and Gesture Handler are reserved for the optional native client. Share business rules, API types, queries, and design tokens. Keep rendering, input, and playback platform-specific.

Elysia runs on Bun. Eden Treaty connects the clients. Better Auth manages identity. Drizzle owns migrations for Neon PostgreSQL. Cloudflare Queues distributes background jobs to a Bun worker. Cloudflare R2 stores assets. Sarvam handles content assistance, translation, speech, and recall. The API and worker deploy independently.

## Prototype catalog and audio

The target is 24 books across eight genres, with three titles per genre. Prepare roughly 30 cards per book in advance. Each idea has English and Hindi hooks. That gives about 720 ideas and 1,440 hook recordings at full coverage. The [PRD](PRD.md) defines the genres.

The catalog loads reviewed content from versioned files. Reseeding it costs no model calls. The repository also contains the design for a reusable processing pipeline. An operator can supply a new book for analysis, quote verification, card creation, translation, and narration. The private reader upload screen is a separate extension.

Narrate the settled Discover hook automatically unless muted. Remember mute and respect browser autoplay restrictions. Offer continuous AI reading from the current book passage. Generate only requested audio, cache completed segments server-side and reuse them. Use fixtures in CI, Deepgram for development checks and Sarvam Bulbul for release. No catalog-wide synthesis is required.

Narration reads text aloud. Speech recognition only transcribes an optional spoken answer. Typed recall uses Sarvam Prism directly. The baseline needs no microphone or Deepgram speech recognition.

## Scope boundaries

The initial catalog assumes curated public-domain or licensed editions. Private imports, generated conversations, ambient sound, advanced visuals, and monthly reading portraits belong to the broader product vision. The PRD identifies the web baseline and these extensions separately. Final editions, narrator choices, and spending limits remain open. The web design review settles the visual identity. The optional extensions have separate acceptance criteria in the plan.

Riffle has no requirement for a social network, a public reader leaderboard, a bookstore, or an app-store release for the web demonstration. The hackathon leaderboard belongs to Sarvam.
