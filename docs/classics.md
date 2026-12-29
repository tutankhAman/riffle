# The 48 classics

Each reading guide follows the story or argument of one book. The first 24 books have 30 cards each. The next 24 have 7 to 13 cards each, selected for the passage and the line that follows. The two English lines on each card form one continuous quotation from the stored edition, with whitespace normalized between paragraphs. The first set of Hindi excerpts used IndicTrans2 drafts. The second set was written directly with AI assistance. The reading guides and recall prompts are editorial material. Each card cites an exact span in the selected source. The analysis discusses endings.

| Work                              | Edition text                                    | Coverage                       | Guide                                                                        |
| --------------------------------- | ----------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------- |
| The Adventures of Sherlock Holmes | Doyle’s original English                        | 12 stories                     | [Analysis](../catalog/mystery/the-adventures-of-sherlock-holmes/analysis.md) |
| The Prince                        | W. K. Marriott translation                      | 26 chapters                    | [Analysis](../catalog/philosophy/the-prince/analysis.md)                     |
| Pride and Prejudice               | George Allen text, 1894                         | 61 chapters                    | [Analysis](../catalog/romance/pride-and-prejudice/analysis.md)               |
| Meditations                       | Meric Casaubon translation                      | 12 books                       | [Analysis](../catalog/philosophy/meditations/analysis.md)                    |
| The Great Gatsby                  | Original English in the Gutenberg transcription | 9 chapters                     | [Analysis](../catalog/fiction/the-great-gatsby/analysis.md)                  |
| Jane Eyre                         | Service & Paton text, 1897                      | 38 chapters                    | [Analysis](../catalog/romance/jane-eyre/analysis.md)                         |
| Beyond Good and Evil              | Helen Zimmern translation                       | 9 chapters and concluding poem | [Analysis](../catalog/philosophy/beyond-good-and-evil/analysis.md)           |

The edition files record the exact Project Gutenberg transcriptions. Archive scans help identify the works and may use different printings or translations. Paragraph boundaries follow the transcriptions and source anchors use normalized whitespace. The full original passages and reading guides are available in English. Hindi hooks point to those English passages.

The continuation for each card in `catalog/continuations.json` is the zero-based block and UTF-16 offset of the first unread character. When editing either line, run `bun test apps/api/src/openings` to verify that the quotation and the next line still meet. The original guide anchor remains independent for recall and citation.

## Reading a full book

**Keep reading** opens the original with the lead-in above the highlighted card quotation. Use the chapter menu to read from the start of the chapter. Tap the book title for the guide and **Explore this idea**. Library resumes at the saved location. Opening another card from the same edition leaves that position intact until you advance or listen.

On a laptop the reader shows one adjustable page at a time. On phones it starts in scrolling mode. Choose **Aa** to change layout, typography, colors and texture or save a style. The browser keeps separate styles for compact and wide screens. Tap the center of the text to hide or show controls. In page mode, swipe horizontally, tap an edge, or use the arrow keys. The footer shows the current paragraph and percentage of the entire edition by character count. Select the gold marker to return to the highlighted card in context. Library tracks the text actually read separately.

## Artwork for the first seven books

Riffle uses one original AI-generated illustration per book. Each combines a scene or image from the text with colors, materials, or linework from a historic binding or title page.

