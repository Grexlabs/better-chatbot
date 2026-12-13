import { tool as createTool } from "ai";
import { JSONSchema7 } from "json-schema";
import { jsonSchemaToZod } from "lib/json-schema-to-zod";
import { safe } from "ts-safe";

const webScrapSchema: JSONSchema7 = {
  type: "object",
  properties: {
    url: {
      type: "string",
      description:
        "The URL to scrape (view-source style). Returns the full text content of the page.",
    },
    maxChars: {
      type: "number",
      description: "Maximum characters to return (default 15000)",
      default: 15000,
      minimum: 1000,
      maximum: 50000,
    },
  },
  required: ["url"],
};

function stripHtml(html: string): string {
  // Remove script and style tags
  let text = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  text = text.replace(/<style[\s\S]*?<\/style>/gi, "");
  text = text.replace(/<noscript[\s\S]*?<\/noscript>/gi, "");

  // Remove HTML comments
  text = text.replace(/<!--[\s\S]*?-->/g, "");

  // Convert common elements
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/p>/gi, "\n\n");
  text = text.replace(/<\/div>/gi, "\n");
  text = text.replace(/<\/h[1-6]>/gi, "\n\n");
  text = text.replace(/<\/li>/gi, "\n");
  text = text.replace(/<\/tr>/gi, "\n");
  text = text.replace(/<\/td>/gi, " | ");
  text = text.replace(/<\/th>/gi, " | ");

  // Remove remaining HTML tags
  text = text.replace(/<[^>]+>/g, "");

  // Decode HTML entities
  text = text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code)));

  // Clean up whitespace
  text = text.replace(/[ \t]+/g, " ");
  text = text.replace(/\n\s*\n\s*\n/g, "\n\n");
  text = text.trim();

  return text;
}

export const webScrapTool = createTool({
  description:
    "Scrape and extract text content from any URL (like view-source). Returns the full readable text of a web page. Use this to read articles, documentation, or any web page content.",
  inputSchema: jsonSchemaToZod(webScrapSchema),
  execute: async ({ url, maxChars = 15000 }) => {
    return safe(async () => {
      // Validate URL
      try {
        new URL(url);
      } catch {
        return {
          isError: true,
          error: `Invalid URL: ${url}`,
          solution:
            "Please provide a valid URL starting with http:// or https://",
        };
      }

      const response = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        return {
          isError: true,
          error: `HTTP ${response.status}: ${response.statusText}`,
          solution: `The page returned an error. It may be down, blocked, or require authentication.`,
        };
      }

      const contentType = response.headers.get("content-type") || "";
      const html = await response.text();

      // Extract title
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch
        ? titleMatch[1].replace(/&amp;/g, "&").trim()
        : "";

      // Extract meta description
      const metaMatch = html.match(
        /<meta[^>]*name="description"[^>]*content="([^"]*)"/i,
      );
      const description = metaMatch ? metaMatch[1].trim() : "";

      // Strip HTML and get text content
      const textContent = stripHtml(html);
      const truncated =
        textContent.length > maxChars
          ? textContent.slice(0, maxChars) + "\n\n[Content truncated...]"
          : textContent;

      return {
        url,
        title,
        description,
        contentLength: textContent.length,
        content: truncated,
        contentType,
        guide:
          "Use this scraped web page content to answer the user's question. Summarize the key information found on the page.",
      };
    })
      .ifFail((e) => ({
        isError: true,
        error: e.message,
        solution:
          "Failed to scrape the URL. The page may be blocked, require authentication, or be unreachable.",
      }))
      .unwrap();
  },
});
