# Reference study · Gumloop Agent Browsers

The supplied file runs 39.30 s at 1280 × 720, 29.97 fps. Times below are in seconds. FFmpeg sampled the whole film every half second in [0–10](analysis/sheet1.jpg), [10–20](analysis/sheet2.jpg), [20–30](analysis/sheet3.jpg) and [30–end](analysis/sheet4.jpg). Read each row left to right. The last tile is padding.

The three local transition sheets use nine frames per row at 100 ms intervals, centered around the following times.

- [Detail 1](analysis/grid1.jpg) · 0.93, 2.40, 3.80, 5.20, 6.64, 8.00, 9.21, 10.30, 11.54, 12.71
- [Detail 2](analysis/grid2.jpg) · 13.88, 14.48, 16.14, 17.80, 18.87, 19.90, 20.29, 21.40, 21.86, 23.80
- [Detail 3](analysis/grid3.jpg) · 25.30, 26.16, 26.63, 28.09, 29.93, 31.90, 34.37, 35.80, 36.97, 38.95

## Shot log

| Time        | Framing, movement and type                                                                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–0.93      | Large violet pointer on white, slightly above center. Tiny expression change while the frame holds.                                                                                                                             |
| 0.93–2.4    | Pointer shrinks below two centered lines. Rounded black geometric sans, close leading, regular setup and heavier product name. Second line writes on quickly.                                                                   |
| 2.4–3.8     | Setup clears. Pointer moves into the gap between two words. A small screen takes the gap and grows, pushing the words out through both edges.                                                                                   |
| 3.8–6.64    | A pale inset window occupies about three quarters of the width. A dark caption capsule sits against the lower edge. Focus rectangle contracts to an input. Around 5.2 the camera pushes into it, cropping the surrounding page. |
| 6.64–9.21   | Direct cut to shopping grid in the same aperture. Pink selection moves one item sideways, then the view enlarges around that item. Caption stays registered.                                                                    |
| 9.21–11.54  | Cut to form. Camera moves down into one selector, orange accents call out the input. Caption clears just before the cut.                                                                                                        |
| 11.54–13.88 | Same wide-to-detail rhythm on another form, this time in green. Pointer and outline have different jobs and settle in sequence.                                                                                                 |
| 13.88–16.1  | White title replaces the demo. Rapid pullback reveals many small, pastel windows around a clear central rectangle. The outer grid keeps moving under a steady title.                                                            |
| 16.1–18.9   | Return to white. Words build across two compact lines, then separate to make room for small inline marks.                                                                                                                       |
| 18.9–21.4   | Fresh two-line title. Individual letters drop away and masking symbols take their places. A small dark badge follows.                                                                                                           |
| 21.4–23.8   | First line then second. Short underlines and expanding arcs pick out individual words. Camera stays still.                                                                                                                      |
| 23.8–26.2   | Narrow status strip at center. Color steps through tiny shapes above it, ending with a check.                                                                                                                                   |
| 26.2–29.93  | Two headline lines part vertically around a compact permission form. Text exits while the form stays centered.                                                                                                                  |
| 29.93–31.9  | Three short lines build. A red recording mark becomes part of the type.                                                                                                                                                         |
| 31.9–34.37  | Most type clears. Recording mark and adjacent letters travel left and hold while a vertical activity history scrolls on the right.                                                                                              |
| 34.37–36.97 | Two lines rebuild in the center. Small marks change in one fixed slot. Underlines arrive late.                                                                                                                                  |
| 36.97–39.30 | Bold centered domain on white. Pointer enters from lower right and settles against it. Brief black ending.                                                                                                                      |

## Cuts, easing and sound

[FFmpeg scene scores](analysis/scenes.txt) above 0.04 include large movements. The dominant switches at 6.640, 9.209 and 11.545 are clear picture cuts. Peaks at 3.804, 12.713 and 14.481 include scale changes. White-to-white edits often fall below threshold. The visual impression is a short acceleration, fast travel and a longer controlled landing. Type arrives in compact groups. Most secondary motion happens while the main action settles.

The audio energy envelope sampled in 10 ms bins shows recurring peaks at 0.54, 1.07 and 1.61 s, consistent with about 112 BPM. The cuts at 6.64 and 11.54 fall close to attacks at 6.70 and 11.52. The 9.21 cut sits between accents at 9.11 and 9.37. The form opening at 28.09 leads an attack near 28.13. Treat this as rhythmic guidance only.

## Proposed translation to Riffle

Use the two-line opening to frame the rising card. Let the highlight become the anchor when the reader widens. Keep the English playback control stationary through the switch. Use the book title to connect the delayed recall and Library. Match the reference's wide-to-detail camera only when a tap target or answer needs attention. Use a single moving container, 3–4 frames of follow-through where needed and no bounce.

The reference uses hard cuts, overlapping captions, animated characters and a moving end screen. Preserve the brief's continuity, clear caption margins, character-free design and 90-frame still ending. Use DM Sans for opening and closing display type with Newsreader for editorial captions and book text. Proposed tempo is 112.5 BPM at 32 frames per beat. See [inventory](../inventory.md) for approval items.
