# Reader media migration and performance

The live riffle-art Worker serves 96 images and 104 public speech recordings. R2 already had 48 of the images. The upload added 48 images, 62 questions, 40 comparisons and two previews. The private bucket still requires authorization. The Worker accepts only published keys. No reader uploads or private recordings were migrated.

The reader loads a 400 px local WebP first. A high-density screen can request the full illustration after the card stays active for 350 ms. The image changes only after successful decoding. This keeps the first card usable during a media outage. The times below measure the initial illustration. They exclude delivery of the optional full-resolution upgrade.

## Updated benchmark

The first column reproduces the [earlier Discover report](discover-recommendations.md). The two new columns compare local production builds of the same branch on Bun 1.5.0, immediately before migration and after removing originals. Chromium 161 used 390 × 844 and 1440 × 900 viewports on the same computer with a local API and isolated PostgreSQL database. The cold profile used 60 ms latency, 9 Mbps down and 1.5 Mbps up. The database was already running. These results do not predict hosted cold starts or real phone CPU speeds.

| Metric                                         | Earlier optimized | Before migration |  After cleanup |
| ---------------------------------------------- | ----------------: | ---------------: | -------------: |
| Phone cold usable, 7 alternating pairs, median |            364 ms |           371 ms |         362 ms |
| Desktop cold usable, 5 trials, median          |          356.5 ms |         349.5 ms |       345.9 ms |
| Startup JS transfer                            |         128,081 B |        126,161 B |      124,930 B |
| Cold directory                                 |          20,026 B |         18,848 B |       18,848 B |
| Revalidated directory                          |             300 B |            300 B |          300 B |
| Phone return, median                           |            252 ms |           273 ms |         252 ms |
| Desktop return, median                         |            237 ms |           237 ms |         231 ms |
| Phone first image decoded, median              |            490 ms |           486 ms |         466 ms |
| Desktop first image decoded, median            |            469 ms |           467 ms |         465 ms |
| Phone Next to paint, p50 / p95                 |    33.3 / 34.3 ms |   33.3 / 33.7 ms | 33.3 / 34.1 ms |
| Phone offline drag release, one sample         |           33.3 ms |          33.4 ms |        40.7 ms |
| Desktop offline drag release, one sample       |             47 ms |          33.2 ms |          36 ms |
| Phone heap after 150 steps and GC              |           4.7 MiB |          4.7 MiB |        4.7 MiB |
| Desktop heap after 150 steps and GC            |           4.6 MiB |          5.1 MiB |        5.1 MiB |
| Phone local continuation, p50 / p95            |      16.3 / 58 ms |   16.8 / 20.6 ms | 15.8 / 18.8 ms |
| Desktop local continuation, p95                |           32.4 ms |          33.1 ms |        32.7 ms |

The seven paired cold phone runs ranged from 356–377 ms before and 353–378 ms after. A separate five-run phone sample moved from 355.3 to 360.1 ms. Small differences depend on the run. The slowest post-cleanup first image in five fresh pairs per viewport decoded by 472 ms. The phone return median exceeded the 250 ms aspiration by 2 ms. Both 150-step traces showed 151 unique links, three mounted slides, zero waits, zero errors and zero missed frames at 60 Hz.

Two complete Fiction-only API walks per build each reached 961 distinct cards in 65 pages. Local continuation p95 was 12.23–12.31 ms before and 12.82–13.17 ms after. Median page sizes were 4,420–4,422 B before and 4,419–4,426 B after.

The previous ranker and current ranker still returned identical results for all 88 seeded inputs. The repeated timing comparison below uses the upper middle observation for each sample. These measurements compare ranking implementations independently of media delivery.

| Candidates | Trials | Previous ranker | Current ranker |
| ---------: | -----: | --------------: | -------------: |
|        961 |     40 |         0.61 ms |        0.30 ms |
|      9,610 |     40 |         2.73 ms |        1.62 ms |
|     96,100 |      8 |        29.48 ms |       16.16 ms |

## Verification and release

Before cleanup, SHA-256 checks covered every original, full public responses and audio range requests. Browser checks decoded all images, played and sought through all clips, and exercised missing recordings. The integrated build was byte-identical before and after deleting the originals. All 20 selected Chromium checks and four performance checks passed again after cleanup. Removing 200 originals and 36 unreferenced documentation images while retaining 48 thumbnails freed 25,037,518 bytes in the working tree. This includes previously untracked files. Historical documentation images remain in Git history.

The deployed media Worker version is `76f3fcde-f7fc-4819-aa69-43958a37c10a`. Its predecessor was `f15b4a9a-23fa-46e7-aca6-3a29408cdc33`. The website was tested locally. Follow [media publishing](../deploy/README.md#publish-reader-media) and [benchmark reproduction](discover-recommendations.md#reproduction-and-monitoring) for future releases.
