# Discord Project Archaeology System Plan

## Purpose
Build a software system that ingests message history from a Discord server, identifies concrete projects / campaigns / initiatives discussed across channels, and produces structured, reviewable outputs that can be imported into Notion as a wiki or project catalog.

The system is meant for archival discovery, not moderation, surveillance, or fully autonomous truth-making. Human review is required before final publication.

## Primary Goal
Given a Discord server with years of history, produce a high-quality inventory of notable projects, including:

- project name
- short summary
- timeline
- people involved
- channels / threads where discussed
- evidence excerpts
- links / attachments referenced
- tags / categories
- confidence score

## Non-Goals
- No autonomous publishing of unreviewed results to Notion
- No sentiment analysis as a main feature
- No full-blown general-purpose Discord analytics dashboard in v1
- No OCR-heavy image understanding in v1
- No scraping of sources outside Discord in v1, except capturing and storing outbound links for later enrichment

## Constraints and Assumptions
- The server admins will approve the bot or export workflow.
- The bot will only see channels it has permission to access.
- Discord history may include noise, jokes, abandoned ideas, and repeated references to the same project.
- The best v1 outcome is a ranked queue of candidate projects with evidence, not a perfectly deduplicated historical record.
- The implementation should be restart-safe and idempotent.

## Recommended Technical Stack
- Runtime: Node.js 22+
- Language: JavaScript, ES modules
- Discord client: discord.js
- Database: SQLite for v1, with schema designed to allow later migration to Postgres
- Embeddings / extraction model provider: configurable via adapter interface
- Background jobs: simple in-process job runner for v1
- Output: Markdown files + JSON + optional Notion export
- Configuration: dotenv + typed config validation
- Testing: Vitest

## Why this stack
- Fast to build and easy to hand to an agent
- Good Discord support in JavaScript
- SQLite keeps local iteration simple
- ES module style matches the target coding style

## System Overview
The system should run as a pipeline:

1. ingest Discord server metadata and message history
2. normalize and store raw messages locally
3. build analysis units from threads and channel windows
4. score units for “project-like” relevance
5. extract structured project candidates from top units
6. cluster and deduplicate related candidates
7. generate review artifacts
8. optionally export reviewed records to Notion

## Core Architecture

### 1. Ingestion Layer
Responsible for reading Discord data and persisting raw canonical records.

#### Requirements
- fetch guild channels the bot can access
- fetch active and archived threads where available
- fetch message history channel-by-channel
- store edits if available during sync runs
- store attachments, embeds, links, reactions, and reply relationships
- maintain checkpoints so interrupted syncs can resume

#### Supported ingestion modes
1. **Bot sync mode**
   - official mode for ongoing use
   - reads channel history through the API
2. **File import mode**
   - optional mode for a one-time historical backfill from exported JSON/CSV

#### Important implementation note
The bot must assume incomplete visibility. If a channel is private or inaccessible, that gap should be recorded rather than silently ignored.

### 2. Storage Layer
Use SQLite for v1.

#### Required tables

##### guilds
- id
- name
- fetched_at

##### channels
- id
- guild_id
- parent_id
- type
- name
- topic
- is_nsfw
- last_synced_at
- accessible

##### threads
- id
- parent_channel_id
- name
- archived
- locked
- created_at
- last_synced_at

##### authors
- id
- username
- global_name
- bot

##### messages
- id
- channel_id
- thread_id nullable
- author_id
- timestamp
- edited_timestamp nullable
- content_raw
- content_normalized
- reply_to_message_id nullable
- is_pinned
- reaction_count
- attachment_count
- link_count
- has_embed

##### message_links
- message_id
- url
- domain

##### message_attachments
- message_id
- attachment_id
- filename
- content_type
- url

##### sync_state
- scope_type
- scope_id
- oldest_message_fetched
- newest_message_fetched
- last_success_at
- status

##### analysis_units
- id
- unit_type
- channel_id
- thread_id nullable
- start_message_id
- end_message_id
- start_time
- end_time
- message_count
- heuristic_score
- embedding_status
- extraction_status

##### project_candidates
- id
- canonical_name
- summary
- first_seen_at
- last_seen_at
- confidence
- status
- source_unit_ids_json

##### project_evidence
- project_candidate_id
- message_id
- excerpt
- rationale

##### project_links
- project_candidate_id
- url
- role

### 3. Normalization Layer
Transforms raw Discord content into analysis-friendly text.

#### Requirements
- preserve URLs
- flatten mentions into readable placeholders where possible
- strip markdown noise without losing meaning
- normalize whitespace
- preserve attachment filenames
- preserve embed titles / descriptions if available
- classify obvious boilerplate messages
- support configurable stop patterns for recurring announcements or bot spam

#### Message normalization rules
- keep original raw content untouched
- derive a second normalized field for analysis
- never overwrite source content

### 4. Analysis Unit Builder
The analysis unit is the main object sent into ranking and extraction.

