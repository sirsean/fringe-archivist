import { sleep } from "../../shared/sleep.js";

const NOTION_API_BASE_URL = "https://api.notion.com/v1";
const NOTION_API_VERSION = "2026-03-11";
const DEFAULT_PAGE_SIZE = 100;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = 4;
const REQUEST_TIMEOUT_MS = 30_000;

function normalizeNotionId(value) {
  if (!value) {
    return value;
  }

  const trimmed = String(value).trim();
  const compact = trimmed.replace(/-/g, "");

  if (/^[0-9a-fA-F]{32}$/.test(compact)) {
    return [
      compact.slice(0, 8),
      compact.slice(8, 12),
      compact.slice(12, 16),
      compact.slice(16, 20),
      compact.slice(20)
    ].join("-").toLowerCase();
  }

  return trimmed;
}

export class NotionClient {
  constructor(options) {
    this.token = options.token;
    this.logger = options.logger;
    this.fetch = options.fetch ?? globalThis.fetch;
    this.databaseDataSourceIds = new Map();

    if (!this.fetch) {
      throw new Error("Fetch is not available in this runtime.");
    }
  }

  async request(path, options = {}) {
    const url = `${NOTION_API_BASE_URL}${path}`;
    const method = options.method ?? "GET";
    const body = options.body;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      let response;

      try {
        response = await this.fetch(url, {
          method,
          headers: {
            Authorization: `Bearer ${this.token}`,
            "Notion-Version": NOTION_API_VERSION,
            "Content-Type": "application/json"
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
      } catch (error) {
        const timeoutLike = error?.name === "TimeoutError" || error?.name === "AbortError";

        if (attempt === MAX_RETRIES || !timeoutLike) {
          throw error;
        }

        const delayMs = 750 * 2 ** attempt;
        this.logger?.warn(
          `Notion ${method} ${path} timed out after ${REQUEST_TIMEOUT_MS}ms; retrying in ${delayMs}ms`
        );
        await sleep(delayMs);
        continue;
      }

      if (response.ok) {
        if (response.status === 204) {
          return null;
        }

        return response.json();
      }

      const errorPayload = await response.json().catch(() => ({}));
      const errorMessage = errorPayload.message ?? `Notion request failed with ${response.status}`;

      if (attempt === MAX_RETRIES || !RETRYABLE_STATUSES.has(response.status)) {
        throw new Error(errorMessage);
      }

      const retryAfterSeconds = Number.parseFloat(response.headers.get("retry-after") ?? "0");
      const delayMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 750 * 2 ** attempt;

      this.logger?.warn(
        `Notion ${method} ${path} failed with ${response.status}; retrying in ${Math.round(delayMs)}ms`
      );
      await sleep(delayMs);
    }

    throw new Error(`Notion ${method} ${path} failed unexpectedly.`);
  }

  async multipartRequest(path, formData) {
    const url = `${NOTION_API_BASE_URL}${path}`;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      let response;

      try {
        response = await this.fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.token}`,
            "Notion-Version": NOTION_API_VERSION
          },
          body: formData,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
      } catch (error) {
        const timeoutLike = error?.name === "TimeoutError" || error?.name === "AbortError";

        if (attempt === MAX_RETRIES || !timeoutLike) {
          throw error;
        }

        const delayMs = 750 * 2 ** attempt;
        this.logger?.warn(
          `Notion POST ${path} timed out after ${REQUEST_TIMEOUT_MS}ms; retrying in ${delayMs}ms`
        );
        await sleep(delayMs);
        continue;
      }

      if (response.ok) {
        return response.json();
      }

      const errorPayload = await response.json().catch(() => ({}));
      const errorMessage = errorPayload.message ?? `Notion multipart request failed with ${response.status}`;

      if (attempt === MAX_RETRIES || !RETRYABLE_STATUSES.has(response.status)) {
        throw new Error(errorMessage);
      }

      const retryAfterSeconds = Number.parseFloat(response.headers.get("retry-after") ?? "0");
      const delayMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 750 * 2 ** attempt;

      this.logger?.warn(`Notion POST ${path} failed with ${response.status}; retrying in ${Math.round(delayMs)}ms`);
      await sleep(delayMs);
    }

    throw new Error(`Notion POST ${path} failed unexpectedly.`);
  }

  async listBlockChildren(blockId) {
    const children = [];
    let cursor = null;

    while (true) {
      const query = new URLSearchParams({ page_size: String(DEFAULT_PAGE_SIZE) });

      if (cursor) {
        query.set("start_cursor", cursor);
      }

      const payload = await this.request(`/blocks/${normalizeNotionId(blockId)}/children?${query.toString()}`);
      children.push(...(payload.results ?? []));

      if (!payload.has_more) {
        return children;
      }

      cursor = payload.next_cursor;
    }
  }

  async createPage(parentPageId, title) {
    return this.request("/pages", {
      method: "POST",
      body: {
        parent: {
          type: "page_id",
          page_id: normalizeNotionId(parentPageId)
        },
        properties: {
          title: {
            title: [
              {
                type: "text",
                text: {
                  content: title
                }
              }
            ]
          }
        }
      }
    });
  }

  async createDatabase(payload) {
    return this.request("/databases", {
      method: "POST",
      body: payload
    });
  }

  async retrieveDatabase(databaseId) {
    return this.request(`/databases/${normalizeNotionId(databaseId)}`);
  }

  async resolvePrimaryDataSourceId(databaseId) {
    const normalizedDatabaseId = normalizeNotionId(databaseId);
    const cachedDataSourceId = this.databaseDataSourceIds.get(normalizedDatabaseId);

    if (cachedDataSourceId) {
      return cachedDataSourceId;
    }

    const database = await this.retrieveDatabase(normalizedDatabaseId);
    const dataSources = database?.data_sources ?? [];

    if (dataSources.length === 0) {
      throw new Error(`Notion database ${normalizedDatabaseId} does not expose any data sources.`);
    }

    if (dataSources.length > 1) {
      this.logger?.warn(
        `Notion database ${normalizedDatabaseId} has ${dataSources.length} data sources; using the first one (${dataSources[0].id}).`
      );
    }

    const dataSourceId = normalizeNotionId(dataSources[0].id);
    this.databaseDataSourceIds.set(normalizedDatabaseId, dataSourceId);
    return dataSourceId;
  }

  async queryDataSource(dataSourceId, body = {}) {
    return this.request(`/data_sources/${normalizeNotionId(dataSourceId)}/query`, {
      method: "POST",
      body
    });
  }

  async queryAllDatabasePages(databaseId) {
    const dataSourceId = await this.resolvePrimaryDataSourceId(databaseId);
    const pages = [];
    let cursor = null;

    while (true) {
      const payload = await this.queryDataSource(dataSourceId, {
        page_size: DEFAULT_PAGE_SIZE,
        ...(cursor ? { start_cursor: cursor } : {})
      });

      pages.push(...(payload.results ?? []));

      if (!payload.has_more) {
        return pages;
      }

      cursor = payload.next_cursor;
    }
  }

  async updatePage(pageId, properties) {
    return this.request(`/pages/${normalizeNotionId(pageId)}`, {
      method: "PATCH",
      body: {
        properties
      }
    });
  }

  async createDatabasePage(databaseId, properties) {
    const dataSourceId = await this.resolvePrimaryDataSourceId(databaseId);

    return this.request("/pages", {
      method: "POST",
      body: {
        parent: {
          type: "data_source_id",
          data_source_id: dataSourceId
        },
        properties
      }
    });
  }

  async createFileUpload() {
    return this.request("/file_uploads", {
      method: "POST",
      body: {}
    });
  }

  async sendFileUpload(fileUploadId, file) {
    const formData = new FormData();
    const blob = new Blob([file.buffer], {
      type: file.contentType
    });

    formData.append("file", blob, file.filename);
    return this.multipartRequest(`/file_uploads/${normalizeNotionId(fileUploadId)}/send`, formData);
  }

  async uploadFile(file) {
    const upload = await this.createFileUpload();
    const uploaded = await this.sendFileUpload(upload.id, file);
    return uploaded;
  }

  async deleteBlock(blockId) {
    return this.request(`/blocks/${normalizeNotionId(blockId)}`, {
      method: "DELETE"
    });
  }

  async replaceBlockChildren(blockId, blocks) {
    const existingChildren = await this.listBlockChildren(blockId);

    for (const child of existingChildren) {
      if (child.archived) {
        continue;
      }

      await this.deleteBlock(child.id);
    }

    const chunks = [];

    for (let index = 0; index < blocks.length; index += DEFAULT_PAGE_SIZE) {
      chunks.push(blocks.slice(index, index + DEFAULT_PAGE_SIZE));
    }

    for (const chunk of chunks) {
      await this.request(`/blocks/${normalizeNotionId(blockId)}/children`, {
        method: "PATCH",
        body: {
          children: chunk
        }
      });
    }
  }

  async findDatabasePageByCandidateId(databaseId, candidateId) {
    const dataSourceId = await this.resolvePrimaryDataSourceId(databaseId);
    const payload = await this.queryDataSource(dataSourceId, {
      filter: {
        property: "Candidate ID",
        rich_text: {
          equals: candidateId
        }
      },
      page_size: 1
    });

    return payload.results?.[0] ?? null;
  }
}

export function extractPlainTextProperty(page, propertyName) {
  const property = page?.properties?.[propertyName];

  if (!property) {
    return null;
  }

  if (property.type === "rich_text") {
    return (property.rich_text ?? []).map((entry) => entry.plain_text ?? "").join("");
  }

  if (property.type === "title") {
    return (property.title ?? []).map((entry) => entry.plain_text ?? "").join("");
  }

  return null;
}

export { normalizeNotionId };
