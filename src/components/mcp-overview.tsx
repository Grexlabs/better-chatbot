"use client";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { MCPIcon } from "ui/mcp-icon";

import { NotionIcon } from "ui/notion-icon";
import { LinearIcon } from "ui/linear-icon";
import { PlaywrightIcon } from "ui/playwright-icon";
import { NeonIcon } from "ui/neon-icon";
import { StripeIcon } from "ui/stripe-icon";
import { CanvaIcon } from "ui/canva-icon";
import { PaypalIcon } from "ui/paypal-icon";
import { Button } from "ui/button";
import { AtlassianIcon } from "ui/atlassian-icon";
import { AsanaIcon } from "ui/asana-icon";
import { GithubIcon } from "ui/github-icon";
import { useState } from "react";
import { cn } from "lib/utils";

const FaviconImg = ({ domain, className }: { domain: string; className?: string }) => (
  <img
    src={`https://www.google.com/s2/favicons?domain=${domain}&sz=64`}
    alt=""
    className={className ?? "size-4"}
    loading="lazy"
  />
);

export const RECOMMENDED_MCPS = [
  {
    name: "github",
    label: "GitHub",
    config: {
      url: "https://api.githubcopilot.com/mcp/",
      headers: { Authorization: "Bearer ${input:your_github_mcp_pat}" },
    },
    icon: GithubIcon,
  },
  {
    name: "notion",
    label: "Notion",
    config: { url: "https://mcp.notion.com/mcp" },
    icon: NotionIcon,
  },
  {
    name: "linear",
    label: "Linear",
    config: { url: "https://mcp.linear.app/sse" },
    icon: LinearIcon,
  },
  {
    name: "playwright",
    label: "Playwright",
    config: { command: "npx", args: ["@playwright/mcp@latest"] },
    icon: PlaywrightIcon,
  },
  {
    name: "neon",
    label: "Neon",
    config: { url: "https://mcp.neon.tech/mcp" },
    icon: NeonIcon,
  },
  {
    name: "paypal",
    label: "Paypal",
    config: { url: "https://mcp.paypal.com/mcp" },
    icon: PaypalIcon,
  },
  {
    name: "stripe",
    label: "Stripe",
    config: { url: "https://mcp.stripe.com" },
    icon: StripeIcon,
  },
  {
    name: "canva",
    label: "Canva",
    config: { url: "https://mcp.canva.com/mcp" },
    icon: CanvaIcon,
  },
  {
    name: "atlassian",
    label: "Atlassian",
    icon: AtlassianIcon,
    config: { url: "https://mcp.atlassian.com/v1/sse" },
  },
  {
    name: "asana",
    label: "Asana",
    icon: AsanaIcon,
    config: { url: "https://mcp.asana.com/sse" },
  },
  {
    name: "supabase",
    label: "Supabase",
    config: { url: "https://mcp.supabase.com/mcp" },
    icon: () => <FaviconImg domain="supabase.com" />,
  },
  {
    name: "cloudflare",
    label: "Cloudflare",
    config: { url: "https://bindings.mcp.cloudflare.com/sse" },
    icon: () => <FaviconImg domain="cloudflare.com" />,
  },
  {
    name: "vercel",
    label: "Vercel",
    config: { url: "https://mcp.vercel.com/" },
    icon: () => <FaviconImg domain="vercel.com" />,
  },
  {
    name: "netlify",
    label: "Netlify",
    config: { url: "https://netlify-mcp.netlify.app/mcp" },
    icon: () => <FaviconImg domain="netlify.com" />,
  },
  {
    name: "sentry",
    label: "Sentry",
    config: { url: "https://mcp.sentry.dev/sse" },
    icon: () => <FaviconImg domain="sentry.io" />,
  },
  {
    name: "airtable",
    label: "Airtable",
    config: { url: "https://mcp.airtable.com/mcp" },
    icon: () => <FaviconImg domain="airtable.com" />,
  },
  {
    name: "monday",
    label: "Monday",
    config: { url: "https://mcp.monday.com/sse" },
    icon: () => <FaviconImg domain="monday.com" />,
  },
  {
    name: "webflow",
    label: "Webflow",
    config: { url: "https://mcp.webflow.com/sse" },
    icon: () => <FaviconImg domain="webflow.com" />,
  },
  {
    name: "hubspot",
    label: "HubSpot",
    config: { url: "https://app.hubspot.com/mcp/v1/http" },
    icon: () => <FaviconImg domain="hubspot.com" />,
  },
  {
    name: "intercom",
    label: "Intercom",
    config: { url: "https://mcp.intercom.com/sse" },
    icon: () => <FaviconImg domain="intercom.com" />,
  },
  {
    name: "prisma",
    label: "Prisma",
    config: { url: "https://mcp.prisma.io/mcp" },
    icon: () => <FaviconImg domain="prisma.io" />,
  },
  {
    name: "box",
    label: "Box",
    config: { url: "https://mcp.box.com" },
    icon: () => <FaviconImg domain="box.com" />,
  },
  {
    name: "attio",
    label: "Attio",
    config: { url: "https://mcp.attio.com/mcp" },
    icon: () => <FaviconImg domain="attio.com" />,
  },
  {
    name: "wix",
    label: "Wix",
    config: { url: "https://mcp.wix.com/sse" },
    icon: () => <FaviconImg domain="wix.com" />,
  },
  {
    name: "square",
    label: "Square",
    config: { url: "https://mcp.squareup.com/sse" },
    icon: () => <FaviconImg domain="squareup.com" />,
  },
  {
    name: "ramp",
    label: "Ramp",
    config: { url: "https://ramp-mcp-remote.ramp.com/mcp" },
    icon: () => <FaviconImg domain="ramp.com" />,
  },
  {
    name: "plaid",
    label: "Plaid",
    config: { url: "https://api.dashboard.plaid.com/mcp/sse" },
    icon: () => <FaviconImg domain="plaid.com" />,
  },
  {
    name: "firecrawl",
    label: "Firecrawl",
    config: { url: "https://mcp.firecrawl.dev/{FIRECRAWL_API_KEY}/sse" },
    icon: () => <FaviconImg domain="firecrawl.dev" />,
  },
  {
    name: "apify",
    label: "Apify",
    config: { url: "https://mcp.apify.com" },
    icon: () => <FaviconImg domain="apify.com" />,
  },
  {
    name: "deepwiki",
    label: "DeepWiki",
    config: { url: "https://mcp.deepwiki.com/sse" },
    icon: () => <FaviconImg domain="deepwiki.com" />,
  },
  {
    name: "exa",
    label: "Exa",
    config: { url: "https://mcp.exa.ai/mcp" },
    icon: () => <FaviconImg domain="exa.ai" />,
  },
  {
    name: "huggingface",
    label: "HuggingFace",
    config: { url: "https://hf.co/mcp" },
    icon: () => <FaviconImg domain="huggingface.co" />,
  },
  {
    name: "cloudinary",
    label: "Cloudinary",
    config: { url: "https://asset-management.mcp.cloudinary.com/sse" },
    icon: () => <FaviconImg domain="cloudinary.com" />,
  },
  {
    name: "grafbase",
    label: "Grafbase",
    config: { url: "https://api.grafbase.com/mcp" },
    icon: () => <FaviconImg domain="grafbase.com" />,
  },
  {
    name: "instantdb",
    label: "InstantDB",
    config: { url: "https://mcp.instantdb.com/mcp" },
    icon: () => <FaviconImg domain="instantdb.com" />,
  },
  {
    name: "jam",
    label: "Jam",
    config: { url: "https://mcp.jam.dev/mcp" },
    icon: () => <FaviconImg domain="jam.dev" />,
  },
  {
    name: "thoughtspot",
    label: "ThoughtSpot",
    config: { url: "https://agent.thoughtspot.app/mcp" },
    icon: () => <FaviconImg domain="thoughtspot.com" />,
  },
  {
    name: "stackoverflow",
    label: "StackOverflow",
    config: { url: "https://mcp.stackoverflow.com" },
    icon: () => <FaviconImg domain="stackoverflow.com" />,
  },
  {
    name: "zapier",
    label: "Zapier",
    config: { url: "https://mcp.zapier.com/api/mcp/mcp" },
    icon: () => <FaviconImg domain="zapier.com" />,
  },
  {
    name: "fireflies",
    label: "Fireflies",
    config: { url: "https://api.fireflies.ai/mcp" },
    icon: () => <FaviconImg domain="fireflies.ai" />,
  },
  {
    name: "morningstar",
    label: "Morningstar",
    config: { url: "https://mcp.morningstar.com/mcp" },
    icon: () => <FaviconImg domain="morningstar.com" />,
  },
  {
    name: "dodo-payments",
    label: "Dodo Payments",
    config: { url: "https://mcp.dodopayments.com/sse" },
    icon: () => <FaviconImg domain="dodopayments.com" />,
  },
  {
    name: "egnyte",
    label: "Egnyte",
    config: { url: "https://mcp-server.egnyte.com/sse" },
    icon: () => <FaviconImg domain="egnyte.com" />,
  },
  {
    name: "port",
    label: "Port",
    config: { url: "https://mcp.port.io/v1" },
    icon: () => <FaviconImg domain="port.io" />,
  },
  {
    name: "close",
    label: "Close",
    config: { url: "https://mcp.close.com/mcp" },
    icon: () => <FaviconImg domain="close.com" />,
  },
  {
    name: "tally",
    label: "Tally",
    config: { url: "https://api.tally.so/mcp" },
    icon: () => <FaviconImg domain="tally.so" />,
  },
  {
    name: "google-bigquery",
    label: "Google BigQuery",
    config: { url: "https://bigquery.googleapis.com/mcp" },
    icon: () => <FaviconImg domain="cloud.google.com" />,
  },
  {
    name: "google-maps",
    label: "Google Maps",
    config: { url: "https://mapstools.googleapis.com/mcp" },
    icon: () => <FaviconImg domain="developers.google.com" />,
  },
  {
    name: "aws",
    label: "AWS",
    config: { url: "https://knowledge-mcp.global.api.aws" },
    icon: () => <FaviconImg domain="aws.amazon.com" />,
  },
  {
    name: "wolfram",
    label: "Wolfram",
    config: { url: "https://agenttools.wolfram.com/mcp" },
    icon: () => <FaviconImg domain="wolfram.com" />,
  },
  {
    name: "composio",
    label: "Composio",
    config: { url: "https://rube.app/mcp" },
    icon: () => <FaviconImg domain="composio.dev" />,
  },
  {
    name: "recap",
    label: "Recap",
    config: { url: "https://mcp.recap.dev/mcp" },
    icon: () => <FaviconImg domain="recap.dev" />,
  },
  {
    name: "openzeppelin",
    label: "OpenZeppelin",
    config: { url: "https://mcp.openzeppelin.com/contracts/solidity/mcp" },
    icon: () => <FaviconImg domain="openzeppelin.com" />,
  },
  {
    name: "needle",
    label: "Needle",
    config: { url: "https://mcp.needle-ai.com/mcp" },
    icon: () => <FaviconImg domain="needle-ai.com" />,
  },
  {
    name: "manifold",
    label: "Manifold",
    config: { url: "https://api.manifold.markets/v0/mcp" },
    icon: () => <FaviconImg domain="manifold.markets" />,
  },
];