#### Unit priority order
1. thread
2. reply tree
3. rolling channel time window
4. standout single message

#### Unit construction rules
- each thread becomes one primary unit unless extremely large, then split into sub-units
- non-thread channels are grouped into rolling windows based on time and local density
- adjacent windows with strong semantic similarity may be merged later
- units should target roughly 1k–6k tokens of cleaned text

#### Metadata included in each unit
- channels involved
n- author count
- time span
- link count
- attachment count
- reaction score
- top repeated terms
- representative messages

### 5. Heuristic Ranking Layer
This layer reduces cost by filtering the giant archive into a smaller set of likely project discussions.

#### Signals to score
- presence of URLs
- attachments or embeds
- thread starter or announcement-like first message
- high reaction count
- repeated discussion over multiple days
- action language such as launch, trailer, poster, newsletter, event, campaign, merch, screening, website, partnership, press, contest, giveaway
- references to shipping or showing work
- multiple people coordinating around an artifact

#### Negative signals
- pure social chatter
- meme-only threads
- support / troubleshooting with no artifact or initiative
- repeated automated bot output

#### Output
Each analysis unit gets a heuristic score and a boolean `eligible_for_extraction`.

### 6. Embedding and Clustering Layer
Used for semantic grouping and deduplication.

#### Responsibilities
- generate embeddings for eligible analysis units
- cluster semantically similar units
- surface clusters that likely represent the same project discussed in different places or at different times
- support approximate nearest-neighbor lookups for merge suggestions

#### Design requirement
The embedding provider must be abstracted behind an interface so it can be swapped later.

### 7. Structured Extraction Layer
This is where the model turns candidate units into project records.

#### Input
A bounded analysis unit or merged cluster summary.

#### Required output schema
```json
{
  "is_project": true,
  "project_name": "...",
  "alternate_names": ["..."],
  "summary": "...",
  "categories": ["marketing", "event"],
  "people": ["..."],
  "artifacts": [
    {
      "type": "website",
      "label": "launch page",
      "url": "https://..."
    }
  ],
  "timeline_events": [
    {
      "date": "2024-04-18",
      "description": "teaser assets shared"
    }
  ],
  "evidence_message_ids": ["..."],
  "confidence": 0.82,
  "notes": "..."
}
```

#### Rules for the extraction step
- prefer precision over recall in final naming
- preserve uncertainty explicitly
- do not invent dates or people
- every project candidate must cite concrete evidence message IDs
- allow `is_project: false` for false positives

### 8. Deduplication and Canonicalization Layer
After extraction, multiple records may refer to the same project.

#### Deduplication methods
- exact normalized title match
- fuzzy title similarity
- embedding similarity
- shared URLs
- overlapping evidence sets
- overlapping date windows and people

#### Required behavior
- suggest merges automatically
- do not silently merge low-confidence cases
- preserve provenance from all source records

### 9. Review Output Layer
The system should produce human-reviewable artifacts before any final publish step.

#### Required outputs
1. `projects.json`
2. one Markdown file per candidate project
3. `merge_suggestions.json`
4. `review_queue.json`
5. optional CSV summary

#### Markdown template
Each project file should include:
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

### 10. Notion Export Layer
This is optional in v1 and should happen only for reviewed or approved records.

#### Export strategy
- create a parent database or use an existing one
- create one page per approved project
- map fields into database properties
- include detailed evidence as page content blocks
- store external IDs so reruns update instead of duplicating

#### Suggested Notion properties
- Name
- Summary
- Status
- Confidence
- First Seen
- Last Seen
- Channels
- People
- Tags
- Source Count
- Review Notes

## CLI Surface
Provide a CLI instead of only a long-running service.

### Commands
- `sync:guild`
- `sync:channel --channel <id>`
- `analyze:build-units`
- `analyze:rank`
- `analyze:extract`
- `analyze:dedupe`
- `export:markdown`
- `export:notion`
- `review:list`
- `review:approve --project <id>`
- `review:reject --project <id>`
- `doctor`

## Config
Use environment variables plus a checked config module.

### Required env vars
- `DISCORD_BOT_TOKEN`
- `DISCORD_GUILD_ID`
- `DATABASE_URL`
- `MODEL_PROVIDER`
- `EMBEDDING_MODEL`
- `EXTRACTION_MODEL`

### Optional env vars
- `NOTION_TOKEN`
- `NOTION_PARENT_PAGE_ID`
- `NOTION_DATABASE_ID`
- `MAX_CHANNEL_CONCURRENCY`
- `MAX_MESSAGES_PER_RUN`
- `ENABLE_NOTION_EXPORT`

## Proposed Repository Structure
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

## Implementation Phases

### Phase 0: Foundation
Deliverables:
- repository scaffold
- config loader
- SQLite schema and migrations
- logging
- CLI shell

Exit criteria:
- `doctor` validates configuration
- migrations run cleanly

