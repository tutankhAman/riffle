# Recall in Discover

After you finish a passage, the next question becomes eligible after 30 seconds. Scroll to the next card to answer. Scrolling past the question defers it until another visit. Choose Later to leave it due for another visit. Choose Dismiss to retire it. Each question uses the published book cover and links back to its source after feedback.

A correct response returns after a week. A partial or uncertain response returns in a day. A contradiction returns in ten minutes. The profile counts the latest result for each idea. Sync rejects older replays.

Every recall card has a **Dictate** button inside the answer field. As the browser recognizes speech, provisional words appear after the existing draft. Corrections replace those words in place. Cancel restores the original draft. Guests and local readers without a transcription service can dictate using the browser’s speech recognition in their Discover language. The browser may send audio to its speech service. Riffle does not receive that recording. Without speech recognition, tapping Dictate focuses the field so the reader can use the keyboard microphone or type.

Signed-in readers on the hosted site can choose Dictate to start recording. When the browser makes an installed speech pack available to Riffle, it previews words locally from the same microphone track. Riffle does not install language packs automatically. Without local recognition, the transcript appears after recording. Stop or the 28-second timer sends the clip through Riffle to [Sarvam Saaras v4](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api) for automatic language detection and transcription. Cancel during recording discards the clip. Cancel during transcription discards the result but cannot recall audio already sent. Riffle keeps neither audio nor transcripts in storage. Review and edit the draft before submitting, or type without using the microphone.

On a due _Pride and Prejudice_ question, **Talk it through** lets the reader hear the question in English or Hindi, draft an answer and ask for one more prompt. **Use draft** returns the editable text to the card. A live agent that gives a hint makes the conversation practice only. Practice never adds an attempt.

The web reader sends a reflection only when the reader submits it. Later, Dismiss and cancel make no assessment request. The client determines which ideas are due and uses the reviewed answer for self-review.

## API contract

`POST /v1/recall/transcribe` requires a session and the configured origin. It accepts a raw WebM, MP4 or Ogg audio body up to 1 MiB and returns a non-cacheable JSON object with a `transcript` string. Each API instance allows ten attempts per reader per minute. The hosted usage table counts Saaras requests and uploaded bytes. Local paid transcription requires the server key and an explicit reading budget. CI keeps paid calls disabled.

`POST /v1/recall` requires the configured web origin and a JSON body with an idea ID and a nonblank answer of at most 2,000 characters. For example, a request body can be

```json
{
	"idea": "pride-and-prejudice-v1-1",
	"answer": "A possible husband for one of their daughters."
}
```

The API resolves the prompt, reference answer and supporting segment from the published edition. It verifies publication and distribution, excerpt, translation and applicable full-text rights. A second access check precedes delivery of an assessed result. Invalid input returns 400, a foreign or missing origin returns 403 and unavailable source material returns 404.

HTTP 200 contains just `{"outcome":"success"}`, `{"outcome":"partial"}`, `{"outcome":"incorrect"}` or `{"outcome":"uncertain"}`. A confident contradiction can yield an incorrect result. On an uncertain response the reader checks for an exact reference match, ignoring case, spaces and terminal punctuation. Otherwise it offers self-review. Self-ratings and skips stay outside assessed statistics. Provider downtime, exhausted budgets, low confidence and disabled assessment all use this path. No additional explanation call is made.

For compatibility with older clients, stored attempts and sync events represent an incorrect answer as `partial` with an extra `incorrect: true` flag. Both outcomes count as assessed and unsuccessful. Older clients may drop the flag when saving, but can still read the library.

## Deployment

Live assessment is off by default. Set these values only in a private API process authorized for external assessment.

| Variable                 | Behavior                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `RIFFLE_PRISM_ENABLED`   | Only the literal `true` enables the adapter. A nonempty `CI` disables live requests.                            |
| `RIFFLE_PRISM_LIMIT_INR` | Cumulative ceiling in rupees, up to six fractional digits. Missing, zero and malformed values disable spending. |
| `SARVAM_API_KEY`         | Server-side subscription key. Keep it out of browser bundles and logs.                                          |

Use a single API host with a persistent, private working directory. All local processes must share the same `.riffle/prism.sqlite` file and ceiling. Each separate file allows a separate budget. Never reset the ledger to restart the API. A multi-host deployment needs shared transactional accounting before enabling Prism.

The adapter sends one choice question with the authorized segment, prompt, reviewed answer and submitted text to [Sarvam Decisions](https://docs.sarvam.ai/api-reference/decisions/systemone). The app does not persist or log submitted answers. Disable request-body logging at proxies and observability tools as well. The SQLite ledger records only a sequence number, time, reserved or settled amount and token count.

The [Prism model guide](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism) limits one question to 32,768 tokens. At [₹4 per million input tokens](https://docs.sarvam.ai/api/getting-started/pricing), the local accounting policy adds 25% headroom and reserves 163,840 micro-rupees (₹0.163840) atomically before dispatch. A valid Prism usage receipt settles at five micro-rupees per input token. Missing receipts, timeouts and ambiguous failures retain the full reservation. Recheck pricing before enabling live use.

The application allows ten attempts per direct network peer per minute. Peers behind the same reverse proxy share this limit. Peer counts live in memory and reset each minute. The shared ledger also caps calls at [120 per minute](https://docs.sarvam.ai/api/getting-started/rate-limits). The adapter limits a request to 30,000 UTF-8 bytes, limits a response to 16 KiB, refuses redirects and waits eight seconds without retries. It requires a coherent probability distribution, a winning probability of at least 0.75 and confidence of at least 0.60. These thresholds are product defaults and require evaluation before interpreting results as calibrated measures of learning.

## Verification

Run `bun test packages/ai/src/prism.test.ts` for simulated provider responses and competing SQLite connections. Run `bun test apps/api/catalog/recall.test.ts` against a migrated, seeded `_test` database for privacy, source resolution and withdrawal checks. Both suites use fixtures.

A separate opt-in smoke test sent a public Austen excerpt and two synthetic correct answers to Prism in English and Hindi. Both returned success. Together the ledger recorded 2,290 micro-INR including margin. This checks integration only. The original local trial allocated up to ₹4 to Prism, ₹45 to narration and ₹1 to previous 105B usage. All local services, including the newer reading tools, share the configured cumulative ceiling.