export function MCPOverview() {
  const t = useTranslations("MCP");
  const [connectingId, setConnectingId] = useState<string | null>(null);

  const handleMcpClick = (
    e: React.MouseEvent,
    mcp: (typeof RECOMMENDED_MCPS)[number],
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setConnectingId(mcp.name);

    const params = new URLSearchParams();
    params.set("name", mcp.name);
    params.set("config", JSON.stringify(mcp.config));

    setTimeout(() => {
      window.location.href = `/mcp/create?${params.toString()}`;
    }, 300);
  };

  return (
    <div className="flex flex-col gap-4 px-2 md:px-0">
      <div className="rounded-xl border bg-card p-4 md:p-8 text-center relative group transition-all duration-300">
        <div className="flex flex-col items-center justify-center space-y-2 md:space-y-3 mb-4 md:mb-6">
          <div className="size-10 md:size-12 rounded-full bg-primary/10 flex items-center justify-center">
            <MCPIcon className="fill-primary size-5 md:size-6" />
          </div>
          <h3 className="text-lg md:text-2xl font-bold">
            {t("overviewTitle")}
          </h3>
          <p className="text-muted-foreground max-w-md text-xs md:text-sm">
            {t("overviewDescription")}
          </p>
          <Link href="/mcp/create" className="inline-flex">
            <Button className="font-semibold gap-2 text-sm" size="sm">
              {t("addMcpServer")}
              <ArrowUpRight className="size-3.5" />
            </Button>
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-1.5 md:gap-2">
          {RECOMMENDED_MCPS.map((mcp) => {
            const Icon = mcp.icon;
            const isConnecting = connectingId === mcp.name;
            return (
              <button
                key={mcp.name}
                onClick={(e) => handleMcpClick(e, mcp)}
                disabled={isConnecting}
                className={cn(
                  "flex items-center gap-1.5 md:gap-2 px-2 md:px-3 py-1.5 md:py-2 rounded-lg border text-left text-xs md:text-sm transition-all duration-200",
                  "hover:bg-accent/50 hover:border-accent-foreground/20 hover:shadow-sm",
                  "active:scale-[0.98]",
                  isConnecting && "bg-accent border-primary/50 animate-pulse",
                )}
              >
                <div className="size-6 md:size-7 rounded bg-background border flex items-center justify-center shrink-0">
                  <Icon className="size-3 md:size-3.5" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-medium truncate text-xs">{mcp.label}</span>
                  {isConnecting ? (
                    <span className="text-[9px] text-primary flex items-center gap-0.5">
                      <span className="size-1 rounded-full bg-primary animate-pulse" />
                      Connecting...
                    </span>
                  ) : (
                    <span className="text-[9px] text-muted-foreground">
                      {"command" in mcp.config ? "Local" : "OAuth"}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