### Phase 1: Discord Ingestion
Deliverables:
- guild/channel/thread discovery
- message history fetcher
- persistence of raw messages and metadata
- resumable sync checkpoints

Exit criteria:
- able to ingest at least one large channel history without data loss
- rerunning sync does not duplicate records

### Phase 2: Normalization + Analysis Units
Deliverables:
- normalized text pipeline
- thread-based unit construction
- rolling window unit construction for non-thread channels
- metadata aggregation per unit

Exit criteria:
- units are inspectable and readable
- sample channels produce sensible units

### Phase 3: Ranking
Deliverables:
- heuristic project-likelihood scorer
- configurable keyword and signal weights
- ranked candidate queue

Exit criteria:
- top-ranked units are meaningfully better than random samples

### Phase 4: Extraction
Deliverables:
- structured extraction prompt and validator
- provider adapter interface
- storage of project candidates and evidence

Exit criteria:
- extraction returns valid JSON
- false positives can be rejected cleanly

### Phase 5: Deduplication
Deliverables:
- title normalization
- embedding similarity merges
- merge suggestion generation

Exit criteria:
- obvious duplicate projects are grouped together
- uncertain cases remain separate with merge suggestions

### Phase 6: Export + Review
Deliverables:
- markdown export
- review status management
- optional Notion export for approved records

Exit criteria:
- reviewed projects can be pushed to Notion without duplication

## Quality Bar
A project candidate is good enough for review when:
- it has a clear title or provisional title
- it has at least two pieces of supporting evidence or one strong artifact-bearing announcement
- it includes at least one date or bounded time window
- it links back to original Discord evidence
- its uncertainty is stated rather than hidden

## Evaluation Plan
Create a small human-labeled benchmark set from a few channels.

### Benchmark contents
- 30 true project discussions
- 30 non-project discussions
- 10 duplicate / alias cases

### Metrics
- precision at top 50 ranked units
- extraction validity rate
- duplicate merge precision
- reviewer time saved versus manual Discord search

## Failure Modes and Mitigations

### 1. Too much noise
Mitigation:
- stronger heuristic gating
- per-channel exclusions
- bot-spam filters

### 2. Same project appears under many names
Mitigation:
- alias extraction
- merge suggestions
- shared-link matching

### 3. Hallucinated summaries
Mitigation:
- require evidence message IDs
- forbid unsupported fields in validation
- surface source excerpts in every review artifact

### 4. Token cost blow-up
Mitigation:
- score first, extract later
- chunk aggressively
- cache embeddings and model results

### 5. Discord permissions gaps
Mitigation:
- record inaccessible channels explicitly
- show sync coverage report

### 6. Massive threads
Mitigation:
- split large threads into semantic segments
- run staged summarization before final extraction

## Security and Privacy Requirements
- never commit tokens or secrets
- `.env` must be gitignored
- support read-only bot permissions where possible
- log only minimal content in stdout
- provide a redaction option for exported review bundles
- document clearly that the system indexes internal community discussion and should be used with administrator approval

## Agent Implementation Guidance
The coding agent should:
- keep modules small and composable
- separate ingestion from analysis cleanly
- treat provider integrations as adapters
- write migration-backed schema changes, never ad hoc table creation in random scripts
- make every pipeline stage rerunnable
- prefer deterministic transforms before model calls
- validate all model outputs against schemas before persistence

## Immediate Build Order for the Agent
1. scaffold repository and config
2. create SQLite schema + migrations
3. implement Discord channel/thread/message sync
4. implement normalization pipeline
5. implement analysis unit builder
6. implement heuristic scorer
7. implement extraction interface + JSON validation
8. implement project candidate persistence
9. implement markdown export
10. implement dedupe and merge suggestions
11. implement optional Notion export
12. add benchmark fixtures and tests

## Acceptance Criteria for v1
- can ingest a real Discord server the bot can access
- can generate a ranked set of project candidates
- each candidate links to concrete evidence
- results are exportable as Markdown and JSON
- approved records can be exported to Notion
- rerunning the pipeline is safe and does not create duplicate database records unnecessarily

## Suggested First Milestone
Build a narrow but end-to-end version over 3 to 5 channels:
- ingest messages
- build units
- rank candidates
- extract top 25 project records
- export Markdown files for review

That milestone is enough to prove the whole concept before scaling to the entire server.

## Open Questions for Later
- Should websites, newsletters, and Google Drive documents be ingested directly in phase 2 of the broader project?
- Should reviewer feedback be used to retrain ranking weights?
- Should the system maintain a live incremental sync job after the historical backfill?
- Should attachments with text-rich PDFs or images be parsed in a later phase?

## Final Direction
Build v1 as a disciplined Discord-first archaeology pipeline with strong provenance, human review, and optional Notion export. Do not try to solve “all knowledge recovery” at once. Make the system good at finding likely projects, showing why they matter, and making it easy for humans to clean up the final record.

