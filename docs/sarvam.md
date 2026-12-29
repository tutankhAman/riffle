# Where Sarvam enters the reading experience

The [guest walkthrough](../README.md#suggested-walkthrough) uses prepared material so a judge can try the reader without an account, API key or microphone. The steps below distinguish what Riffle prepares in advance from what runs in response to a reader.

## Before a reader opens the book

- **Sarvam 105B** drafts [ideas and bilingual introductions](../packages/ai/src/analysis.ts) from excerpts. Riffle checks that the quote occurs in the source before publishing a card.
- **Content Studio** produced the [Hindi dub](../apps/worker/src/publish/preview.ts) of the English introduction to _Pride and Prejudice_. Playing the preview reuses that recording.
- **Token Factory** provided embeddings for [cross-book suggestions](../apps/worker/src/publish/connections.ts). The catalog includes 28 reviewed connections. The live [feed ranker](catalog.md#what-changes-a-recommendation) runs in TypeScript.

## While reading

Open [Chapter 1](https://riffle.aamn.dev/volume/pride-and-prejudice-v1-1/0), select the opening paragraph and choose **Translate**. The prepared comparison keeps the original beside the translation. For a new selection, the [comparison API](../apps/api/src/compare.ts) can request **Sarvam Translate**. Longer [book translations](../packages/ai/src/translation.ts) use **105B**.

**Bulbul** provides [narration](../packages/ai/src/speech.ts). The walkthrough reuses published clips. New narration requires a configured service. A signed-in reader can use [Dictate](../apps/api/src/transcribe.ts) to turn a spoken note into editable text, or type directly.

## Ask Pico

Select a phrase and open the cat icon. The [Pico API](../apps/api/src/pico.ts) sends **105B** the current passage and up to five earlier passages from that edition. The reader can follow a source link back to the text. Limiting context reduces the risk of spoilers, but a model can still make mistakes.

**Voice Agents** supports a live conversation when configured. Starting a call sends microphone audio. Closing Pico stops the microphone and clears the in-memory conversation. Private books require permission for each new chat.

## Recall and the next read

- **Saaras** can transcribe a [spoken recall answer](../apps/web/src/recall/useDictation.ts) for a signed-in reader. The reader can edit it before submission.
- **Prism** compares a submitted answer with the [passage and reviewed answer](../packages/ai/src/prism.ts). The reader can use self-review when automated assessment is unavailable or uncertain.
- **Cowork** can select a weekly next step from [eligible options](../apps/api/src/weekly.ts) for a connected reader. The [connector](../deploy/cowork.openapi.json) uses temporary option IDs. It does not send book text, notes or answers. Guests get a local suggestion.

## Bringing a private book

The [hosted import flow](../apps/api/src/cloudBooks.ts) extracts digital PDF text in the browser. Scanned pages that need OCR can go to **Document AI** within the configured budget. If the reader requests cards, **105B** receives selected excerpts. [Private imports](implementation.md#private-imports) stay separate from the public catalog.

Live calls require server-side configuration. See the [environment template](../.env.example) and [deployment guide](../deploy/README.md). Playing a prepared sample does not verify a live provider connection.
