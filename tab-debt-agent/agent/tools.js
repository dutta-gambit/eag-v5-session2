// Tool definitions for the Tab Debt Agent.
// Each tool has: name, description, JSON Schema parameters, and an executor.
// The executor receives (args, ctx) where ctx is a chrome adapter — real in the
// extension, fake in the CLI runner. Same tool code, two executors.

export function domainOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "chrome:" || u.protocol === "chrome-extension:") return "chrome";
    if (u.protocol === "file:") return "local";
    return u.hostname.replace(/^www\./, "") || "unknown";
  } catch {
    return "unknown";
  }
}

export function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    let s = u.toString();
    if (s.endsWith("/")) s = s.slice(0, -1);
    return s;
  } catch {
    return url;
  }
}

export const TOOL_DEFS = [
  {
    name: "list_tabs",
    description:
      "List the user's open browser tabs. Optionally filter by a domain substring (e.g. 'github'). Returns id, title, url, domain, pinned and audible for each tab.",
    parameters: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          description: "Optional domain substring to filter by, e.g. 'youtube'.",
        },
      },
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const tabs = await ctx.queryTabs();
      const filter = (args.domain || "").toLowerCase();
      const out = tabs
        .filter((t) => !filter || domainOf(t.url).includes(filter))
        .map((t) => ({
          id: t.id,
          title: t.title || "(untitled)",
          url: t.url,
          domain: domainOf(t.url),
          pinned: !!t.pinned,
          audible: !!t.audible,
        }));
      return { count: out.length, tabs: out };
    },
  },

  {
    name: "find_duplicate_tabs",
    description:
      "Find tabs that point to the same URL (ignoring #hash and trailing slash). Returns groups of duplicates, each with the id to keep and the ids that can be closed.",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const tabs = await ctx.queryTabs();
      const byKey = new Map();
      for (const t of tabs) {
        const key = normalizeUrl(t.url);
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(t);
      }
      const groups = [];
      for (const [url, list] of byKey) {
        if (list.length > 1) {
          groups.push({
            url,
            keepId: list[0].id,
            closeIds: list.slice(1).map((t) => t.id),
            titles: list.map((t) => t.title || "(untitled)"),
          });
        }
      }
      return { duplicateGroups: groups.length, groups };
    },
  },

  {
    name: "get_page_text",
    description:
      "Extract the readable text of a tab's page. Use this to understand what a tab is about. Returns the text, truncated to maxChars.",
    parameters: {
      type: "object",
      properties: {
        tabId: { type: "integer", description: "The tab id from list_tabs." },
        maxChars: {
          type: "integer",
          description: "Maximum characters to return (default 2000).",
          minimum: 100,
          maximum: 10000,
        },
      },
      required: ["tabId"],
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const tab = await ctx.getTab(args.tabId);
      if (!tab) {
        throw new Error(
          `Tab ${args.tabId} not found. Call list_tabs to get valid ids.`
        );
      }
      const max = args.maxChars ?? 2000;
      const text = await ctx.getPageText(args.tabId);
      return {
        tabId: args.tabId,
        title: tab.title || "(untitled)",
        text: text.slice(0, max),
        truncated: text.length > max,
        length: text.length,
      };
    },
  },

  {
    name: "estimate_reading_time",
    description:
      "Estimate how long it would take to read a tab's page, assuming 200 words per minute. Returns the word count and minutes.",
    parameters: {
      type: "object",
      properties: {
        tabId: { type: "integer", description: "The tab id from list_tabs." },
      },
      required: ["tabId"],
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const tab = await ctx.getTab(args.tabId);
      if (!tab) {
        throw new Error(
          `Tab ${args.tabId} not found. Call list_tabs to get valid ids.`
        );
      }
      const text = await ctx.getPageText(args.tabId);
      const words = text.trim().split(/\s+/).filter(Boolean).length;
      const minutes = Math.round((words / 200) * 10) / 10;
      return { tabId: args.tabId, title: tab.title || "(untitled)", words, minutes };
    },
  },

  {
    name: "close_tabs",
    description:
      "Close one or more tabs by id. Returns how many were closed. Only close tabs the user asked to close, or duplicates.",
    parameters: {
      type: "object",
      properties: {
        tabIds: {
          type: "array",
          items: { type: "integer" },
          minItems: 1,
          description: "Tab ids to close.",
        },
      },
      required: ["tabIds"],
      additionalProperties: false,
    },
    async execute(args, ctx) {
      if (!Array.isArray(args.tabIds) || args.tabIds.length === 0) {
        throw new Error("tabIds must be a non-empty array of integers.");
      }
      const tabs = await ctx.queryTabs();
      const known = new Set(tabs.map((t) => t.id));
      const missing = args.tabIds.filter((id) => !known.has(id));
      if (missing.length) {
        throw new Error(
          `Unknown tab id(s): ${missing.join(", ")}. Call list_tabs to get valid ids.`
        );
      }
      await ctx.removeTabs(args.tabIds);
      return { closed: args.tabIds.length, ids: args.tabIds };
    },
  },

  {
    name: "group_tabs",
    description:
      "Put a set of tabs into a named tab group. Returns the group id.",
    parameters: {
      type: "object",
      properties: {
        tabIds: {
          type: "array",
          items: { type: "integer" },
          minItems: 1,
          description: "Tab ids to group.",
        },
        name: { type: "string", description: "Group name." },
        color: {
          type: "string",
          enum: ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"],
          description: "Optional group color.",
        },
      },
      required: ["tabIds", "name"],
      additionalProperties: false,
    },
    async execute(args, ctx) {
      if (!Array.isArray(args.tabIds) || args.tabIds.length === 0) {
        throw new Error("tabIds must be a non-empty array of integers.");
      }
      const tabs = await ctx.queryTabs();
      const known = new Set(tabs.map((t) => t.id));
      const missing = args.tabIds.filter((id) => !known.has(id));
      if (missing.length) {
        throw new Error(
          `Unknown tab id(s): ${missing.join(", ")}. Call list_tabs to get valid ids.`
        );
      }
      const groupId = await ctx.groupTabs(args.tabIds, args.name, args.color);
      return { groupId, name: args.name, tabIds: args.tabIds };
    },
  },
];

// OpenAI-compatible tool schema list for the LLM request.
export function toolSchemas() {
  return TOOL_DEFS.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

export async function executeTool(name, args, ctx) {
  const def = TOOL_DEFS.find((t) => t.name === name);
  if (!def) {
    throw new Error(
      `Unknown tool "${name}". Available: ${TOOL_DEFS.map((t) => t.name).join(", ")}`
    );
  }
  return def.execute(args, ctx);
}
