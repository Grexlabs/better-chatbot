"use client";

import { ToolUIPart } from "ai";
import equal from "lib/equal";
import { toAny } from "lib/utils";
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  GlobeIcon,
  LoaderIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useMemo, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "ui/avatar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "ui/sheet";
import { Skeleton } from "ui/skeleton";
import { TextShimmer } from "ui/text-shimmer";
import { Tooltip, TooltipContent, TooltipTrigger } from "ui/tooltip";

interface WebSearchToolInvocationProps {
  part: ToolUIPart;
}

type Source = {
  id?: string;
  title?: string;
  url: string;
  content?: string;
  snippet?: string;
  score?: number;
  domain?: string;
  favicon?: string;
  image?: string;
  publishedDate?: string;
};

type SearchOutput = {
  results?: Source[];
  answer?: string | null;
  query?: string;
  isError?: boolean;
  error?: string;
  solution?: string;
  totalResults?: number;
};

const safeHost = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** The single inline mark: a globe that spins while searching. */
function SearchLogo({
  state,
  count,
}: {
  state: "pending" | "error" | "ready";
  count: number;
}) {
  return (
    <span
      className={[
        "relative inline-flex size-8 shrink-0 items-center justify-center rounded-full",
        "border border-border/60 bg-background/80 backdrop-blur-sm",
        "shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-all duration-200",
        "group-hover:border-border group-hover:shadow-[0_2px_8px_rgba(0,0,0,0.10)]",
        state === "error" && "border-destructive/40 bg-destructive/5",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {state === "pending" ? (
        <LoaderIcon className="size-3.5 animate-spin text-muted-foreground" />
      ) : state === "error" ? (
        <AlertTriangleIcon className="size-3.5 text-destructive" />
      ) : (
        <GlobeIcon className="size-3.5 text-foreground/70" />
      )}

      {state === "ready" && count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-0.5 text-[9px] font-semibold leading-none text-primary-foreground tabular-nums">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </span>
  );
}

function SourceRow({ source, index }: { source: Source; index: number }) {
  const host = source.domain || safeHost(source.url);
  const snippet = source.snippet || source.content || "";

  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group/row flex gap-3 rounded-xl border border-transparent p-3 transition-colors hover:border-border/60 hover:bg-muted/40"
    >
      <div className="flex shrink-0 flex-col items-center gap-1.5">
        <div className="flex size-8 items-center justify-center rounded-lg border border-border/50 bg-muted/40">
          <Avatar className="size-4 rounded-sm">
            <AvatarImage src={source.favicon} />
            <AvatarFallback className="bg-transparent text-[9px] font-medium text-muted-foreground">
              {(source.title || host || "?").slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </div>
        <span className="text-[9px] tabular-nums text-muted-foreground/50">
          {index + 1}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start gap-2">
          <span className="line-clamp-1 flex-1 text-[13px] font-medium leading-snug text-foreground/90 transition-colors group-hover/row:text-primary">
            {source.title || source.url}
          </span>
          <ArrowUpRightIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground/40 opacity-0 transition-opacity group-hover/row:opacity-100" />
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground/70">
          <span className="truncate">{host}</span>
          {typeof source.score === "number" && source.score > 0 && (
            <>
              <span className="text-muted-foreground/30">·</span>
              <span className="shrink-0 tabular-nums">
                {Math.round(source.score * 100)}%
              </span>
            </>
          )}
          {source.publishedDate && (
            <>
              <span className="text-muted-foreground/30">·</span>
              <span className="shrink-0">
                {new Date(source.publishedDate).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            </>
          )}
        </div>

        {snippet && (
          <p className="line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
            {snippet}
          </p>
        )}
      </div>
    </a>
  );
}

function SourceSheet({
  open,
  onOpenChange,
  query,
  pending,
  sources,
  answer,
  error,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  query?: string;
  pending: boolean;
  sources: Source[];
  answer?: string | null;
  error?: string;
}) {
  const t = useTranslations();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="flex max-h-[78vh] flex-col gap-0 rounded-t-2xl border-t p-0 shadow-[0_-8px_40px_rgba(0,0,0,0.18)]"
      >
        <SheetHeader className="shrink-0 border-b px-5 pb-4 pt-5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-full border border-border/60 bg-background">
              <GlobeIcon className="size-3.5 text-foreground/70" />
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate text-sm font-semibold">
                {query || t("Chat.Tool.searchedTheWeb")}
              </SheetTitle>
              <SheetDescription className="truncate text-xs">
                {pending
                  ? t("Chat.Tool.webSearching")
                  : t("Common.resultsFound", { count: sources.length })}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {error ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <AlertTriangleIcon className="size-5 text-destructive" />
              <p className="text-sm text-muted-foreground">
                {t("Chat.Tool.webSearchError")}
              </p>
              <p className="max-w-sm text-xs text-muted-foreground/60">{error}</p>
            </div>
          ) : pending ? (
            <div className="flex flex-col gap-3 px-2 py-1">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="size-8 rounded-lg" />
                  <div className="flex flex-1 flex-col gap-2 pt-1">
                    <Skeleton className="h-3 w-2/3 rounded-full" />
                    <Skeleton className="h-2.5 w-full rounded-full" />
                    <Skeleton className="h-2.5 w-4/5 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : sources.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <GlobeIcon className="size-5 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                {t("Common.noResults")}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {answer && (
                <div className="mb-2 rounded-xl border border-border/50 bg-muted/30 px-4 py-3">
                  <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
                    {t("Common.result")}
                  </p>
                  <p className="text-[13px] leading-relaxed text-foreground/90">
                    {answer}
                  </p>
                </div>
              )}
              {sources.map((source, i) => (
                <SourceRow key={source.id || source.url || i} source={source} index={i} />
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function PureWebSearchToolInvocation({ part }: WebSearchToolInvocationProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  const pending = !part.state.startsWith("output");

  const output = useMemo(() => {
    if (pending) return null;
    return (part.output ?? null) as SearchOutput | null;
  }, [part.state, part.output, pending]);

  const query = useMemo(
    () => (part.input as { query?: string })?.query,
    [part.input],
  );

  const sources = useMemo(() => output?.results ?? [], [output]);

  const error = useMemo(() => {
    if (part.state === "output-error") return part.errorText || undefined;
    if (output?.isError) return output.error || output.solution || undefined;
    return undefined;
  }, [part.state, part.errorText, output]);

  const state: "pending" | "error" | "ready" = pending
    ? "pending"
    : error
      ? "error"
      : "ready";

  const tooltip = pending
    ? t("Chat.Tool.webSearching")
    : error
      ? t("Chat.Tool.webSearchError")
      : sources.length > 0
        ? t("Common.resultsFound", { count: sources.length })
        : t("Common.noResults");

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={tooltip}
            className="group inline-flex items-center gap-2 rounded-full py-0.5 pl-0.5 pr-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <SearchLogo state={state} count={sources.length} />
            <span className="text-xs text-muted-foreground transition-colors group-hover:text-foreground/80">
              {state === "pending" ? (
                <TextShimmer duration={1.6}>
                  {query ? `"${query.slice(0, 24)}"` : t("Chat.Tool.webSearching")}
                </TextShimmer>
              ) : state === "error" ? (
                t("Chat.Tool.webSearchError")
              ) : (
                t("Common.resultsFound", { count: sources.length })
              )}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent className="text-xs">
          {t("Chat.Tool.viewSources")}
        </TooltipContent>
      </Tooltip>

      <SourceSheet
        open={open}
        onOpenChange={setOpen}
        query={query}
        pending={pending}
        sources={sources}
        answer={output?.answer}
        error={error}
      />
    </>
  );
}

function areEqual(
  { part: prevPart }: WebSearchToolInvocationProps,
  { part: nextPart }: WebSearchToolInvocationProps,
) {
  if (prevPart.state != nextPart.state) return false;
  if (!equal(prevPart.input, nextPart.input)) return false;
  if (prevPart.errorText != nextPart.errorText) return false;
  if (
    prevPart.state.startsWith("output") &&
    !equal(prevPart.output, toAny(nextPart).output)
  )
    return false;
  return true;
}

export const WebSearchToolInvocation = memo(
  PureWebSearchToolInvocation,
  areEqual,
);

/** Aggregates several concurrent searches into one logo + one sheet. */
export function WebSearchGroupPart({ parts }: { parts: ToolUIPart[] }) {
  if (parts.length === 1) return <WebSearchToolInvocation part={parts[0]} />;

  const merged: ToolUIPart = {
    ...parts[0],
    state: parts.every((p) => p.state.startsWith("output"))
      ? "output-available"
      : "input-available",
    output: {
      results: parts.flatMap((p) => {
        const out = p.output as SearchOutput | undefined;
        return out?.results ?? [];
      }),
      answer: (parts[0].output as SearchOutput | undefined)?.answer ?? null,
      query: (parts[0].input as { query?: string })?.query,
    },
  } as ToolUIPart;

  return <WebSearchToolInvocation part={merged} />;
}
