"use client";

import { useState, memo, useEffect, useRef, useMemo } from "react";
import { ToolUIPart } from "ai";
import {
  ExternalLink,
  Copy,
  Check,
  Eye,
  Code,
  ChevronDown,
  ChevronUp,
  X,
  FolderOpen,
  Download,
} from "lucide-react";
import { Button } from "ui/button";
import { cn } from "lib/utils";
import { toast } from "sonner";

interface FileGenToolInvocationProps {
  part: ToolUIPart;
  toolType?: "create" | "edit" | "delete" | "move" | "copy";
  isFolder?: boolean;
}

function getFileTitle(input: any): string {
  const path =
    input?.filePath ||
    input?.path ||
    input?.filename ||
    input?.directoryPath ||
    "";
  if (path) {
    const parts = path.replace(/\/$/, "").split("/");
    return parts[parts.length - 1] || "Folder";
  }
  return "File";
}

function getActionLabel(toolName: string, isPending: boolean): string {
  if (isPending) {
    if (toolName.includes("delete")) return "Deleting...";
    if (toolName.includes("edit")) return "Editing...";
    if (toolName.includes("move")) return "Moving...";
    if (toolName.includes("copy")) return "Copying...";
    return "Creating...";
  }
  if (toolName.includes("delete")) return "Deleted";
  if (toolName.includes("edit")) return "Edited";
  if (toolName.includes("move")) return "Moved";
  if (toolName.includes("copy")) return "Copied";
  return "Created";
}

function isPreviewable(filename: string): boolean {
  const ext = filename.split(".").pop()?.toLowerCase();
  return ["html", "htm", "svg"].includes(ext || "");
}

function isEditTool(toolName: string): boolean {
  return toolName.includes("edit");
}

function computeDiff(oldText: string, newText: string) {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");

  // Simple line-by-line diff using LCS-like approach
  const lcs: number[][] = Array(oldLines.length + 1)
    .fill(null)
    .map(() => Array(newLines.length + 1).fill(0));

  for (let i = 1; i <= oldLines.length; i++) {
    for (let j = 1; j <= newLines.length; j++) {
      if (oldLines[i - 1] === newLines[j - 1]) {
        lcs[i][j] = lcs[i - 1][j - 1] + 1;
      } else {
        lcs[i][j] = Math.max(lcs[i - 1][j], lcs[i][j - 1]);
      }
    }
  }

  // Backtrack to find diff
  let i = oldLines.length;
  let j = newLines.length;
  const result: {
    type: "removed" | "added" | "context";
    line: string;
    oldNum?: number;
    newNum?: number;
  }[] = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
      result.unshift({
        type: "context",
        line: oldLines[i - 1],
        oldNum: i,
        newNum: j,
      });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || lcs[i][j - 1] >= lcs[i - 1][j])) {
      result.unshift({ type: "added", line: newLines[j - 1], newNum: j });
      j--;
    } else {
      result.unshift({ type: "removed", line: oldLines[i - 1], oldNum: i });
      i--;
    }
  }

  return result;
}

