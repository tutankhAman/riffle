# Riffle · production inventory

Gate 1 for the account-sync working tree. [Reference study](reference/breakdown.md). Playwright captures below are local evidence of product behavior, separate from the proposed video design. No product changes.

## Proposed edit

1920 × 1080, 60 fps, H.264, frames 0 through 1799. At 112.5 BPM each beat spans 32 frames. Frame numbers below mark starts. Hold the final lockup from frame 1710 through 1799. The last musical note can decay beneath that hold.

| Start          | Caption                                | Product detail and choreography                                                                                                                                                                                                                                                                                |
| -------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 · 0.00 s     | Five spare minutes. / No book in mind. | Two lines on paper. Lines part vertically as the first card rises between them.                                                                                                                                                                                                                                |
| 160 · 2.67 s   |                                        | Start on [Tide](reference/analysis/tide.png), the second card. Swipe up past [the quote](reference/analysis/bell.png) to [Capone](reference/analysis/capone.png). Hold “A con man borrowed $50,000 from Al Capone. He gave it all back.” Then the eye lands on “So how did he profit?” and “Follow the money”. |
| 384 · 6.40 s   | The payoff first.                      | Swipe right. Frame [the answer](reference/analysis/retelling.png) and “Law 12 · Retelling only” together. “Capone gave him $5,000.” remains the first paragraph under the title and player. Keep “Editorial retelling. Source text unavailable.” No source action.                                             |
| 640 · 10.67 s  | Then the actual page.                  | Back, swipe down one card, “Open the ledger”, then [“Read the passage”](reference/analysis/ledger.png). The card itself has no passage button. Widen around “If the bell rings twice, put out the light.” Keep it highlighted in [Chapter 1 · The bell](reference/analysis/source.png).                        |
| 1024 · 17.07 s | Read and listen in multiple languages. | Play English audio. Frame the narration selector and live playback position. Keep all visible text in English.                                                                                                                                                                                                 |
| 1280 · 21.33 s | Later, it asks what stuck.             | Return after finishing the idea and waiting at least 30 seconds. “When did the rule tell Mira to put out the light?” Type “When the bell rang twice.” then “Submit”. Show “You recalled both details”, “The bell was the signal. It had to sound twice.” and “Simulated feedback · Assessed”.                  |
| 1568 · 26.13 s | Start with a card. End up in the book. | Carry The Lightkeeper’s Ledger into [Library](reference/analysis/library.png). Isolate “Resume · ¶ 2” with its cover. Collapse to supplied icon and Riffle. Show riffle.aamn.dev and the Built with Sarvam credit.                                                                                             |

## Visual treatment for approval

Use the 390 × 844 phone proportions, with a flat edge and no hardware unless gestures need more context. Enlarge the active card, crop global navigation in close views, and give the credit enough width to stay on one line. On desktop use the 1440 × 960 layout as the source for selective close views. Keep real controls and labels. Avoid showing incidental dates, metrics or account details. Keep captions in open space outside the active panel.

- Use local DM Sans in a tight medium weight for the opening, closing and interface. Use upright Newsreader for book titles and passages. Use upright DM Sans for all captions.
- Paper #f6f4ed, surface #fffef9, ink #192f2a, muted #55635e, rust #a34224, rule #deded3, primary #1b4237, selected #e2e7dc and highlight #f9e6ab.
- CSS starting sizes before camera scaling are 28–38.4 px for phone titles, 32–53.6 px for wide card titles and 22.72 px with 1.65 line height for prose. Use 18/24 px corners, 44 px minimum controls and 12/16/20 px gaps or insets. Scale whole groups for legibility.
- Use [the supplied icon](assets/riffle-icon.svg) for branding. Use tide.svg, bell.svg and money.svg from apps/web/public and only the corresponding Lucide controls in the app. No avatars. Product speech comes from audio/bell-en-read.mp3. The owner confirmed Sarvam is live in production. The end credit is separate from local fixture footage.
- Use frame-driven easing, 21–42 frames per transition. Entrances use (0.16, 1, 0.3, 1), camera motion (0.65, 0, 0.35, 1). Leave at least 72 settled frames for reading. Only a soft touch dot on mobile and a cursor on desktop.

## Review

See [the frame sheet](review.png) and [soundtrack generator](audio/make_beat.py). The three previews are instrumental. After the soundtrack choice, the animatic adds the app’s English clip.
