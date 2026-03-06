# AGENTS.md

## Purpose
This repository is for a Discord project archaeology system: ingest Discord history, identify concrete projects/campaigns/initiatives, and produce structured review artifacts that can later be exported to Notion.

The primary source of truth for scope is `discord_project_archaeology_plan.md`. Read that file before making major architectural decisions.

## Current State
- This project is at day 0.
- The repository currently contains the planning document and little or no implementation.
- There is no repository scaffold yet.
- There may not be a git repository initialized yet; do not assume git tooling is available.

## Core Product Shape
Build a rerunnable pipeline with clear stage boundaries:
1. ingest Discord server metadata and message history
2. normalize and store canonical records locally
3. build analysis units
4. rank units for project-likeness
5. extract structured project candidates
6. deduplicate / canonicalize related candidates
7. generate review artifacts
8. optionally export approved records to Notion

Human review is required before final publication. This is archival discovery, not autonomous truth-making.

## Technical Direction
Prefer the stack defined in the plan unless the user changes it:
- Runtime: Node.js 22+
- Language: JavaScript with ES modules
- Discord client: `discord.js`
- Database: SQLite in v1
- Config: `dotenv` plus validated config module
- Tests: Vitest
- Outputs: Markdown + JSON, with optional Notion export

## Architecture Rules
These are non-negotiable unless the user explicitly changes direction:
- Keep ingestion, normalization, analysis, export, and provider integrations cleanly separated.
- Treat model providers as adapters behind interfaces.
- Prefer deterministic transforms before model calls.
- Validate all model outputs against schemas before persistence.
- Make every stage restart-safe and rerunnable.
- Use migration-backed schema changes; do not create tables ad hoc in random scripts.
- Preserve raw source content and derive normalized fields separately.
- Record partial visibility explicitly. If the bot cannot access a Discord channel, store that fact instead of silently ignoring it.
- Preserve provenance everywhere. Review artifacts must link back to concrete Discord evidence.

## v1 Non-Goals
Do not expand scope into these areas unless requested:
- autonomous publication of unreviewed results
- full Discord analytics dashboard work
- OCR-heavy image understanding
- scraping external sources beyond storing outbound links for later enrichment
- sentiment analysis as a core feature

## Quality Bar
A project candidate is only review-ready when it has:
- a clear or provisional title
- at least two supporting pieces of evidence, or one strong artifact-bearing announcement
- at least one date or bounded time window
- links back to original Discord evidence
- uncertainty stated explicitly rather than hidden

## Expected Repository Layout
Use this structure when scaffolding the project:

```text
/src
  /cli
  /config
  /db
  /discord
  /ingest
  /normalize
  /analysis
    /units
    /ranking
    /embeddings
    /extraction
    /dedupe
  /export
    /markdown
    /notion
  /review
  /shared
  /tests
```

## Phase Order
Implement in this order unless there is a strong reason not to:
1. repository scaffold
2. config loader
3. SQLite schema and migrations
4. logging
5. CLI shell
6. Discord guild/channel/thread/message sync
7. normalization pipeline
8. analysis unit builder
9. heuristic scorer
10. extraction adapter + JSON validation
11. candidate persistence
12. markdown export
13. dedupe / merge suggestions
14. optional Notion export
15. benchmark fixtures and tests

## Working Norms For Agents
- Read `discord_project_archaeology_plan.md` and this file before substantial work.
- Keep modules small and composable.
- Avoid speculative abstractions unless they clearly support a later phase already called for in the plan.
- When implementing a pipeline stage, also define how it is rerun, resumed, or made idempotent.
- Prefer CLI entry points over hidden one-off scripts.
- Keep stdout logs minimal and avoid leaking Discord content or secrets.
- If you introduce configuration, document required and optional env vars in code and docs.
- If you change the data model, update migrations, code, and docs together.
- If a later-stage feature depends on an earlier unfinished foundation, finish the foundation first rather than mocking the future architecture into place.

## Data Handling Rules
- Never commit tokens or secrets.
- Once the scaffold exists, ensure `.env` is gitignored.
- Support least-privilege Discord bot permissions where possible.
- Keep raw message content intact.
- Store normalized content separately.
- Preserve URLs, attachments, embeds, reply relationships, reactions, and sync checkpoints.

## Review Artifact Rules
The system should eventually emit at minimum:
- `projects.json`
- one Markdown file per candidate project
- `merge_suggestions.json`
- `review_queue.json`
- optional CSV summary

Each exported project record should include:
- title
- confidence
- summary
- category tags
- timeline
- evidence excerpts
- involved people
- referenced links
- source channels / threads
- open questions

## Immediate Milestone
The first meaningful milestone is a narrow end-to-end run over 3 to 5 channels:
- ingest messages
- build units
- rank candidates
- extract the top 25 project records
- export Markdown for human review

## Decision Log
Record durable decisions here as the project evolves. For now:
- The planning document is the source of truth.
- The implementation target is a disciplined Discord-first pipeline with strong provenance and human review.
- The default stack is Node.js + ES modules + SQLite + Vitest.
- The first build should optimize for a narrow end-to-end milestone, not breadth.

## When Unsure
If a decision affects provenance, data loss risk, privacy, schema design, or long-term rerunnability, stop and make the tradeoff explicit before proceeding.
