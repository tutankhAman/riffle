# Accounts and synchronized reading

## Local setup

Use the root Bun and Node versions in the [README](../README.md). Install Chromium with `(cd apps/web && bunx playwright install chromium)`. Use a new PostgreSQL 18 database for local work, or an isolated Neon branch. The database must support multiranges. Use separate test credentials and a database name ending in `_test` for integration checks.

For a temporary local database in a POSIX shell, run these commands in a dedicated API terminal. The container uses a temporary filesystem. Stopping it destroys its contents.

```sh
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
docker run --rm -d --name riffle-local --tmpfs /var/lib/postgresql -e POSTGRES_PASSWORD -e POSTGRES_DB=riffle_test -p 127.0.0.1:55432:5432 postgres:18
export DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:55432/riffle_test"
export DIRECT_DATABASE_URL="$DATABASE_URL"
export BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
export PUBLIC_ORIGIN=http://127.0.0.1:5173
until docker exec riffle-local pg_isready -U postgres -d riffle_test; do sleep 1; done
bun run db:migrate
bun run db:seed
bun run integration
bun run api
```

In a separate web terminal with no database credentials, run `VITE_RIFFLE_LIVE=true bun run dev --host 127.0.0.1 --strictPort`. Open the public origin and use Profile to create a test account. The dev server proxies /api and /v1 to port 3000. Integration tests launch their own servers on ports 3000 and 4175, so stop the development servers before rerunning. Stop the disposable database with `docker stop riffle-local` when finished.

## Private environment file

Bun reads the repository root `.env` for server commands. Copy [the template](../.env.example) only when no local file exists. Restrict access to the file owner and never put private values in Vite configuration. Use a different secret per environment. Shell exports override file entries, so set both database URIs when switching targets. The provider settings reserve names for the upcoming pipeline. No provider requests run during migration, seeding, authentication or sync.

## Hosted configuration

Supply DATABASE_URL as the Neon pooled PostgreSQL URI, DIRECT_DATABASE_URL as the direct migration URI and a private, stable BETTER_AUTH_SECRET of at least 32 random bytes via server secrets. Require TLS on remote URIs. Set PUBLIC_ORIGIN to the exact HTTPS site origin without a trailing slash. Route /api and /v1 through the same origin to the Bun process. Preserve Origin, Cookie and Set-Cookie. Never cache account responses. Build the web client with `VITE_RIFFLE_LIVE=true bun run build`. No public deployment or hosted migration is performed by these steps.

Review [the migrations](../packages/db/migrations) on an isolated branch before promotion. Back up the target first. Apply migrations once with a direct connection. The seed inserts five public sample editions and nine ideas, preserving existing versions, publication flags and reader state. It makes no generation requests. To roll back the UI, return to the default build and stop the API. Keep the database intact for recovery. Restore a backup to a separate database if a schema rollback is necessary.

## Data handling and verification

Email registration at `POST /api/auth/sign-up/email` requires `name`, `email`, `password` and `confirmPassword`. The [shared sign-up schema](../packages/auth/src/signup.ts) trims the name and rejects blank names. Passwords must match exactly, including spaces. The API discards the confirmation before Better Auth creates the user. The name uses the existing `users.name` column and is available on the session. Login still takes only email and password.

The API derives identity from Better Auth. The owner field rejects writes queued for a different session. Event IDs are scoped per reader, and updates lock the reader projection until commit. Old epochs cannot restore erased history. A single-book deletion conservatively advances the entire reader epoch, invalidating other devices’ older pending activity. The queue batches up to 100 events. Changes to likes, saves and preferences require an explicit choice on conflict. Active intervals are unioned by reader, book and local day. Guest imports retain daily totals, so overlapping imported days use the larger total.

The integration tests use generated addresses and passwords. They cover cookie renewal, revocation, cross-account denial, merge replay, malformed batches, concurrent duplicate IDs, time overlap, denial of unavailable text, history deletion, offline edits, a second browser resuming the selected paragraph and account deletion. The account captures in [visuals/sync](visuals/sync) mask generated addresses. The local and isolated Neon checks used PostgreSQL 18. The hosted preview ran in Singapore with a 0.25 CU ceiling. The web browser accessed a local proxy and a local Bun API. Release latency, email delivery and deployment remain unverified.

The API verifies each requested sample edition before the web reader displays it. The public sample text remains in the fixture bundle. Only publish material permitted for that distribution. The small catalog uses a single owner projection and the event endpoint for desired preference, like and save state. The release catalog and recommendation service require their own pagination and load checks.

## Clearing guest history across tabs

When a guest removes history or merges it into an account, other open guest tabs on the same origin return to Profile and reload the remaining guest data. This stops ongoing passage timers. The notification carries no reader data. A tab that missed it must match the current IndexedDB generation before saving guest data or a resume position. A stale write is rejected and the tab reloads the current guest snapshot. Reapply any interrupted preference edit after the reload.

The [library tests](../apps/web/e2e/library.spec.ts) cover both live notifications and a tab isolated from broadcasts. The [account tests](../apps/web/integration/sync.spec.ts) verify that a second guest tab loses the merged history and that newer guest edits survive a conflicting merge.

## Personalizing a new account

After registration, setup offers to move a nonempty guest library. The checkbox starts unchecked. Continuing without it or skipping leaves the guest library separate. Profile photos save immediately. Genres, Discover language and text size, and the preferred narration language sync with the existing taste event. Reading themes use the reader’s device settings for the current screen size.

For imported books, the narration language sets the initial choice in the consent panel. Pick the language of the actual text. Bulbul reads that text aloud without translating it. The locale forms part of the audio cache key. Existing English and Hindi Discover cards and English catalog editions keep their source languages.

## Private profile photos

The browser accepts JPG, PNG and WebP files up to 5 MB. It center-crops the photo and submits a 384 × 384 JPEG to `/v1/me/photo`. The API accepts at most 256 KiB, checks the owner, decodes and re-encodes the image, and stores one object at `private/profiles/<account ID>/avatar.jpg`. Changing the photo replaces the object. Removing it or deleting the account removes the object. The nullable `users.image` field stores a versioned, same-origin URL that requires the owner’s session.

Production uses the existing private R2 Worker via `GATEWAY_KEY`. A standalone Bun server can use the private R2 credentials with `RIFFLE_CLOUD=enabled`. The local development and test fallback uses `.riffle/profiles`. No photo bytes go into Postgres.
