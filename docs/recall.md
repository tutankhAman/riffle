# Recall in Discover

After you finish a passage, the next question becomes eligible after 30 seconds. Scroll to the next card to answer. Scrolling past the question defers it until another visit. Choose Skip to dismiss it. Each question uses the published book cover and links back to its source after feedback.

A correct response returns after a week. A partial or uncertain response returns in a day. A contradiction returns in ten minutes. Skip retires the question. The profile counts the latest result for each idea. Sync rejects older replays.

Dictate starts speech recognition only on request in supported browsers. The browser may send audio to its speech service. Riffle receives no microphone audio. You can edit the transcript before submitting or type with microphone access blocked.

The web reader sends a reflection only when the reader submits it. Skip and cancel make no assessment request. The client determines which ideas are due and uses the reviewed answer for self-review.

## API contract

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

A separate opt-in smoke test sent a public Austen excerpt and two synthetic correct answers to Prism in English and Hindi. Both returned success. Together the ledger recorded 2,290 micro-INR including margin. This checks integration only. The local trial allocates up to ₹4 to Prism, ₹45 to narration and ₹1 to previous 105B usage. All three reservations count against the ₹50 Sarvam test allowance.
