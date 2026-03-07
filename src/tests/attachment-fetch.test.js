import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadAttachmentBlob } from "../ingest/attachments/fetch.js";

describe("attachment fetch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("marks HTTP 404 attachments as terminal missing results", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404
      })
    );

    const result = await downloadAttachmentBlob(
      {
        attachmentId: "att-404",
        filename: "missing.png",
        contentType: "image/png",
        url: "https://cdn.example.com/missing.png"
      },
      {
        databaseUrl: ":memory:",
        attachmentsDir: "/tmp",
        attachmentMaxBytes: 1024 * 1024
      }
    );

    expect(result).toEqual({
      fetchStatus: "download_missing",
      lastError: "HTTP 404"
    });
  });
});
