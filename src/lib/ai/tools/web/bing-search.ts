import { tool as createTool } from "ai";
import { JSONSchema7 } from "json-schema";
import { jsonSchemaToZod } from "lib/json-schema-to-zod";
import { safe } from "ts-safe";

interface BingResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  favicon: string;
}

function fetchRSS(url: string): Promise<string> {
  return fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/138.0 Safari/537.36",
      Accept: "application/rss+xml",
    },
    signal: AbortSignal.timeout(15000),
  })
    .then((r) => r.text())
    .catch(() => "");
}

function parseRSS(xml: string): BingResult[] {
  const results: BingResult[] = [];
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

function uniqBy(arr: BingResult[], key: keyof BingResult) {
  const seen = new Set();
  return arr.filter((item) => {
    const val = item[key];
    if (seen.has(val)) return false;
    seen.add(val);
    return true;
  });
}

const bingSearchSchema: JSONSchema7 = {
  type: "object",
  properties: {
    query: {
      type: "string",
      description: "Search query",
    },
    count: {
      type: "number",
      description: "Number of results to return (1-20)",
      default: 10,
      minimum: 1,
      maximum: 20,
    },
    region: {
      type: "string",
      description: "2-letter country code for region-specific results (e.g. 'IN' for India, 'US' for USA). Default: IN (India)",
      default: "IN",
    },
  },
  required: ["query"],
};

export const bingSearchTool = createTool({
  description:
    "Search the web using Bing (India region by default). Returns web + news results with titles, URLs, and snippets. Use for finding information, news, or any web content. Supports region parameter for localized results.",
  inputSchema: jsonSchemaToZod(bingSearchSchema),
  execute: async ({ query, count = 10, region = "IN" }) => {
    return safe(async () => {
      const limitedCount = Math.min(count, 20);
      const r = String(region).toUpperCase();
      const mkt = `en-${r}`;
      const webUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${limitedCount}&first=1&format=rss&mkt=${mkt}&setmkt=${mkt.toLowerCase()}&setlang=en&cc=${r}`;
      const newsUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&mkt=${mkt}&setmkt=${mkt.toLowerCase()}&setlang=en&cc=${r}`;

      const [webXml, newsXml] = await Promise.all([
        fetchRSS(webUrl),
        fetchRSS(newsUrl),
      ]);

      const webItems = parseRSS(webXml);
      const newsItems = parseRSS(newsXml);
      const bingResults = uniqBy([...webItems, ...newsItems], "url").slice(
        0,
        limitedCount,
      );

      // Map to Exa-compatible format for UI rendering
      const results = bingResults.map((r, i) => ({
        id: `bing-${i}`,
        title: r.title,
        url: r.url,
        publishedDate: "",
        author: r.domain,
        text: r.snippet,
        image: undefined as string | undefined,
        favicon: r.favicon,
        score: undefined as number | undefined,
      }));

      return {
        requestId: `bing-${Date.now()}`,
        autopromptString: query,
        resolvedSearchType: "web",
        results,
        query,
        totalResults: results.length,
        guide: `Use these Bing search results to answer the user's question. Summarize the key findings.`,
      };
    })
      .ifFail((e) => ({
        isError: true,
        error: e.message,
        solution:
          "A Bing search error occurred. Explain the error to the user and try to help based on your existing knowledge.",
      }))
      .unwrap();
  },
});
