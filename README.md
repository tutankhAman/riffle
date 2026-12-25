# Riffle

Discover a short story, open the passage and switch between English and Hindi. This web foundation uses a local sample catalog. Saves and preferences reset on reload. No credentials or remote content services are needed.

## Local development

Install Bun 1.5.0 (pinned in .bun-version) and Node 22.13+ for Vite and Playwright. Run these commands at the repository root.

```sh
bun install --frozen-lockfile
bunx lefthook install
bun run dev
```

Open the local URL printed by Vite. Use Up and Down to move between stories, Right to read and Escape to return. The bookmark adds an idea to Library. Preferences changes the reading size and preferred text language.

## Verification

```sh
bun run verify
cd apps/web
bunx playwright install chromium
cd ../..
bun run e2e
```

The first command runs Biome formatting checks, Bun lint, Bun type checks, Bun Test and the Vite production build through the workspace scripts. Lefthook checks staged source files before each commit. Playwright runs locally on port 4173 with desktop and touch viewports. Screenshots land in apps/web/test-results. Build output goes to apps/web/dist.

## Structure and fixtures

- [Web](apps/web/src) contains the app shell, hash navigation, feed and reader. Hash links work on a static host at the domain root.
- [Catalog](apps/web/src/fixtures/catalog.ts) provides a fresh guest, a returning reader and a final-page scenario. Browser sessions start as guests. The test scenarios use the same operations without special URLs.
- [Requirements](context/PRD.md), [architecture](context/ARCHITECTURE.md) and [delivery plan](context/IMPLEMENTATION_PLAN.md) describe the intended release and remaining work.

The crow story is a new English retelling of the traditional Aesop fable with a Hindi translation. The tide story is original fiction available as an excerpt. Both SVG illustrations were made for this sample. The English hook is an offline synthetic fixture rendered with meSpeak 2.0.2, US English at speed 145. No provider is called during playback. Fontsource packages supply DM Sans, Newsreader and Noto Serif Devanagari under the SIL Open Font License. Lucide supplies the interface icons.