| Work                              | Scene or motif                                             | Visual reference                                                                                                                                                                                            |
| --------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Adventures of Sherlock Holmes | The cellar and shopfront in “The Red-Headed League”        | [1892 blue cloth binding](https://archive.org/details/adventuresofsher00doylrich)                                                                                                                           |
| The Prince                        | The flood and embankment in chapter 25                     | [Marriott edition title page](https://archive.org/details/princethe00machuoft)                                                                                                                              |
| Pride and Prejudice               | Elizabeth’s first visit to Pemberley                       | [1894 green and gilt Peacock edition](https://janeaustens.house/object/peacock-edition-of-pride-and-prejudice/)                                                                                             |
| Meditations                       | Cracks in a baked loaf in Book III                         | [Early green cloth binding](https://archive.org/details/aureliusthoughts00marcrich)                                                                                                                         |
| The Great Gatsby                  | The green light at the end of the dock                     | [1925 blue gouache jacket](https://rbsc.blogs.princeton.edu/2013/05/17/original-art-for-the-great-gatsby-dust-jacket-on-display/) and [green cloth boards](https://archive.org/details/greatgatsby00fitz_1) |
| Jane Eyre                         | The approach to Thornfield Hall                            | [Gilt moorland landscape on the 1911 binding](https://archive.org/details/janeeyreautobiog00bron)                                                                                                           |
| Beyond Good and Evil              | The Alpine setting of the closing poem, “From the Heights” | [Red cloth binding of the Zimmern edition](https://archive.org/details/beyondgoodevilpr00nie)                                                                                                               |

## Book cover thumbnails

For the first seven books the reel footer and recall card use published [Standard Ebooks](https://standardebooks.org/) covers. The local JPEGs use the publisher’s 242 × 363 previews. Standard Ebooks dedicates its contributions to the public domain under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). These covers identify the works. The reading text still follows the editions above, including Casaubon for _Meditations_.

- [The Adventures of Sherlock Holmes](https://standardebooks.org/ebooks/arthur-conan-doyle/the-adventures-of-sherlock-holmes)
- [The Prince](https://standardebooks.org/ebooks/niccolo-machiavelli/the-prince/w-k-marriott)
- [Pride and Prejudice](https://standardebooks.org/ebooks/jane-austen/pride-and-prejudice)
- [Meditations, George Long translation](https://standardebooks.org/ebooks/marcus-aurelius/meditations/george-long)
- [The Great Gatsby](https://standardebooks.org/ebooks/f-scott-fitzgerald/the-great-gatsby)
- [Jane Eyre](https://standardebooks.org/ebooks/charlotte-bronte/jane-eyre)
- [Beyond Good and Evil](https://standardebooks.org/ebooks/friedrich-nietzsche/beyond-good-and-evil/helen-zimmern)

## Additional editions

Each title links to the Project Gutenberg transcription used for the reading text. The last column identifies the separate visual reference shown in Discover and Recall. The covers come from Gutenberg previews or historic scans at the Internet Archive. Darwin’s _Expression_ uses a scanned title page. Each full-size scene is an original AI-generated illustration.

| Genre            | Source text                                                                                                        | Reading guide                                                                       | Illustration                         | Thumbnail                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------- |
| Business         | [The Art of Money Getting](https://www.gutenberg.org/ebooks/8581)                                                  | [Guide](../catalog/business/the-art-of-money-getting/analysis.md)                   | Showman holding a coin               | [Gutenberg](https://www.gutenberg.org/cache/epub/8581/pg8581.cover.medium.jpg)   |
| Business         | [The Principles of Scientific Management](https://www.gutenberg.org/ebooks/6435)                                   | [Guide](../catalog/business/the-principles-of-scientific-management/analysis.md)    | Stopwatch over the workshop          | [Scan](https://archive.org/details/cu31924085713331)                             |
| Business         | [The Wealth of Nations](https://www.gutenberg.org/ebooks/3300)                                                     | [Guide](../catalog/business/the-wealth-of-nations/analysis.md)                      | Wire drawn at the pin factory        | [Gutenberg](https://www.gutenberg.org/cache/epub/3300/pg3300.cover.medium.jpg)   |
| Fiction          | [Alice’s Adventures in Wonderland](https://www.gutenberg.org/ebooks/11)                                            | [Guide](../catalog/fiction/alices-adventures-in-wonderland/analysis.md)             | Rabbit checking his watch            | [Gutenberg](https://www.gutenberg.org/cache/epub/11/pg11.cover.medium.jpg)       |
| Fiction          | [The Time Machine](https://www.gutenberg.org/ebooks/35)                                                            | [Guide](../catalog/fiction/the-time-machine/analysis.md)                            | White sphinx above the Traveller     | [Gutenberg](https://www.gutenberg.org/cache/epub/35/pg35.cover.medium.jpg)       |
| Mystery          | [The Strange Case of Dr. Jekyll and Mr. Hyde](https://www.gutenberg.org/ebooks/43)                                 | [Guide](../catalog/mystery/strange-case-of-dr-jekyll-and-mr-hyde/analysis.md)       | An outsize shadow in a gaslit street | [Gutenberg](https://www.gutenberg.org/cache/epub/43/pg43.cover.medium.jpg)       |
| Mystery          | [The Hound of the Baskervilles](https://www.gutenberg.org/ebooks/2852)                                             | [Guide](../catalog/mystery/the-hound-of-the-baskervilles/analysis.md)               | Hound on the moor                    | [Gutenberg](https://www.gutenberg.org/cache/epub/2852/pg2852.cover.medium.jpg)   |
| Psychology       | [Talks to Teachers on Psychology and to Students on Some of Life’s Ideals](https://www.gutenberg.org/ebooks/16287) | [Guide](../catalog/psychology/talks-to-teachers/analysis.md)                        | School desk in morning light         | [Scan](https://archive.org/details/talkstoteacherso00jame)                       |
| Psychology       | [The Crowd](https://www.gutenberg.org/ebooks/445)                                                                  | [Guide](../catalog/psychology/the-crowd/analysis.md)                                | A face in a crowd                    | [Scan](https://archive.org/details/b29815642)                                    |
| Psychology       | [The Expression of the Emotions in Man and Animals](https://www.gutenberg.org/ebooks/1227)                         | [Guide](../catalog/psychology/the-expression-of-the-emotions/analysis.md)           | A terrier’s attentive posture        | [Scan](https://archive.org/details/expressionofemot00darw)                       |
| Romance          | [Persuasion](https://www.gutenberg.org/ebooks/105)                                                                 | [Guide](../catalog/romance/persuasion/analysis.md)                                  | Wentworth’s letter                   | [Gutenberg](https://www.gutenberg.org/cache/epub/105/pg105.cover.medium.jpg)     |
| Science          | [On the Origin of Species](https://www.gutenberg.org/ebooks/1228)                                                  | [Guide](../catalog/science/on-the-origin-of-species/analysis.md)                    | Finch with a seed-cracking beak      | [Gutenberg](https://www.gutenberg.org/cache/epub/1228/pg1228.cover.medium.jpg)   |
| Science          | [Side-Lights on Astronomy](https://www.gutenberg.org/ebooks/4065)                                                  | [Guide](../catalog/science/side-lights-on-astronomy/analysis.md)                    | Telescope under a crescent moon      | [Scan](https://archive.org/details/sidelightsonastr00newc)                       |
| Science          | [The Chemical History of a Candle](https://www.gutenberg.org/ebooks/14474)                                         | [Guide](../catalog/science/the-chemical-history-of-a-candle/analysis.md)            | Faraday examining a flame            | [Gutenberg](https://www.gutenberg.org/cache/epub/14474/pg14474.cover.medium.jpg) |
| Self-improvement | [As a Man Thinketh](https://www.gutenberg.org/ebooks/4507)                                                         | [Guide](../catalog/self-improvement/as-a-man-thinketh/analysis.md)                  | Seedling with exposed roots          | [Scan](https://archive.org/details/asmanthinketh00alle_2)                        |
| Self-improvement | [Autobiography of Benjamin Franklin](https://www.gutenberg.org/ebooks/20203)                                       | [Guide](../catalog/self-improvement/autobiography-of-benjamin-franklin/analysis.md) | Franklin at the printing press       | [Gutenberg](https://www.gutenberg.org/cache/epub/20203/pg20203.cover.medium.jpg) |
| Self-improvement | [How to Live on 24 Hours a Day](https://www.gutenberg.org/ebooks/2274)                                             | [Guide](../catalog/self-improvement/how-to-live-on-24-hours-a-day/analysis.md)      | Station clock above the commute      | [Scan](https://archive.org/details/howtoliveon24hou00benn_0)                     |

### Reading historical nonfiction

The cards distinguish an author's claims from the observations used to support them. Le Bon's accounts of crowds contain prejudice and unverified anecdotes. Read them as historical arguments. Taylor's workplace studies report management's perspective. The science cards follow the evidence available to their authors at publication. Faraday's lectures describe historical demonstrations and are intended for reading only.

## Second collection

The 241 new cards use the English texts linked below. The [published covers](catalog-covers.md) and original Discover illustrations ship with the web app. The reading editions omit illustrations. Historical claims, especially in psychology, reflect their authors’ views.

| Genre            | Text                                                                            | Cards | Guide                                                                           |
| ---------------- | ------------------------------------------------------------------------------- | ----: | ------------------------------------------------------------------------------- |
| Fiction          | [Frankenstein](https://www.gutenberg.org/ebooks/84)                             |    13 | [Guide](../catalog/fiction/frankenstein/analysis.md)                            |
| Fiction          | [The Invisible Man](https://www.gutenberg.org/ebooks/5230)                      |    11 | [Guide](../catalog/fiction/the-invisible-man/analysis.md)                       |
| Fiction          | [The Hungry Stones and Other Stories](https://www.gutenberg.org/ebooks/2518)    |    10 | [Guide](../catalog/fiction/the-hungry-stones-and-other-stories/analysis.md)     |
| Mystery          | [The Moonstone](https://www.gutenberg.org/ebooks/155)                           |    12 | [Guide](../catalog/mystery/the-moonstone/analysis.md)                           |
| Mystery          | [The Mystery of the Yellow Room](https://www.gutenberg.org/ebooks/1685)         |     8 | [Guide](../catalog/mystery/the-mystery-of-the-yellow-room/analysis.md)          |
| Mystery          | [The Red House Mystery](https://www.gutenberg.org/ebooks/1872)                  |    10 | [Guide](../catalog/mystery/the-red-house-mystery/analysis.md)                   |
| Romance          | [The Home and the World](https://www.gutenberg.org/ebooks/7166)                 |    11 | [Guide](../catalog/romance/the-home-and-the-world/analysis.md)                  |
| Romance          | [Far from the Madding Crowd](https://www.gutenberg.org/ebooks/107)              |    10 | [Guide](../catalog/romance/far-from-the-madding-crowd/analysis.md)              |
| Romance          | [Daddy-Long-Legs](https://www.gutenberg.org/ebooks/157)                         |    11 | [Guide](../catalog/romance/daddy-long-legs/analysis.md)                         |
| Philosophy       | [The Dhammapada](https://www.gutenberg.org/ebooks/2017)                         |    11 | [Guide](../catalog/philosophy/the-dhammapada/analysis.md)                       |
| Philosophy       | [On Liberty](https://www.gutenberg.org/ebooks/34901)                            |    10 | [Guide](../catalog/philosophy/on-liberty/analysis.md)                           |
| Philosophy       | [Apology](https://www.gutenberg.org/ebooks/1656)                                |    10 | [Guide](../catalog/philosophy/apology/analysis.md)                              |
| Psychology       | [Dream Psychology](https://www.gutenberg.org/ebooks/15489)                      |     8 | [Guide](../catalog/psychology/dream-psychology/analysis.md)                     |
| Psychology       | [How We Think](https://www.gutenberg.org/ebooks/37423)                          |     9 | [Guide](../catalog/psychology/how-we-think/analysis.md)                         |
| Psychology       | [Psychology and Industrial Efficiency](https://www.gutenberg.org/ebooks/15154)  |     7 | [Guide](../catalog/psychology/psychology-and-industrial-efficiency/analysis.md) |
| Self-Improvement | [The Human Machine](https://www.gutenberg.org/ebooks/12811)                     |     8 | [Guide](../catalog/self-improvement/the-human-machine/analysis.md)              |
| Self-Improvement | [Self-Help](https://www.gutenberg.org/ebooks/935)                               |     9 | [Guide](../catalog/self-improvement/self-help/analysis.md)                      |
| Self-Improvement | [Up from Slavery](https://www.gutenberg.org/ebooks/2376)                        |    11 | [Guide](../catalog/self-improvement/up-from-slavery/analysis.md)                |
| Business         | [The Art of War](https://www.gutenberg.org/ebooks/132)                          |    12 | [Guide](../catalog/business/the-art-of-war/analysis.md)                         |
| Business         | [My Life and Work](https://www.gutenberg.org/ebooks/7213)                       |    10 | [Guide](../catalog/business/my-life-and-work/analysis.md)                       |
| Business         | [Lombard Street](https://www.gutenberg.org/ebooks/4359)                         |     8 | [Guide](../catalog/business/lombard-street/analysis.md)                         |
| Science          | [The Voyage of the Beagle](https://www.gutenberg.org/ebooks/944)                |    13 | [Guide](../catalog/science/the-voyage-of-the-beagle/analysis.md)                |
| Science          | [Response in the Living and Non-Living](https://www.gutenberg.org/ebooks/18986) |     9 | [Guide](../catalog/science/response-in-the-living-and-non-living/analysis.md)   |
| Science          | [The Life of the Spider](https://www.gutenberg.org/ebooks/1887)                 |    10 | [Guide](../catalog/science/the-life-of-the-spider/analysis.md)                  |
