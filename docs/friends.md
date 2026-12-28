# Friends

The live app shows **Friends** in the desktop sidebar and under **Profile** on phones. Guests can log in or create an account. Opening an invitation before login returns the recipient to the invitation afterward without automatically accepting it.

## Read with a friend

1. Open **Friends → People**. Browse **Suggested readers** or enter an exact @username. Search also filters people you know and suggestions already loaded. Select a name to preview the reader, or use **Add** directly.
2. Send a request and have the other reader accept. Alternatively, choose **Invite** and share the private link or QR code. The first acceptance uses up the link. **Replace link** invalidates it immediately.
3. Choose a reader to see days read, compare streaks, cheer them on and set a shared goal. Either person can update the target. A shared day counts when both people read.
4. **Leaderboard** awards one point per reading day from Monday through Sunday. A tie shares a rank. Check the previous week or opt out in **People → Sharing & privacy**.
5. Log time spent reading outside Riffle with **Log reading**. Editing replaces today’s manual entry. The server combines this with synced activity from published catalog books. These manual entries belong to Friends and do not modify the library.

## Privacy and updates

Use the pencil on **Profile** to change your display name, photo and @username together. Usernames are unique, case-insensitive and 3–30 characters long. Begin with a letter or digit and use letters, digits, periods, underscores or hyphens. Changing a username leaves friendships and invitations intact. The previous username becomes available to others.

**Show me in suggested readers** is off by default. Enabling it shares your name, username, illustrated avatar and mutual friend count with other signed-in readers. People who know your exact username can still find you when suggestions are off. The list prioritizes mutual friends and fills the remaining slots from a different starting point for each reader. It excludes pending requests, existing friends and blocks in either direction. The service fetches eight readers per page without loading reading histories or private photos.

Only accepted friends can see each other’s reading days and streaks. Book titles, genres, completed books and reading minutes start private. Reminders require opt-in, an unmet goal and a recipient who has not yet read that day. Cheers and reminders appear inside Friends. No push notifications or email are sent. Blocking removes the relationship, hides search and invitation results and prevents reconnecting. Unblocking does not restore a relationship.

The server checks the signed-in session and matching account header on every request, checks the origin on writes and returns a filtered journal after each mutation. The client refreshes when Friends opens, on focus or reconnect and every 30 seconds while visible. Requests that fail are not queued for offline replay.

## Running and testing

Use `bun run local` for the integrated local site. For a hosted release, apply `0015_friends` and `0017_friend_discovery` through the normal database migration process before serving the updated API and the `bun run build:site` bundle. The app uses the existing PostgreSQL instance. The API uses `GET` and `POST /v1/me/friends`, plus read-only `/suggestions`, `/search` and `/invite/:code` paths beneath it. Set `VITE_RIFFLE_FRIENDS=off` at build time to hide the navigation and UI.

Run `bun test apps/web/src/friends apps/api/src/friends.test.ts apps/web/src/navigation.test.ts` for unit tests. On an isolated, migrated and seeded database ending in `_test`, run `bun test apps/api/integration/friends.test.ts` and `bun run e2e -c live.config.ts friends.spec.ts`. The browser tests use separate signed-in accounts.

## Offline demo

Run `bun run dev`, then open **Friends** in the sidebar or through Profile. The app uses a fictional week of September 14–20, 2026. Today is Saturday the 19th. **Reset demo** at the foot of the journal returns to the original nine friends, two requests and three stamps.

### Replay the walkthrough

1. Open **Friends** → **Overview**. Each check marks a reading day. Use the arrows to switch between shared goals with Mira and Noah.
2. Select _Persuasion_ to see Mira's 18-day streak and bookshelf. **Together** highlights dates when both readers read. Select **Cheer** to earn a stamp.
3. Open **Shared goal** → **Log reading**, keep 15 minutes and select **Save reading**. Mira has already read on Saturday. The pair reaches five shared days and a three-day shared streak. Editing the entry changes Saturday's total.
4. Open **Stamps with Mira**. Select **On target** for its requirements. Earned stamps stay in the album even if you undo the action.
5. **Leaderboard** gives one point per day with reading activity. You and Noah now share second place. **Last week** shows the previous Monday through Sunday. Ties share a rank and the next rank skips the tied places.
6. In **People**, accept Arjun's request. Search for `@maya` to send or cancel a request. A friend's menu lets you remove or block them. Blocked readers cannot use their profile or invitation links. Unblocking leaves the friendship disconnected.
7. Open **Preview my profile**. **Manage sharing** lets you change book visibility, reading time, leaderboard participation and incoming reminders. Titles and time start private. Sharing books includes genres and finished books.
8. **Invite** displays a QR code and a copyable link. Choose **Preview** and accept as Sam Lee to add one referral and collect the final stamp. The link uses the current origin, so a second device needs access to the same host. Each browser has its own sample data.
9. In Noah's shared goal, send a reminder and change the target to four days. Existing shared days count. Earlier missed days can limit what is still achievable this week.

The fixture build and explicit `VITE_RIFFLE_FRIENDS=demo` builds keep changes in `riffle:friends:preview:v1` in the current browser. No demo account, request or reading log transfers to the server. Run `bun run e2e friends.spec.ts` to test the sample walkthrough on desktop and phone.
