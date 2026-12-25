# Riffle product requirements

[Product context](CONTEXT.md) · [Technical architecture](ARCHITECTURE.md) · [Implementation plan](IMPLEMENTATION_PLAN.md)

**Product decision:** Build the responsive web application first. Web acceptance covers desktop and phone browsers. A native iOS and Android client is optional after web acceptance and follows the same reading behavior. This document defines the product and its acceptance criteria. The scope split and numeric defaults below are proposals for evaluation.

## 1. Reader problem and outcome

A person with five minutes to spare can enjoy an idea without knowing which book to open. Most of the effort lies in choosing a title and finding a reason to start. A compelling excerpt solves the first problem. A clear path into the source, a saved position, and a reason to return address the second.

| Reader | Job to be done | Evidence that Riffle helped |
| --- | --- | --- |
| Habitual scroller | Find something worth reading in a short break | Opens an idea and reads its source |
| Interrupted reader | Continue a book across short sessions | Returns to a saved location and covers new text |
| Multilingual reader | Understand a passage in a comfortable language | Switches language or narration while keeping their place |
| Reader focused on memory | Retain an idea and explain it later | Recalls it in their own words and checks the source |

The primary outcome is more time spent actively reading source material. A secondary outcome is stronger recall on later visits. A long feed session with no reading is a weak outcome.

## 2. Product scope

| Area | Web baseline | Broader experience |
| --- | --- | --- |
| Entry | Public, guest-accessible feed, optional genres, language choice, sample calibration, account sync | Preference sync with the optional native client |
| Cards | Curiosity gaps, verified quotes, mini stories, save, like, skip, expand | Polls, challenges, illustrated debates, rich animated scenes |
| Reading | Source context, continuous reader, Book Mode, progress, return position | Private EPUB, TXT, and scanned PDF imports |
| Discovery | Adaptive recommendations, active books, adjacent and exploratory material | Contrasting perspectives across authors |
| Languages | Original text, supported translations, narration, accessible text fallback | More voices, ambient sound, and word-level animation with timing data |
| Memory | Skippable typed recall, feedback, source reference | Optional voice input, adaptive spacing and longitudinal recall comparisons |
| Profile | Touched books, saved ideas, source coverage, reading activity, genre distribution | Monthly Reading DNA narrative and history |

A judge or guest can experience discovery, expansion, reading, and playback without account setup. Sign-in adds synchronization. A guest's local history belongs to the current browser.

## 3. Entry and onboarding

**R1. Taste selection.** Readers can select multiple genres or skip. The eight prototype genres are psychology, philosophy, self-improvement, money and business, fiction, mystery and thriller, romance, and science and curiosity. The choice remains editable.

**R2. Language.** Ask which language the reader prefers for text. Default narration to that language when available. Preserve independent narration and reading preferences. Show which languages a given passage supports.

**R3. First feed.** Selected genres influence the first page. A reader who skips sees a varied editorial selection. Offer a short optional set of sample passages. The reader can like or pass on each sample. A sample like adjusts topic preference. Only an explicit book like marks the book liked. Skipping the entire exercise carries no negative signal.

**Acceptance.** A fresh guest reaches a usable card without signing in. Changing preferences affects subsequent recommendations and keeps history, bookmarks, and current position intact.

## 4. Discovery and card design

### R4. The first screen

Each card occupies one reading viewport. Show one focal idea, its book and author, and a clear invitation to open it. The book affordance opens the book detail view. Use the cover where permitted. Show an estimated reading time for the next level when the text is available.

Use generous type, a palette drawn from the book or passage, and a relevant illustration or subtle background. Preserve contrast across long titles and Indian scripts. The text stays selectable and readable while artwork loads. Motion and narration are optional. Reserve the strongest visual emphasis for the hook.

| Format | What invites the reader in | What expansion delivers |
| --- | --- | --- |
| Curiosity gap | A surprising outcome with one missing fact | The answer, the story, and its source |
| Quote | A short, verified excerpt | The surrounding paragraphs with the quote located |
| Mini story | A narrated scene of about 30 seconds | Its consequence and deeper context |
| Dilemma | A choice between plausible answers | The author's perspective and reasoning |
| Plot hook | An interrupted scene | The next passage, with spoiler control |
| Uncomfortable question | A personal assumption worth testing | An argument and a reflection prompt |
| Challenge | A small thought experiment | An explanation linked to the passage |
| Conversation | A clearly labeled imagined debate | Each perspective with separate source references |
| Hot take | A claim the reader can agree or disagree with | Evidence, caveats, or a contrasting author |

