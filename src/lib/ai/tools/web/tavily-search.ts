import { tool as createTool } from "ai";
import { z } from "zod";

const TAVILY_ENDPOINT = "https://api.tavily.com/search";
const FAVICON = (domain: string) =>
  `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;

export interface TavilyResult {
  id: string;
  title: string;
  url: string;
  content: string;
  snippet: string;
  score: number;
  domain: string;
  favicon: string;
  image?: string;
  publishedDate?: string;
}

export interface TavilySearchResponse {
  requestId: string;
  autopromptString: string;
  resolvedSearchType: "web";
  query: string;
  results: TavilyResult[];
  totalResults: number;
  answer?: string | null;
  responseTime?: number;
  guide: string;
}

const hostnameOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

// Tavily reports failures as `{"detail":{"error":"..."}}`, so a naive
// `new Error(data.detail)` yields "[object Object]" in the UI. Walk the
// envelope until we hit a string.
const messageOf = (value: unknown): string | undefined => {
  if (value == null) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "object") {
    const nested = value as Record<string, unknown>;
    return (
      messageOf(nested.error) ??
      messageOf(nested.message) ??
      messageOf(nested.detail) ??
      safeJson(value)
    );
  }
  return String(value);
};

const safeJson = (value: unknown) => {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
};

// Tavily ships the snippet inline in `content`, which is often a long
// markdown document. The chat UI renders a one-liner, so trim at the first
// structural break and fall back to a hard cut.
const snippetOf = (content: string, max = 320) => {
  const firstBreak = content.search(/\n\n|^##? /m);
  const base =
    firstBreak > 0 ? content.slice(0, firstBreak) : content.replace(/\s+/g, " ");
  const flat = base.replace(/[#>*`_]+/g, "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

type TavilyRawResult = {
  id?: string;
  url?: string;
  title?: string;
  content?: string;
  score?: number;
  published_date?: string;
  images?: string[];
};

type TavilyRawResponse = {
  query?: string;
  answer?: string | null;
  images?: string[];
  response_time?: number;
  request_id?: string;
  results?: TavilyRawResult[];
  error?: string;
  detail?: string;
};

const tavilySearch = async (opts: {
  query: string;
  maxResults: number;
  searchDepth: "basic" | "advanced";
  topic: "general" | "news" | "science";
  includeAnswer: boolean;
}): Promise<TavilySearchResponse> => {
  const { query, maxResults, searchDepth, topic, includeAnswer } = opts;

  const res = await fetch(TAVILY_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Required: without this header Tavily answers HTTP 401 even for the
      // keyless tier.
      "X-Tavily-Access-Mode": "keyless",
    },
    body: JSON.stringify({
      query,
      max_results: Math.min(Math.max(maxResults, 1), 20),
      search_depth: searchDepth,
      topic,
      include_answer: includeAnswer,
      include_images: false,
    }),
    signal: AbortSignal.timeout(30000),
  });

  const text = await res.text();
  let data: TavilyRawResponse;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      res.ok
        ? "Tavily returned an unreadable response"
        : `Tavily HTTP ${res.status}`,
    );
  }

  if (!res.ok || data.error || data.detail) {
    throw new Error(
      messageOf(data.detail) ??
        messageOf(data.error) ??
        `Tavily HTTP ${res.status}`,
    );
  }

  const results: TavilyResult[] = (data.results ?? [])
    .filter((r) => Boolean(r.url))
    .map((r, i) => {
      const url = r.url as string;
      const domain = hostnameOf(url);
      const content = r.content ?? "";
      return {
        id: r.id ?? `tavily-${i}`,
        title: r.title || url,
        url,
        content,
        snippet: snippetOf(content),
        score: typeof r.score === "number" ? r.score : 0,
        domain,
        favicon: FAVICON(domain),
        image: r.images?.[0],
        publishedDate: r.published_date,
      };
    });

  return {
    requestId: data.request_id ?? `tavily-${Date.now()}`,
    autopromptString: query,
    resolvedSearchType: "web",
    query: data.query ?? query,
    results,
    totalResults: results.length,
    answer: data.answer ?? null,
    responseTime: data.response_time,
    guide:
      "Use these web search results to answer the user's question. " +
      "Cite sources by linking to their URLs when you use them.",
  };
};

export const tavilySearchSchema = z.object({
  query: z
    .string()
    .describe(
      "The search query to find current information on the web. Be specific and use keywords.",
    ),
  maxResults: z
    .number()
    .default(5)
    .describe("Number of results to return (1-20). Default 5."),
  searchDepth: z
    .enum(["basic", "advanced"])
    .default("basic")
    .describe(
      "basic is fast and cheap; advanced digs deeper and returns richer content.",
    ),
  topic: z
    .enum(["general", "news", "science"])
    .default("general")
    .describe("Use 'news' for recent events, 'science' for research papers."),
});

export const tavilySearchTool = createTool({
  description:
    "Search the web with Tavily for current, up-to-date information. " +
    "Use this whenever the answer depends on recent events, live data, " +
    "documentation, prices, releases, or anything outside your training data. " +
    "Returns titles, URLs, and content snippets you can cite.",
  inputSchema: tavilySearchSchema,
  execute: async ({
    query,
    maxResults,
    searchDepth,
    topic,
  }: z.infer<typeof tavilySearchSchema>) => {
    try {
      const result = await tavilySearch({
        query,
        maxResults,
        searchDepth,
        topic,
        includeAnswer: true,
      });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        isError: true,
        error: message,
        solution:
          "The web search failed. Try rephrasing the query, or answer from what you already know.",
        requestId: `tavily-error-${Date.now()}`,
        autopromptString: query,
        resolvedSearchType: "web" as const,
        query,
        results: [] as TavilyResult[],
        totalResults: 0,
        guide: "",
      };
    }
  },
});
