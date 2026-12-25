# Reading room

Open Library and choose Reading room. [Phone](visuals/room/phone.png) and [desktop](visuals/room/desktop.png) show an imagined conversation. Both speakers link to the cited original passage. The dialogue and four prompts are labeled as AI-written interpretations. Title and author search uses only the published directory. Votes live in component memory, clear on leaving the page and never change likes, history or recommendations.

[Library before](visuals/room/before-library.png) · [Library after](visuals/room/room-library.png) · [Profile before](visuals/room/before-profile.png) · [Profile after](visuals/room/room-profile.png)

The monthly portrait uses active reading time from the first day of the reader’s local month through today. It requires three active days. The rolling 30-day chart stays available. No new provider receives profile information.

## Interaction and bandwidth

The debate uses static type and no background audio. Narration has verified segment boundaries only. Word animation would imply finer timing than is available. No additional licensed ambience was selected. The room adds no automatic audio requests or hero artwork. Existing covers have text alternatives and the catalog links remain usable with images blocked. No new motion is required.

The [Chromium rerun](visuals/room/benchmark.json) used the [release profile](release.md) against the local container with audio muted. Ten cold browser starts ranged from 1.01 to 1.09 seconds compared with 0.98 to 1.13 seconds previously. Desktop and phone click-to-paint p75 were 33.9 and 34.2 ms. Both 150-advance sessions had zero navigation waits. Hosting and audio cache conditions differed, so treat this as a regression check.

[Browser coverage](../apps/web/catalog/room.spec.ts) includes both sides of the dilemma, all four formats, six source anchors, search, empty results, poll isolation and sparse history. Recall spacing and replay tests cover the latest result without retaining answer text. Browser dictation remains optional. No new microphone service is enabled.