A reaction to a claim expresses a view on that claim. Only an explicit book like records a book preference. Generated dialogue and interpretations carry visible labels. A direct quotation must match the cited edition.

### R5. Controls and navigation

| Intent | Touch | Desktop and keyboard |
| --- | --- | --- |
| Advance or revisit | Swipe up or down | Wheel, trackpad, arrow keys, or visible previous and next controls |
| Expand | Swipe right or tap the story action | Click the action, press Enter on it, or use Right Arrow in the feed |
| Return | Swipe left within the reader where supported, or tap Back | Back control, browser Back, or Escape |
| Listen | Tap Play or Pause | Accessible playback controls |
| Save the idea | Tap bookmark | Bookmark button with a visible selected state |
| Prefer this book | Like the book | Book like button, reversible independently of saving |

Resolve a diagonal drag to one dominant axis. Respect browser edge navigation, text selection, controls, and form input. A short accidental drag leaves the card in place. Inside the reader, vertical scrolling moves through the text. Returning restores the card, keyboard focus, and feed position. Only the active card can play audio.

### R6. What a right swipe reveals

Use the smallest amount of copy that fulfills the promise. The first screen after expansion answers the question or places the quote in context. A reader can immediately choose a deeper level. Reading times are design guides.

| Depth | Typical time | Content |
| --- | --- | --- |
| Spark | 5 seconds | A hook or source quote |
| Context | 30 seconds | The payoff or surrounding text |
| Story | 2 minutes | An event, argument, or example |
| Deep dive | 5 to 10 minutes | An extended source passage |
| Book | Reader controlled | Continuous chapter and book navigation where available |

A short idea can go directly to its source. Avoid artificial intermediate screens. Label retellings, translations, and original text at the point of reading. Preserve the book, author, chapter, and available source location.

### Example cards from The 48 Laws of Power

These are original examples of Riffle copy based on Greene's accounts. The right column models the first part of the reveal. Full-text access depends on permissions.

| Feed | Action | First lines after expansion |
| --- | --- | --- |
| A con man borrowed $50,000 from Al Capone. He gave it all back. So how did he profit? | Follow the money | Capone gave him $5,000. Victor Lustig had promised to double the money. Returning the principal made his supposed failure look remarkably honest. |
| Michelangelo was asked to fix David's nose. He never touched it. Why did his critic think it looked better? | Watch the trick | The critic moved. Michelangelo let marble dust fall while pretending to work. The new angle did the rest. |
| He threw a party fit for a king. Then the king had him arrested. What did Louis XIV see? | Step inside the party | In Greene's account, Nicolas Fouquet meant to honor Louis. Instead, the king saw how easily his minister could command the room. |

