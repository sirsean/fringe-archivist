# Fringe Archivist

Fringe Archivist is a Discord project archaeology pipeline. It syncs Discord history into SQLite, builds analysis units, ranks likely projects, extracts structured project candidates, generates review artifacts, and can export review records into Notion.

The system is designed to be rerunnable and provenance-heavy. Every review record is grounded in concrete Discord evidence rather than free-form summaries.

The planning document for the project lives in [discord_project_archaeology_plan.md](./discord_project_archaeology_plan.md).

## What It Does

- Syncs guild metadata, channels, threads, authors, messages, links, and attachments from Discord
- Stores normalized records locally in SQLite
- Builds bounded analysis units from Discord activity
- Scores units for project-likeness with deterministic heuristics
- Extracts structured project candidates with schema-validated model output
- Generates Markdown, JSON, CSV, and merge-suggestion review artifacts
- Serves a local reviewer UI for triage and approval/rejection
- Exports projects into a Notion database, including uploaded image attachments on project pages

## Stack

- Node.js 22+
- JavaScript ES modules
- SQLite via `better-sqlite3`
- `discord.js`
- Vitest
- React + Vite reviewer UI
- Optional OpenAI-backed extraction and image triage
- Optional Notion export

## Repository Layout

```text
src/
  analysis/
  cli/
  config/
  db/
  discord/
  export/
    markdown/
    notion/
  ingest/
  normalize/
  review/
scripts/
reviewer/
var/
```

## Requirements

- Node.js `>=22`
- A Discord bot token with access to the target guild
- A Discord guild id
- For model-backed extraction and image scoring: an OpenAI API key
- For Notion export: a Notion internal integration with edit access to the target page

## Setup

```bash
npm install
cp .env.example .env
```

Minimum useful `.env` values:

```env
DISCORD_BOT_TOKEN=...
DISCORD_GUILD_ID=...
DATABASE_URL=./var/fringe-archivist.sqlite
ATTACHMENTS_DIR=./var/attachments
MODEL_PROVIDER=openai
EMBEDDING_MODEL=text-embedding-3-small
EXTRACTION_MODEL=gpt-5-mini
VISION_MODEL=gpt-5-mini
OPENAI_API_KEY=...
```

Optional Notion export settings:

```env
NOTION_TOKEN=...
NOTION_PARENT_PAGE_ID=...
NOTION_DATABASE_ID=
ENABLE_NOTION_EXPORT=false
```

Then validate the environment:

```bash
npm run doctor
```

## Pipeline Stages

The pipeline is intentionally broken into restart-safe stages:

1. `sync:guild`
2. `attachments:fetch`
3. `attachments:score`
4. `analyze:build-units`
5. `analyze:rank`
6. `analyze:extract`
7. `analyze:dedupe`
8. `export:markdown`
9. `export:notion` (optional)

Most stages can be rerun safely. Extraction, review state, and Notion sync all persist enough metadata to support repeated runs.

## Common Commands

Run migrations:

```bash
npm run db:migrate
```

Sync the configured guild:

```bash
node ./src/cli/index.js sync:guild
```

Sync one channel:

```bash
node ./src/cli/index.js sync:channel --channel <discord-channel-id>
```

Fetch and score image attachments:

```bash
node ./src/cli/index.js attachments:fetch
node ./src/cli/index.js attachments:score
```

Build, rank, extract, dedupe, and export review artifacts:

```bash
node ./src/cli/index.js analyze:build-units
node ./src/cli/index.js analyze:rank
node ./src/cli/index.js analyze:extract
node ./src/cli/index.js analyze:dedupe
node ./src/cli/index.js export:markdown
```

Run the helper script for a full pipeline pass:

```bash
bash scripts/run_full_pipeline.sh
```

Run tests:

```bash
npm test
```

## Review Artifacts

`export:markdown` writes review outputs into `var/review/`:

- `projects.json`
- `review_queue.json`
- `merge_suggestions.json`
- `projects.csv`
- one Markdown file per project candidate

These are the canonical local review artifacts before publication or Notion export.

## Reviewer UI

Build the client:

```bash
npm run review:web:build
```

Start the local review server:

```bash
npm run review:web
```

By default the reviewer runs at `http://127.0.0.1:4310`.

Useful review commands:

```bash
node ./src/cli/index.js review:list
node ./src/cli/index.js review:approve --project <candidate-id> --note "Looks good"
node ./src/cli/index.js review:reject --project <candidate-id> --note "Not a real project"
```

## Notion Export

The Notion exporter writes one database row per project under a `Pending Review` area. Each row is also a Notion page containing:

- summary
- metadata
- timeline
- evidence excerpts with Discord links
- source units
- external links
- interesting attachments
- uploaded image blocks when local image files are available

Enable it with:

```env
ENABLE_NOTION_EXPORT=true
NOTION_TOKEN=...
NOTION_PARENT_PAGE_ID=...
NOTION_DATABASE_ID=...
```

Dry run with a small batch:

```bash
node ./src/cli/index.js export:notion --limit 5
```

Full pending export:

```bash
node ./src/cli/index.js export:notion
```

Filter by status when needed:

```bash
node ./src/cli/index.js export:notion --status approved
node ./src/cli/index.js export:notion --status reviewed
```

### Notion Export Behavior

- Uses the Notion API `2026-03-11`
- Uploads supported local image attachments into Notion and embeds them on project pages
- Skips malformed external links instead of crashing the export
- Skips individual project failures instead of aborting the whole run
- Tracks local sync state in SQLite so reruns can skip unchanged projects

The first run seeds that sync cache. After that, unchanged projects can be skipped on reruns rather than rewritten.

## Data Locations

- SQLite database: `DATABASE_URL`, default `./var/fringe-archivist.sqlite`
- Downloaded attachments: `ATTACHMENTS_DIR`, default `./var/attachments`
- Review exports: `./var/review`
- Ad hoc pipeline logs: typically `./var/logs`

## Notes

- `.env` should never be committed.
- The system preserves raw Discord content and derives normalized fields separately.
- Human review is still required. The pipeline is for archival discovery, not autonomous publication.
