#!/usr/bin/env node

import { Command } from "commander";
import { runDoctor } from "./commands/doctor.js";
import { runDbMigrate } from "./commands/db-migrate.js";
import { runSyncGuild } from "./commands/sync-guild.js";
import { runSyncChannel } from "./commands/sync-channel.js";
import { runAnalyzeBuildUnits } from "./commands/analyze-build-units.js";
import { runAnalyzeRank } from "./commands/analyze-rank.js";
import { runAnalyzeExtract } from "./commands/analyze-extract.js";
import { runAnalyzeDedupe } from "./commands/analyze-dedupe.js";
import { runExtractionSmokeTest } from "./commands/extraction-smoke-test.js";
import { runAttachmentsFetch } from "./commands/attachments-fetch.js";
import { runAttachmentsScore } from "./commands/attachments-score.js";
import { runExportMarkdown } from "./commands/export-markdown.js";
import { runExportNotion } from "./commands/export-notion.js";
import { runReviewList } from "./commands/review-list.js";
import { runReviewApprove } from "./commands/review-approve.js";
import { runReviewReject } from "./commands/review-reject.js";
import { runReviewWeb } from "./commands/review-web.js";
import { createLogger } from "../shared/logger.js";

const logger = createLogger({ name: "cli" });

const program = new Command();

program
  .name("fringe-archivist")
  .description("Discord project archaeology pipeline")
  .showHelpAfterError();

program.command("doctor").description("Validate local configuration and environment").action(runDoctor);

program
  .command("db:migrate")
  .description("Apply pending SQLite migrations")
  .action(runDbMigrate);

program
  .command("sync:guild")
  .description("Sync guild metadata and message history")
  .action(runSyncGuild);

program
  .command("sync:channel")
  .description("Sync a specific channel")
  .requiredOption("--channel <id>", "Discord channel id")
  .action(runSyncChannel);

program
  .command("analyze:build-units")
  .description("Build analysis units from normalized Discord content")
  .action(runAnalyzeBuildUnits);

program
  .command("analyze:rank")
  .description("Rank analysis units for project likelihood")
  .action(runAnalyzeRank);

program
  .command("analyze:extract")
  .description("Extract structured project candidates")
  .action(runAnalyzeExtract);

program
  .command("attachments:fetch")
  .description("Download image attachments for later analysis")
  .option("--channel <id>", "Only fetch attachments from a specific Discord channel id")
  .option("--limit <count>", "Maximum number of attachments to process", (value) => Number.parseInt(value, 10))
  .action(runAttachmentsFetch);

program
  .command("attachments:score")
  .description("Run vision triage on downloaded image attachments")
  .option("--channel <id>", "Only score attachments from a specific Discord channel id")
  .option("--limit <count>", "Maximum number of attachments to process", (value) => Number.parseInt(value, 10))
  .action(runAttachmentsScore);

program
  .command("extract:smoke-test")
  .description("Report which extraction provider is active and why")
  .action(runExtractionSmokeTest);

program
  .command("analyze:dedupe")
  .description("Generate merge suggestions and canonicalization candidates")
  .action(runAnalyzeDedupe);

program
  .command("export:markdown")
  .description("Export review artifacts as Markdown and JSON")
  .option("--approved-only", "Export only approved project candidates")
  .option("--reviewed-only", "Export only approved and rejected project candidates")
  .action(runExportMarkdown);

program
  .command("export:notion")
  .description("Export project records to Notion")
  .option("--status <status>", "pending|approved|rejected|reviewed|all", "pending")
  .option("--limit <count>", "Maximum number of projects to export", (value) => Number.parseInt(value, 10))
  .action(runExportNotion);

program
  .command("review:list")
  .description("List the current review queue")
  .option("--status <status>", "pending|approved|rejected|all", "pending")
  .action(runReviewList);

program
  .command("review:approve")
  .description("Approve a project candidate")
  .requiredOption("--project <id>", "Project candidate id")
  .option("--note <text>", "Review note to store on the candidate")
  .action(runReviewApprove);

program
  .command("review:reject")
  .description("Reject a project candidate")
  .requiredOption("--project <id>", "Project candidate id")
  .option("--note <text>", "Review note to store on the candidate")
  .action(runReviewReject);

program
  .command("review:web")
  .description("Start the reviewer web API/static server")
  .option("--port <port>", "Port to listen on", (value) => Number.parseInt(value, 10))
  .action(runReviewWeb);

program.parseAsync(process.argv).catch((error) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