Each reveal offers **Read the passage** when available. For an unavailable source, show the available depth and book details. A retelling never increments source coverage. [Law 12](https://www.litcharts.com/lit/the-48-laws-of-power/law-12) · [Law 9](https://www.litcharts.com/lit/the-48-laws-of-power/law-9) · [Law 1](https://www.litcharts.com/lit/the-48-laws-of-power/law-1)

## 5. Personalization

### R7. Mixed feed

Favor a book when the reader likes it, finishes its passages, or returns across sessions. Give that title a larger share of the active-book allocation. Select unread ideas first. Keep the current page stable as preferences change.

| Source | New reader with genres | Established reader |
| --- | ---: | ---: |
| Active books | 0% | 50% |
| Preferred genres | 80% | 25% |
| Related authors and titles | 10% | 10% |
| Unfamiliar genres | 10% | 10% |
| Recall | 0% | 5% |

These targets apply across a rolling set of recommendations. An empty category releases its share to other eligible categories. With no chosen genres, use catalog diversity. With no other eligible material, offer a reread, a genre change, or Book Mode.

**Proposed signal weights.** An immediate skip scores −3, a completed card +2, a context open +5, a finished passage +7, a save +7, a return on another day +8, and a book like +10. A deliberate listen scores +3. Completing recall scores +10 for that idea. Pauses offer weak evidence. Ignore buffering, autoplay, hidden tabs, and repeated events. Undoing an action removes its effect.

Explicit interest in one book should surface that book's unread material before similar titles. For example, frequent Greene readers might see another law, a related passage from *The Prince*, and an occasional fiction selection. Repeated skips reduce a topic's weight. Leave room for unfamiliar genres and opposing views.

### R8. Book Mode

**Stay with this book** restricts the feed to a single edition. Offer **Start at the beginning** and **Resume** when a position exists. Follow source order. Allow chapter selection and a switch into continuous reading. Keep an independent return point for the mixed feed.

**Acceptance.** Liking a book increases its eligible share on later pages. Book Mode contains only the chosen edition. Reaching its end offers remaining unread sections or a return to discovery. The mixed feed never silently takes over.

## 6. Library and progress

### R9. Every touched book has a history

| State | Entry condition | Reader sees |
| --- | --- | --- |
| Discovered | A card becomes active and visible, or the reader directly opens the book | Title, last encounter, and a way back |
| Started | The reader covers the first eligible source segment | Last reading location and progress |
| Completed | All eligible source segments in a complete edition have been covered | Completion date and reread option |

A brief skip after the card settles still records an encounter. A card that flies past during a fling never becomes active. The first visible sample also counts as an encounter. Prefetched cards never enter history. Show each book once with the last activity and edition-specific progress. Likes and bookmarks are independent filters. Removing a bookmark preserves history. A reader can remove one book from history, clear all history, or reset preferences separately. Explain that clearing history removes the affected progress, resume locations, recall records, and derived interests. Keep explicit likes and bookmarks until the reader removes them. Saved items stay available in their filters even if their history was cleared.

### R10. Two progress measures

- **Ideas explored** counts distinct curated ideas whose context the reader finished, divided by published ideas for the edition. Display the count alongside the percentage. New ideas can increase the denominator.
- **Book completion** estimates the share of unique source text read. Count a source segment after active reading or aligned narration reaches its coverage threshold. Use the same source coordinates across translations and rereads. Exclude generated summaries, audio previews, duplicate ranges, skipped text, and front matter outside the reading scope.

For example, a reader explores 12 of 48 ideas and covers 600 of 10,000 source units. Their profile shows **25% of ideas explored** and **6% of the book read**. If they reread those units in Hindi, coverage stays at 6%. Jumping to the final page changes the resume location only.

Count a context as explored when its final block is reached after active exposure to the required blocks or equivalent aligned playback. Opening then immediately closing it earns no completion. If context consists of source text, it can also earn source credit under the same reading rules. A feed preview alone never earns source credit.

A partial edition shows available passages read and ideas explored. Suppress whole-book percentages until the complete denominator is known. Reaching the last curated card never marks a book complete. Preserve progress against the edition the user read.

### R11. Profile and Reading DNA

Show current reads with resume actions, discovered and completed books, active reading time, saved ideas, reading streak, and favorite genres. Show actual pages where pagination exists. Label estimated page equivalents elsewhere or use reading time.

Show totals for discovered, started, and completed books, saved ideas, and delayed recall alongside the individual books. Reading DNA summarizes the share of recent active source reading time by genre. Split credit across a book's genres. Show the reporting period and a useful empty state. A monthly Sarvam-generated portrait can describe shifts in interests using those aggregates. Keep these insights private.

## 7. Multilingual reading and recall

**R12. Reading and listening.** Offer original text and available translations side by side or by toggle. Preserve the source anchor through changes. Show language, playback progress, pause, resume, and speed. Allow a reader to hear one language while viewing another. Changing cards stops the previous clip. Highlight the playing hook and exact narrated source segment. Show the spoken text in the player when the original excerpt is absent. Word-level highlighting requires verified timings. Ambient sound is optional and independently muted.

**R13. Recall.** Resurface an explored idea after a delay. Ask one source-grounded question. Show a text field, **Submit**, and **Skip**. Send submitted text directly for assessment. Skipping creates no assessment request.

**Optional spoken answers.** When enabled, offer **Speak** alongside the text field. Request microphone access only after selection. Let the reader cancel, correct the transcript, and confirm it before assessment. Preserve typed drafts on denial or failure. The confirmed text follows the same assessment rules as a typed answer.

**Feedback.** Feedback identifies the idea captured, a missing detail where relevant, and the passage to revisit. Accept equivalent phrasing across languages. An uncertain result offers self-review.

Report successful responses out of assessed attempts with the time since reading. Distinguish unassessed attempts and skips. Avoid presenting a quiz score as a measure of everything the reader remembers.

**Acceptance.** A reader switches between English and Hindi hooks. On an aligned passage, the reader can change text or narration language without losing their place. Listening and typed recall work with the microphone blocked and transcription disabled. A recalled idea links back to its source without losing the current feed.

**R14. Access and inclusion.** Support keyboard navigation, screen readers, visible focus, reduced motion, text resizing, and layouts that fit narrow screens. Provide explicit alternatives for gestures. When speech or translation fails, preserve the text, current position, and retry action.

## 8. Catalog, trust, and recovery

### Prototype catalog

Prepare three distinct titles in each of the eight onboarding genres. Count each title toward one primary genre even when it carries secondary tags. Target 30 reviewed cards per title, approximately 720 unique ideas. English and Hindi variants share the same idea ID. Count them once in progress and recommendations.

Prepare bilingual text only. After the visible card settles, request its hook automatically unless muted. Mute stops playback and pending requests immediately and persists across cards and visits. Provide manual playback when the browser requires a gesture. Never synthesize neighboring cards.

Offer continuous AI narration from the selected source paragraph. Preserve punctuation, expression and natural pauses without a rewriting model. Bound lookahead to one segment. Pause, seek, navigation and language changes invalidate obsolete requests. Resume from the last listening position. Reuse completed recordings server-side. Leave text available on failure.

### Book processing

An authorized operator can upload a book through the project tooling and follow its status through parsing, analysis, quote verification, bilingual card generation, review, and hook narration. A completed import produces a readable edition, source-linked cards, and playable approved clips. Report blocked or failed stages and allow retry without repeating completed work. Reader-facing private uploads remain optional.

### Trust and recovery

- Publish content only within the edition's permitted scope. Attribute every passage. A reader can report a mismatch. A withdrawn source stops appearing in discovery.
- Keep private imports isolated by owner. An import shows its processing state. A failed or incomplete import cannot publish partial text into the shared catalog.
- Loading more cards preserves the current one. A network failure leaves cached material usable. An interrupted session resumes without counting the same reading twice.
- A guest who signs in can merge local progress with the account. Explain the merge before applying it on a shared device. Signing out clears private local data.
- Keep reading history, recordings, and reflections private. Provide history deletion and account deletion. Use raw voice only for the requested transcription by default.

### Reader controls and recovery criteria

| Action | Expected result |
| --- | --- |
| Open a book detail page | See author, cover where permitted, available depths, current progress, chapter list, and actions to like, start, or resume. |
| Sign in on a shared browser | Choose whether to import guest activity. Declining keeps accounts separate. Repeating an accepted merge adds no duplicate credit. |
| Report an attribution error | Identify the passage and edition, submit a reason, and see an acknowledgment. |
| Hit a language, rights, or connectivity limit | Keep the current location and offer a permitted alternative or retry. Never silently replace source text with generated copy. |
| Delete the account | Explain what will be deleted, require confirmation, revoke access, and clear private local state. |

## 9. Success measures

| Measure | Definition |
| --- | --- |
| Weekly source reading | Median active minutes in eligible source material per weekly active reader, including zero-minute readers |
| Expansion rate | Eligible card impressions followed by an open, divided by eligible impressions |
| Source conversion | Expanded sessions with new source coverage divided by expanded sessions with source access |
| Book return | Share of starters who read new source material in that book on another day within seven days |
| Delayed recall | Successful assessed responses divided by assessed responses, grouped by elapsed time |
| Discovery quality | Share of unfamiliar-genre impressions that lead to expansion or reading |
| Guardrails | Repeated cards, accidental returns, audio failures, feed stalls, and abandoned recall prompts |

An eligible impression occurs once per settled, visible card visit. Count at most one expansion per visit. Exclude onboarding samples from feed metrics. Count only foreground reading and eligible aligned listening intervals once, even if they overlap. Count a weekly active reader as someone who actively viewed a card or reader during the week. Evaluate return rates only for cohorts with a full observation window. Compare behavior by language and device. The architecture defines proposed performance targets.

## 10. Decisions still open

Which editions permit full reading and narration? Which English and Hindi voices and additional language pairs fit the credit allowance? What active exposure threshold best approximates reading across scripts and font sizes? How long should guest history and synced activity persist? These questions affect catalog promises, progress accuracy, and privacy defaults.
