function normalizeName(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, "\"\"")}"` : text;
}

function pairwise(items) {
  const pairs = [];

  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      pairs.push([items[i], items[j]]);
    }
  }

  return pairs;
}

export function buildProjectsCsv(projects) {
  const header = [
    "id",
    "name",
    "status",
    "confidence",
    "first_seen_at",
    "last_seen_at",
    "categories",
    "people",
    "source_count",
    "evidence_count",
    "interesting_attachment_count"
  ];

  const rows = projects.map((project) => [
    project.id,
    project.canonicalName,
    project.status,
    project.confidence,
    project.firstSeenAt ?? "",
    project.lastSeenAt ?? "",
    project.categories.join("|"),
    project.people.join("|"),
    project.sourceUnits.length,
    project.evidence.length,
    project.interestingAttachments.length
  ]);

  return [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n") + "\n";
}

export function buildMergeSuggestions(projects) {
  return pairwise(projects)
    .map(([left, right]) => {
      const reasons = [];
      let score = 0;

      if (normalizeName(left.canonicalName) === normalizeName(right.canonicalName)) {
        reasons.push("exact_normalized_title_match");
        score += 4;
      }

      const sharedLinks = left.links
        .map((link) => link.url)
        .filter((url) => right.links.some((candidate) => candidate.url === url));

      if (sharedLinks.length > 0) {
        reasons.push("shared_urls");
        score += 3;
      }

      const sharedPeople = left.people.filter((person) => right.people.includes(person));

      if (sharedPeople.length > 0) {
        reasons.push("shared_people");
        score += Math.min(sharedPeople.length, 2);
      }

      const sharedCategories = left.categories.filter((category) => right.categories.includes(category));

      if (sharedCategories.length > 0) {
        reasons.push("shared_categories");
        score += 1;
      }

      if (score < 4) {
        return null;
      }

      return {
        leftProjectId: left.id,
        rightProjectId: right.id,
        leftCanonicalName: left.canonicalName,
        rightCanonicalName: right.canonicalName,
        score,
        reasons,
        sharedLinks,
        sharedPeople,
        sharedCategories
      };
    })
    .filter(Boolean)
    .sort((left, right) => right.score - left.score || left.leftProjectId.localeCompare(right.leftProjectId));
}
