# Riffle infrastructure

Server-only Bun adapters. No runtime dependencies. Run `bun test src` locally. Tests use temporary directories, an in-memory object client and mocked HTTP.

## Objects

Both stores implement `get(key)`, `put(key, bytes, contentType)` and `remove(key)`. A missing object reads as `null`. Removing it succeeds. Other failures reject without exposing provider messages. Whole objects are capped at 64 MiB. Use slash-separated ASCII letters, digits, underscores, hyphens and non-leading dots in keys. The full R2 key including prefix must fit 1,024 bytes.

- `new LocalStore(root)` uses a dedicated owner-only POSIX directory (created with mode 0700), flat opaque filenames and atomic replacement. Supply a trusted path outside the web root with trusted parent directories. Files store bytes only.
- `new R2Store({ accountId, bucket, accessKeyId, secretAccessKey, prefix })` uses Bun's [S3 client](https://bun.com/docs/runtime/s3). The prefix defaults to `private`. Use bucket-scoped credentials, a private bucket with public access disabled and per-owner key namespaces. A prefix alone provides no access control. Use a separate bucket for approved public assets. Keep deployment environments separate.

## Jobs

Construct `new CloudflareQueue({ accountId, queueId, token })` with Cloudflare account and queue IDs (32 hexadecimal characters). Configure an HTTP pull consumer, bounded retries and a dead-letter queue. Use a token scoped to the queue account. Pull consumers require read and write permissions.

1. Publish an outbox reference with `await queue.publish(jobId)`. Mark the row sent only after success. IDs are 1–128 ASCII characters beginning with a letter or digit, with underscores, hyphens and colons also allowed thereafter. The wire format is a text message containing JSON `{"version":1,"jobId":"job_23"}`. Keep personal information out of IDs.
2. Call `await queue.pull({ batchSize: 1, visibilityTimeoutMs: 120000 })`. These defaults can be omitted. A short poll returns an array of `{ jobId, attempts, leaseId }`. Back off when empty. Allow enough visibility time for the whole batch including durable commits. The adapter accepts 1–100 messages and 1 second to 12 hours.
3. Claim the database lease and check job version, authorization and budget before work. After a durable commit or a verified completed duplicate, call `await queue.ack(leaseId)`. For transient failures call `await queue.retry(leaseId, delaySeconds)` with bounded backoff up to 86,400 seconds. Record terminal failures durably before settling. Treat lease IDs as secrets.
4. HTTP calls time out after 15 seconds and reject responses above 1 MiB. Malformed pulls leave the batch unacknowledged for redelivery. Use single-message pulls to isolate malformed messages. An ambiguous request failure can still mean the service accepted the operation. Reconcile outbox rows and expired database leases idempotently.

See Cloudflare's [HTTP publisher](https://developers.cloudflare.com/queues/examples/publish-to-a-queue-via-http/), [pull consumer](https://developers.cloudflare.com/queues/configuration/pull-consumers/), [acknowledgment response](https://developers.cloudflare.com/api/queues/messages/methods/ack/) and [limits](https://developers.cloudflare.com/queues/platform/limits/).
