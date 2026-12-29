# From a swipe to a reading habit

Riffle’s entry point is a short card. The important handoff happens when a reader taps **Keep reading**. They land on the sentence that caught their attention, with the surrounding paragraph and the rest of the book available.

Follow [the Austen walkthrough](../README.md#suggested-walkthrough) as a guest. These are the implementation decisions behind it.

## From card to chapter

1. [Discover](../apps/api/src/feed.ts) returns a page of compact cards. The browser can move to the next card without downloading a book on every swipe.
2. Each idea refers to a versioned edition, a block of text and an exact quote. The [edition validator](../packages/core/src/edition.ts) rejects ambiguous matches. A continuation offset identifies where the reader should pick up.
3. The [reader](../apps/web/src/reader/) loads the surrounding text. Changing the font or screen width changes where lines wrap, while the passage reference stays the same. Selecting a translation or reopening a note leads back to the original words.

See [catalog and recommendations](catalog.md) for the publication and ranking logic.

## Recall

Read [the opening passage](https://riffle.aamn.dev/idea/pride-and-prejudice-v1-1), return to Discover and swipe after 30 seconds. Once the passage counts as read, the [recall slot](../apps/web/src/feed/useRecallSlot.ts) can insert a question. Simply receiving a card in the feed does not count as reading it.

The reader can compare their answer with the passage and their own note. The [review scheduler](../packages/core/src/library.ts) brings an incorrect answer back in ten minutes, an uncertain or partial answer in a day and a correct answer in a week. The [Sarvam guide](sarvam.md) explains which steps can use speech or automated assessment.

## Progress and privacy

Guests keep detailed history on their device. After sign-in, the [sync API](../apps/api/src/sync.ts) accepts batches of events. Event IDs prevent a retry from counting twice. Clearing history advances a counter so that an old offline batch cannot restore deleted history. Passage notes stay in the browser.

The [Friends journal](../apps/api/src/friendsJournal.ts) builds a separate view for each viewer. Readers can share reading days while keeping titles and minutes private. Manual journal entries leave the position in a book unchanged.

## Private imports

A signed-in reader can choose **Just read** or **Read with Riffle**. Both paths extract text. The second also queues [card generation](../apps/api/src/privateCards.ts) in batches, so completed cards remain available if a later request fails.

In production, the [import worker](../apps/api/src/cloudBooks.ts) stores the original in private R2 storage. PostgreSQL holds extracted blocks, metadata and generated cards under the reader’s account. These files never enter the public catalog. For a local trial, use `bun run local --imports` with Docker and a document you have permission to process.
