# Catalog and recommendations

The [published directory](https://riffle.aamn.dev/v1/directory) contains 48 classics across eight genres and 961 ideas. Each idea has an English and Hindi introduction. The book text remains the reference for quotations, translations and recall.

## Catalog files

The first install downloads a versioned archive from Cloudflare R2. The [restore script](../scripts/catalog-sync.ts) checks its SHA-256 digest against [the release pin](../catalog.lock.json) before replacing the local cache. Subsequent runs can reuse the verified archive offline.

Each book has an `edition.json` containing source information, ordered text blocks and ideas, plus an `analysis.md` reading guide. The English transcriptions come from Project Gutenberg. The [publication code](../packages/db/src/prepared.ts) validates the editions and writes source segments, ideas and quotation spans to PostgreSQL. The app bundles small editorial and recommendation indexes during the build. Serving a feed page does not require downloading the archive.

Run `bun run catalog:report` to validate the restored editions and inspect counts without a database. See [deployment](../deploy/README.md#publish-a-catalog-release) for release steps and [cover credits](../apps/web/CREDITS.md) for artwork sources.

## What changes a recommendation

Choose **Profile → Edit interests → Science and curiosity**. Most cards will come from science, with space for other topics. Like a book to influence title selection. Save an idea to revisit that specific passage.

The [ranker](../packages/core/src/ranking.ts) classifies candidates and tracks how much of each group it has already shown. These are target shares when all groups have enough candidates.

| Reading history | Active books | Selected interests | Related ideas | Exploration | Recall |
| --------------- | -----------: | -----------------: | ------------: | ----------: | -----: |
| New reader      |           0% |                80% |           10% |         10% |     0% |
| Active books    |          50% |                25% |           10% |         10% |     5% |

The ranker redistributes unused slots. It can return several different ideas from a favorite book on one page. It rotates titles when alternatives exist and gives recent activity more weight. Implicit signals lose half their weight every 14 days.

## Three ways to choose what comes next

- **Discover** uses [feed sessions](../apps/api/src/feed.ts) to keep page retries stable. A language change can show a different introduction for an idea without making it a new idea.
- **Book Mode** follows the author’s text in source order.
- **For you** builds a [reading plan](../apps/web/src/for-you/plan.ts) from progress, saved ideas and reviewed connections. It can explain why it picked a particular book.

Run `bun test packages/core/src/ranking.test.ts` to check allocation, title rotation and repeat avoidance. The [feed integration tests](../apps/api/catalog/feed.test.ts) also cover pagination and withdrawn editions on a disposable database.