function DiffView({ oldText, newText }: { oldText: string; newText: string }) {
  const diff = useMemo(() => computeDiff(oldText, newText), [oldText, newText]);

  const added = diff.filter((d) => d.type === "added").length;
  const removed = diff.filter((d) => d.type === "removed").length;

  return (
    <div className="rounded-xl border overflow-hidden">
      {/* Diff header */}
      <div className="flex items-center gap-3 px-3 py-1.5 bg-muted/30 border-b text-xs">
        <span className="text-green-600 font-medium">+{added} added</span>
        <span className="text-red-500 font-medium">-{removed} removed</span>
      </div>
      {/* Diff lines */}
      <div className="font-mono text-[12px] leading-[1.5] max-h-[400px] overflow-auto">
        {diff.map((d, i) => (
          <div
            key={i}
            className={cn(
              "flex px-3",
              d.type === "added" && "bg-green-50 dark:bg-green-950/30",
              d.type === "removed" && "bg-red-50 dark:bg-red-950/30",
            )}
          >
            <span className="w-8 text-right pr-2 text-muted-foreground/40 select-none shrink-0">
              {d.type === "removed"
                ? d.oldNum
                : d.type === "added"
                  ? ""
                  : d.oldNum}
            </span>
            <span className="w-8 text-right pr-2 text-muted-foreground/40 select-none shrink-0">
              {d.type === "removed"
                ? ""
                : d.type === "added"
                  ? d.newNum
                  : d.newNum}
            </span>
            <span
              className={cn(
                "w-4 text-center select-none shrink-0",
                d.type === "added" && "text-green-600 font-bold",
                d.type === "removed" && "text-red-500 font-bold",
                d.type === "context" && "text-muted-foreground/30",
              )}
            >
              {d.type === "added" ? "+" : d.type === "removed" ? "-" : " "}
            </span>
            <span className="flex-1 whitespace-pre-wrap break-all">
              {d.line}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SyntaxHighlight({ code }: { code: string }) {
  const lines = code.split("\n");
  return (
    <div className="font-mono text-[13px] leading-[1.6]">
      {lines.map((line, i) => (
        <div key={i} className="flex hover:bg-muted/30">
          <span className="w-10 text-right pr-4 text-muted-foreground/40 select-none flex-shrink-0">
            {i + 1}
          </span>
          <span className="flex-1 whitespace-pre-wrap break-all">{line}</span>
        </div>
      ))}
    </div>
  );
}

function StreamingCursor() {
  return (
    <span className="inline-block w-[2px] h-[14px] bg-green-500 animate-pulse ml-[1px] -mb-[2px]" />
  );
}

function FileViewerModal({
  title,
  filePath,
  content,
  previewable,
  onClose,
}: {
  title: string;
  filePath: string;
  content: string;
  previewable: boolean;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"code" | "preview">(
    previewable ? "preview" : "code",
  );
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-[95vw] h-[90vh] bg-background rounded-2xl shadow-2xl flex flex-col overflow-hidden border">
        <div className="flex items-center gap-3 px-5 py-3 border-b shrink-0">
          <div className="flex items-center gap-2">
            <button
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-colors",
                activeTab === "code"
                  ? "bg-muted font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
              )}
              onClick={() => setActiveTab("code")}
            >
              <Code className="size-3.5" />
              Code
            </button>
            {previewable && (
              <button
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-colors",
                  activeTab === "preview"
                    ? "bg-muted font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                )}
                onClick={() => setActiveTab("preview")}
              >
                <Eye className="size-3.5" />
                Preview
              </button>
            )}
          </div>

          <div className="flex-1 text-center">
            <span className="text-sm font-medium text-foreground">{title}</span>
            <span className="text-xs text-muted-foreground ml-2">
              {filePath}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={handleCopy}
            >
              {copied ? (
                <Check className="size-4 text-green-500" />
              ) : (
                <Copy className="size-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {previewable && activeTab === "preview" ? (
          <div className="flex-1 flex min-h-0">
            <div className="w-1/2 border-r overflow-auto bg-muted/10 p-4">
              <SyntaxHighlight code={content} />
            </div>
            <div className="w-1/2 relative bg-white">
              <iframe
                srcDoc={content}
                className="w-full h-full border-0"
                title={title}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-auto bg-muted/10 p-4">
            <SyntaxHighlight code={content} />
          </div>
        )}
      </div>
    </div>
  );
}

function PureFileGenToolInvocation({
  part,
  toolType = "create",
  isFolder = false,
}: FileGenToolInvocationProps) {
  const [expanded, setExpanded] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const isPending = !part.state.startsWith("output");
  const isStreaming = part.state === "input-streaming";
  const hasError = Boolean(part.errorText);
  const toolName = (part as any).toolName || "";

  const input = part.input as any;
  const result = part.output as any;

  const title = getFileTitle(input);
  const filePath = input?.filePath || input?.path || "";
  const previewable = isPreviewable(filePath) && toolType !== "delete";
  const isEdit = isEditTool(toolName) && !isFolder;

  const streamingContent = input?.content || input?.code || "";
  const completedContent = input?.content || input?.code || "";
  const content = isPending ? streamingContent : completedContent;
  const showPreview = previewable && content;
  const isSuccess =
    !isPending &&
    !hasError &&
    (result?.success === true || result?.success === undefined);

  const actionLabel = getActionLabel(toolName || toolType, isPending);
  const lineCount = content ? content.split("\n").length : 0;
  const charCount = content ? content.length : 0;

  // For edit tool: compute diff preview
  const oldText = input?.oldText || "";
  const newText = input?.newText || "";
  const showDiff = isEdit && oldText && newText && !isPending;

  // Auto-expand during streaming
  useEffect(() => {
    if (isStreaming && !expanded) {
      setExpanded(true);
    }
  }, [isStreaming]);

  // Auto-scroll content during streaming
  useEffect(() => {
    if (isStreaming && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [streamingContent, isStreaming]);

  const handleOpenWorkspace = () => {
    window.dispatchEvent(
      new CustomEvent("wp-open", { detail: { path: filePath } }),
    );
  };

  const handleDownload = async () => {
    if (!filePath) return;
    if (isFolder) {
      // Download folder as zip
      const storagePrefix = (window as any).__workspaceStoragePrefix || "";
      const fullPath = storagePrefix ? `${storagePrefix}${filePath}` : filePath;
      try {
        const res = await fetch("/api/workspace/zip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ threadId: threadIdFromPath(fullPath) }),
        });
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${title}.zip`;
          a.click();
          URL.revokeObjectURL(url);
        }
      } catch {
        // ignore
      }
    } else {
      // Download single file
      try {
        const res = await fetch(
          `/api/workspace/download?path=${encodeURIComponent(filePath)}`,
        );
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = title;
          a.click();
          URL.revokeObjectURL(url);
        }
      } catch {
        // ignore
      }
    }
  };

  function threadIdFromPath(path: string): string {
    const parts = path.split("/");
    return parts.length >= 2 ? parts[1] : "";
  }

  return (
    <div className="flex flex-col">
      {/* Main card */}
      <div
        className={cn(
          "flex items-center gap-2.5 px-3 py-2 rounded-lg w-full transition-all",
          isPending
            ? "bg-[#f8f8f8] border border-[#e8e8e8] cursor-pointer hover:bg-[#f2f2f2]"
            : hasError
              ? "bg-red-50 border border-red-200"
              : "bg-[#f0fdf4] border border-[#86efac] hover:bg-[#dcfce7] cursor-pointer",
        )}
        onClick={() => {
          if (isPending && content) {
            setExpanded(!expanded);
          } else if (isSuccess && filePath) {
            handleOpenWorkspace();
          }
        }}
      >
        {/* Icon */}
        <div
          className={cn(
            "rounded-full flex items-center justify-center shrink-0",
            isFolder ? "size-7" : "size-8",
            isPending
              ? "bg-[#f0f0f0] border border-[#e0e0e0]"
              : hasError
                ? "bg-red-100 border border-red-200"
                : "bg-green-100 border border-green-200",
          )}
        >
          {isPending ? (
            isFolder ? (
              <svg
                className="size-4 text-[#999] animate-pulse"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            ) : (
              <svg
                className="size-5 text-[#999] animate-spin"
                viewBox="0 0 24 24"
                fill="none"
              >
                <path
                  d="M12 15a3 3 0 100-6 3 3 0 000 6z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            )
          ) : hasError ? (
            <svg
              className={cn(isFolder ? "size-4" : "size-5", "text-red-500")}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : isFolder ? (
            <FolderOpen className="size-4 text-green-500" />
          ) : isEdit ? (
            <svg
              className="size-5 text-blue-500"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          ) : (
            <svg
              className="size-5 text-green-500"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
        </div>

        {/* Text */}
        <div className="flex flex-col min-w-0 flex-1">
          <span
            className={cn(
              "font-medium text-[#1a1a1a] truncate leading-tight",
              isFolder ? "text-xs" : "text-sm",
            )}
          >
            {title}
          </span>
          <span
            className={cn(
              "leading-tight",
              isFolder ? "text-[10px]" : "text-xs",
              isPending
                ? "text-[#aaa]"
                : hasError
                  ? "text-red-500"
                  : isEdit
                    ? "text-blue-600"
                    : "text-green-600",
            )}
          >
            {actionLabel}
            {isStreaming && content && (
              <span className="ml-1.5 text-[#bbb]">
                {lineCount} lines · {charCount.toLocaleString()} chars
              </span>
            )}
            {showDiff && !isPending && (
              <span className="ml-1.5 text-[#bbb]">
                {input?.oldText?.split("\n").length || 0} lines →{" "}
                {input?.newText?.split("\n").length || 0} lines
              </span>
            )}
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {isPending && showPreview && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-[10px] gap-1"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(true);
              }}
            >
              <Eye className="size-3" /> Preview
            </Button>
          )}
          {isPending && content && (
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(!expanded);
              }}
            >
              {expanded ? (
                <ChevronUp className="size-3" />
              ) : (
                <ChevronDown className="size-3" />
              )}
            </Button>
          )}
          {isSuccess && filePath && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="size-6 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                title="Open"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenWorkspace();
                }}
              >
                <ExternalLink className="size-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-6 text-green-600 hover:text-green-700 hover:bg-green-50"
                title={isFolder ? "Download as ZIP" : "Download"}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownload();
                }}
              >
                <Download className="size-3" />
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Inline expand during streaming: show code */}
      {isPending && expanded && content && (
        <div className="mt-2 w-full">
          <div
            ref={contentRef}
            className="max-h-[400px] overflow-auto rounded-xl border bg-muted/10 p-4"
          >
            <SyntaxHighlight code={content} />
            <StreamingCursor />
          </div>
        </div>
      )}

      {/* Diff view for edit after completion */}
      {showDiff && expanded && (
        <div className="mt-2 w-full">
          <DiffView oldText={oldText} newText={newText} />
        </div>
      )}

      {/* Full page modal after completion (files only) */}
      {isSuccess && showModal && content && !isFolder && (
        <FileViewerModal
          title={title}
          filePath={filePath}
          content={content}
          previewable={previewable}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}

function areEqual(
  { part: prevPart, isFolder: prevFolder }: FileGenToolInvocationProps,
  { part: nextPart, isFolder: nextFolder }: FileGenToolInvocationProps,
) {
  if (prevFolder !== nextFolder) return false;
  if (prevPart.state !== nextPart.state) return false;
  if (prevPart.toolCallId !== nextPart.toolCallId) return false;
  if (prevPart.errorText !== nextPart.errorText) return false;
  const prevInput = prevPart.input as any;
  const nextInput = nextPart.input as any;
  if (prevInput?.content !== nextInput?.content) return false;
  if (prevInput?.code !== nextInput?.code) return false;
  if (prevInput?.oldText !== nextInput?.oldText) return false;
  if (prevInput?.newText !== nextInput?.newText) return false;
  if (prevInput?.directoryPath !== nextInput?.directoryPath) return false;
  if (prevPart.output !== nextPart.output) return false;
  return true;
}

export const FileGenToolInvocation = memo(PureFileGenToolInvocation, areEqual);
