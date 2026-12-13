import { tool as createTool } from "ai";
import { z } from "zod";

interface SearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  favicon: string;
}

function uniqBy(arr: SearchResult[], key: keyof SearchResult) {
  const seen = new Set();
  return arr.filter((item) => {
    const val = item[key];
    if (seen.has(val)) return false;
    seen.add(val);
    return true;
  });
}

function fetchRSS(url: string): Promise<string> {
  return fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; BetterChatbot-Search/1.0)",
      Accept: "application/rss+xml",
    },
    signal: AbortSignal.timeout(15000),
  })
    .then((r) => r.text())
    .catch(() => "");
}

function parseRSS(xml: string): SearchResult[] {
  const results: SearchResult[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let itemMatch;
  while ((itemMatch = itemRegex.exec(xml)) !== null) {
    const item = itemMatch[1];
    const title = (item.match(/<title>(.*?)<\/title>/) || [])[1] || "";
    const link = (item.match(/<link>(.*?)<\/link>/) || [])[1] || "";
    const description =
      (item.match(/<description>(.*?)<\/description>/) || [])[1] || "";
    if (link) {
      let domain = "";
      try {
        domain = new URL(link).hostname;
      } catch {}
      results.push({
        title: title
          .replace(/<!\[CDATA\[(.*?)\]\]>/g, "$1")
          .replace(/<[^>]+>/g, ""),
        url: link,
        domain,
        favicon: `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
        snippet: description
          .replace(/<!\[CDATA\[(.*?)\]\]>/g, "$1")
          .replace(/<[^>]+>/g, ""),
      });
    }
  }
  return results;
}

async function bingSearch(
  query: string,
  maxResults: number,
): Promise<SearchResult[]> {
  const webUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=10&first=1&format=rss`;
  const newsUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;

  const [webXml, newsXml] = await Promise.all([
    fetchRSS(webUrl),
    fetchRSS(newsUrl),
  ]);

  const webItems = parseRSS(webXml);
  const newsItems = parseRSS(newsXml);

  return uniqBy([...webItems, ...newsItems], "url").slice(0, maxResults);
}

function generateResultsSummary(results: SearchResult[]): string {
  if (results.length === 0) return "No results found.";
  let summary = `Found ${results.length} results:\n\n`;
  results.forEach((result, index) => {
    summary += `${index + 1}. ${result.title}\n   URL: ${result.url}\n   Snippet: ${result.snippet}\n\n`;
  });
  return summary;
}

export const googleSearchSchema = z.object({
  query: z.string().describe("The search query to find relevant information"),
  maxResults: z
    .number()
    .default(5)
    .describe("Maximum number of results to return (max 20)"),
});

export const googleSearchTool = createTool({
  description:
    "Search the web using Bing to find current information. Use this when you need up-to-date facts, recent events, documentation, or any information that might not be in your training data.",
  inputSchema: googleSearchSchema,
  execute: async ({ query, maxResults }) => {
    const limitedResults = Math.min(maxResults, 20);
    console.log(
      `[Bing Search] Searching for: "${query}" (max ${limitedResults} results)`,
    );

    try {
      const results = await bingSearch(query, limitedResults);
      const summary = generateResultsSummary(results);
      console.log(`[Bing Search] Found ${results.length} results`);
      return { summary, results };
    } catch (error) {
      console.error("[Bing Search] Error:", error);
      return { summary: `Search error: ${error}`, results: [] };
    }
  },
});

export const googleSearchToolForWorkflow = createTool({
  description: "Search the web using Bing to find information.",
  inputSchema: googleSearchSchema,
  execute: async ({ query, maxResults }) => {
    const limitedResults = Math.min(maxResults, 20);
    try {
      const results = await bingSearch(query, limitedResults);
      return { results, summary: generateResultsSummary(results) };
    } catch (error) {
      return { summary: `Search error: ${error}`, results: [] };
    }
  },
});
