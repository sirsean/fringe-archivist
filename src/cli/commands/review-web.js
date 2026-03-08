import { runReviewWebServer } from "../../review/web/server.js";

export async function runReviewWeb(options = {}) {
  await runReviewWebServer(options);
}
