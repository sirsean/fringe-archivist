const NOTION_TEXT_LIMIT = 1900;

function splitText(value, limit = NOTION_TEXT_LIMIT) {
  if (!value) {
    return [];
  }

  const chunks = [];
  let remaining = String(value).trim();

  while (remaining.length > limit) {
    let splitAt = remaining.lastIndexOf(" ", limit);

    if (splitAt < Math.floor(limit * 0.6)) {
      splitAt = limit;
    }

    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

function plainTextSegment(content, link = null) {
  const safeLink = normalizeLinkUrl(link);

  return {
    type: "text",
    text: {
      content,
      link: safeLink ? { url: safeLink } : null
    }
  };
}

function normalizeLinkUrl(value) {
  if (!value) {
    return null;
  }

  const trimmed = String(value).trim();

  if (trimmed.length === 0) {
    return null;
  }

  try {
    const url = new URL(trimmed);

    if (!["http:", "https:"].includes(url.protocol)) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

export function richText(value, options = {}) {
  if (!value) {
    return [];
  }

  return splitText(value).map((chunk, index) => plainTextSegment(chunk, index === 0 ? options.link ?? null : null));
}

function paragraphBlocks(value) {
  const chunks = splitText(value);

  if (chunks.length === 0) {
    return [
      {
        object: "block",
        type: "paragraph",
        paragraph: {
          rich_text: []
        }
      }
    ];
  }

  return chunks.map((chunk) => ({
    object: "block",
    type: "paragraph",
    paragraph: {
      rich_text: richText(chunk)
    }
  }));
}

function bulletBlock(parts) {
  return {
    object: "block",
    type: "bulleted_list_item",
    bulleted_list_item: {
      rich_text: parts
    }
  };
}

function paragraphBlock(parts) {
  return {
    object: "block",
    type: "paragraph",
    paragraph: {
      rich_text: parts
    }
  };
}

function headingBlock(text) {
  return {
    object: "block",
    type: "heading_2",
    heading_2: {
      rich_text: richText(text)
    }
  };
}

function formatSourceChannels(project) {
  const names = new Set();

  for (const sourceUnit of project.sourceUnits ?? []) {
    const parts = [];

    if (sourceUnit.channelName) {
      parts.push(`#${sourceUnit.channelName}`);
    }

    if (sourceUnit.threadName) {
      parts.push(sourceUnit.threadName);
    }

    if (parts.length > 0) {
      names.add(parts.join(" / "));
    }
  }

  return [...names].join(", ");
}

function safeDate(value) {
  return value || null;
}

export function buildNotionDatabasePayload(options = {}) {
  return {
    parent: {
      type: "page_id",
      page_id: options.parentPageId
    },
    title: [
      {
        type: "text",
        text: {
          content: options.databaseTitle ?? "Pending Review Projects"
        }
      }
    ],
    initial_data_source: {
      properties: {
        Name: {
          title: {}
        },
        "Candidate ID": {
          rich_text: {}
        },
        Status: {
          select: {
            options: [
              { name: "pending", color: "yellow" },
              { name: "approved", color: "green" },
              { name: "rejected", color: "red" }
            ]
          }
        },
        Confidence: {
          number: {
            format: "number_with_commas"
          }
        },
        "First Seen": {
          date: {}
        },
        "Last Seen": {
          date: {}
        },
        Categories: {
          rich_text: {}
        },
        People: {
          rich_text: {}
        },
        "Source Channels": {
          rich_text: {}
        },
        Notes: {
          rich_text: {}
        },
        "Review Notes": {
          rich_text: {}
        },
        "Last Synced At": {
          date: {}
        }
      }
    }
  };
}

export function buildNotionProjectProperties(project, options = {}) {
  const syncedAt = options.syncedAt ?? new Date().toISOString();

  return {
    Name: {
      title: richText(project.canonicalName ?? "Untitled Project")
    },
    "Candidate ID": {
      rich_text: richText(project.id)
    },
    Status: {
      select: {
        name: project.status
      }
    },
    Confidence: {
      number: project.confidence ?? null
    },
    "First Seen": {
      date: safeDate(project.firstSeenAt) ? { start: project.firstSeenAt } : null
    },
    "Last Seen": {
      date: safeDate(project.lastSeenAt) ? { start: project.lastSeenAt } : null
    },
    Categories: {
      rich_text: richText((project.categories ?? []).join(", "))
    },
    People: {
      rich_text: richText((project.people ?? []).join(", "))
    },
    "Source Channels": {
      rich_text: richText(formatSourceChannels(project))
    },
    Notes: {
      rich_text: richText(project.notes ?? "")
    },
    "Review Notes": {
      rich_text: richText(project.reviewNotes ?? "")
    },
    "Last Synced At": {
      date: {
        start: syncedAt
      }
    }
  };
}

function buildEvidenceBlocks(project) {
  const evidence = project.evidence ?? [];

  if (evidence.length === 0) {
    return paragraphBlocks("No evidence excerpts were synced for this project.");
  }

  return evidence.flatMap((row) => {
    const labelParts = [];

    if (row.timestamp) {
      labelParts.push(row.timestamp);
    }

    if (row.channelName) {
      labelParts.push(`#${row.channelName}`);
    }

    if (row.threadName) {
      labelParts.push(row.threadName);
    }

    const prefix = labelParts.length > 0 ? `${labelParts.join(" / ")}: ` : "";

    return splitText(`${prefix}${row.excerpt}`).map((chunk, index, chunks) =>
      bulletBlock([
        ...richText(chunk),
        ...(index === chunks.length - 1 && row.discordUrl
          ? [plainTextSegment("  Jump to Discord", row.discordUrl)]
          : [])
      ])
    );
  });
}

function buildTimelineBlocks(project) {
  const timelineEvents = project.timelineEvents ?? [];

  if (timelineEvents.length === 0) {
    return paragraphBlocks("No timeline events were extracted.");
  }

  return timelineEvents.flatMap((event) =>
    splitText(`${event.date}: ${event.description}`).map((chunk) => bulletBlock(richText(chunk)))
  );
}

function buildLinkBlocks(project) {
  const links = project.links ?? [];

  if (links.length === 0) {
    return paragraphBlocks("No external links were captured.");
  }

  return links.map((link) =>
    {
      const safeUrl = normalizeLinkUrl(link.url);

      return bulletBlock([
        ...richText(link.role ? `${link.role}: ` : ""),
        ...(safeUrl ? [plainTextSegment(link.url, safeUrl)] : richText(link.url ?? ""))
      ]);
    }
  );
}

function buildSourceUnitBlocks(project) {
  const sourceUnits = project.sourceUnits ?? [];

  if (sourceUnits.length === 0) {
    return paragraphBlocks("No source units were linked.");
  }

  return sourceUnits.map((unit) => {
    const parts = [];

    if (unit.channelName) {
      parts.push(`#${unit.channelName}`);
    }

    if (unit.threadName) {
      parts.push(unit.threadName);
    }

    if (unit.startTime || unit.endTime) {
      parts.push(`${unit.startTime ?? "unknown"} -> ${unit.endTime ?? "unknown"}`);
    }

    return bulletBlock([
      ...richText(parts.join(" / ")),
      ...(unit.discordUrl ? [plainTextSegment("  Open in Discord", unit.discordUrl)] : [])
    ]);
  });
}

function buildAttachmentBlocks(project) {
  const attachments = project.interestingAttachments ?? [];

  if (attachments.length === 0) {
    return paragraphBlocks("No interesting attachments were linked.");
  }

  return attachments.flatMap((attachment) => {
    const parts = [attachment.filename ?? "attachment"];

    if (attachment.summary) {
      parts.push(attachment.summary);
    }

    if (attachment.sourceUrl) {
      parts.push(attachment.sourceUrl);
    }

    return splitText(parts.join(" - ")).map((chunk) => bulletBlock(richText(chunk)));
  });
}

export function buildNotionProjectBlocks(project, options = {}) {
  const syncedAt = options.syncedAt ?? new Date().toISOString();
  const attachmentImageBlocks = options.attachmentImageBlocks ?? [];

  return [
    paragraphBlock(richText(`Synced from Fringe Archivist on ${syncedAt}.`)),
    headingBlock("Summary"),
    ...paragraphBlocks(project.summary ?? "No summary available."),
    headingBlock("Metadata"),
    bulletBlock(richText(`Candidate ID: ${project.id}`)),
    bulletBlock(richText(`Status: ${project.status}`)),
    bulletBlock(richText(`Confidence: ${project.confidence ?? "n/a"}`)),
    bulletBlock(richText(`First Seen: ${project.firstSeenAt ?? "n/a"}`)),
    bulletBlock(richText(`Last Seen: ${project.lastSeenAt ?? "n/a"}`)),
    headingBlock("Timeline"),
    ...buildTimelineBlocks(project),
    headingBlock("Evidence"),
    ...buildEvidenceBlocks(project),
    headingBlock("Links"),
    ...buildLinkBlocks(project),
    headingBlock("Source Units"),
    ...buildSourceUnitBlocks(project),
    headingBlock("Interesting Attachments"),
    ...attachmentImageBlocks,
    ...buildAttachmentBlocks(project),
    headingBlock("Notes"),
    ...paragraphBlocks(project.notes ?? "No additional notes."),
    ...(project.reviewNotes
      ? [headingBlock("Review Notes"), ...paragraphBlocks(project.reviewNotes)]
      : [])
  ];
}

export function buildNotionAttachmentImageBlock(attachment, fileUploadId) {
  const captionParts = [];

  if (attachment.filename) {
    captionParts.push(...richText(attachment.filename));
  }

  if (attachment.summary) {
    if (captionParts.length > 0) {
      captionParts.push(plainTextSegment(" - "));
    }

    captionParts.push(...richText(attachment.summary));
  }

  return {
    object: "block",
    type: "image",
    image: {
      caption: captionParts,
      type: "file_upload",
      file_upload: {
        id: fileUploadId
      }
    }
  };
}
