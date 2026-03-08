function formatList(items, fallback = "_None_") {
  return items.length > 0 ? items.join(", ") : fallback;
}

function renderTimeline(events) {
  if (events.length === 0) {
    return "_No timeline events extracted._";
  }

  return events.map((event) => `- ${event.date}: ${event.description}`).join("\n");
}

function renderEvidence(evidence) {
  if (evidence.length === 0) {
    return "_No evidence excerpts stored._";
  }

  return evidence
    .map((item) => {
      const location = item.threadName ? `#${item.channelName} / ${item.threadName}` : `#${item.channelName}`;
      return [
        `- ${item.messageId} (${item.timestamp}, ${location})`,
        item.discordUrl ? `  - [Jump to Discord](${item.discordUrl})` : null,
        `  - ${item.excerpt}`,
        `  - Rationale: ${item.rationale ?? "n/a"}`
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");
}

function renderLinks(links) {
  if (links.length === 0) {
    return "_No links extracted._";
  }

  return links.map((link) => `- ${link.url}${link.role ? ` (${link.role})` : ""}`).join("\n");
}

function renderInterestingAttachments(attachments) {
  if (attachments.length === 0) {
    return "_No interesting attachments scored._";
  }

  return attachments
    .map((attachment) => {
      const location = attachment.threadName
        ? `#${attachment.channelName} / ${attachment.threadName}`
        : `#${attachment.channelName}`;
      const labels = attachment.labels.length > 0 ? ` [${attachment.labels.join(", ")}]` : "";
      const localPath = attachment.storagePath ? ` | local: ${attachment.storagePath}` : "";

      return [
        `- ${attachment.filename} (${attachment.artifactType ?? "image"}, score ${attachment.interestingScore})${labels}`,
        `  - Message: ${attachment.messageId} (${attachment.timestamp}, ${location})`,
        `  - Source: ${attachment.sourceUrl}${localPath}`,
        `  - Summary: ${attachment.summary ?? "n/a"}`,
        `  - Rationale: ${attachment.rationale ?? "n/a"}`
      ].join("\n");
    })
    .join("\n");
}

function renderSources(sourceUnits) {
  if (sourceUnits.length === 0) {
    return "_No source units recorded._";
  }

  return sourceUnits
    .map((unit) => {
      const scope = unit.threadName ? `#${unit.channelName} / ${unit.threadName}` : `#${unit.channelName}`;
      return [
        `- ${unit.id} (${unit.unitType}, ${scope}, ${unit.startTime} to ${unit.endTime})`,
        unit.discordUrl ? `  - [Open in Discord](${unit.discordUrl})` : null
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");
}

export function renderProjectMarkdown(project) {
  return `# ${project.canonicalName}

- Confidence: ${project.confidence}
- Status: ${project.status}
- First Seen: ${project.firstSeenAt ?? "n/a"}
- Last Seen: ${project.lastSeenAt ?? "n/a"}
- Tags: ${formatList(project.categories)}
- People: ${formatList(project.people)}
- Alternate Names: ${formatList(project.alternateNames)}

## Summary

${project.summary}

## Timeline

${renderTimeline(project.timelineEvents)}

## Evidence Excerpts

${renderEvidence(project.evidence)}

## Referenced Links

${renderLinks(project.links)}

## Interesting Attachments

${renderInterestingAttachments(project.interestingAttachments)}

## Source Channels / Threads

${renderSources(project.sourceUnits)}

## Open Questions

${project.notes ?? "_No open questions recorded._"}

## Review Notes

${project.reviewNotes ?? "_No review notes recorded._"}
`;
}
