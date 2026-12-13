"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  X,
  ChevronRight,
  ChevronDown,
  FileCode,
  FileText,
  FileJson,
  File,
  Folder,
  Download,
  Copy,
  Search,
  ArrowLeft,
  Trash2,
  RefreshCw,
  Check,
} from "lucide-react";
import { Button } from "ui/button";
import { cn } from "lib/utils";
import { toast } from "sonner";

interface FileItem {
  name: string;
  path: string;
  fullPath?: string;
  type: "file" | "folder";
  size?: number;
  children?: FileItem[];
  source?: string;
  daysRemaining?: number;
}

interface WorkspacePanelProps {
  open: boolean;
  onClose: () => void;
  threadId?: string;
  initialPath?: string;
}

import { workspacePublicUrl } from "lib/workspace-public-url";

function getFileIcon(name: string, isFolder?: boolean) {
  if (isFolder) return <Folder className="size-4 text-blue-400" />;
  const ext = name.split(".").pop()?.toLowerCase();
  if (["html", "htm"].includes(ext || ""))
    return <FileCode className="size-4 text-blue-500" />;
  if (["css"].includes(ext || ""))
    return <FileCode className="size-4 text-purple-500" />;
  if (["js", "ts", "jsx", "tsx"].includes(ext || ""))
    return <FileCode className="size-4 text-yellow-500" />;
  if (["json"].includes(ext || ""))
    return <FileJson className="size-4 text-green-500" />;
  if (["md", "txt"].includes(ext || ""))
    return <FileText className="size-4 text-gray-500" />;
  if (["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(ext || ""))
    return <File className="size-4 text-pink-500" />;
  if (["pdf"].includes(ext || ""))
    return <File className="size-4 text-red-500" />;
  return <File className="size-4 text-muted-foreground" />;
}

function getLanguage(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = {
    js: "javascript",
    jsx: "javascript",
    ts: "typescript",
    tsx: "typescript",
    py: "python",
    rb: "ruby",
    go: "go",
    rs: "rust",
    java: "java",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    json: "json",
    md: "markdown",
    yaml: "yaml",
    yml: "yaml",
    xml: "xml",
    sql: "sql",
    sh: "bash",
    bash: "bash",
  };
  return map[ext || ""] || "text";
}

function SyntaxHighlight({ code }: { code: string; language: string }) {
  const lines = code.split("\n");
  return (
    <div className="font-mono text-xs leading-relaxed">
      {lines.map((line, i) => (
        <div key={i} className="flex hover:bg-muted/50">
          <span className="w-12 text-right pr-4 text-muted-foreground/50 select-none flex-shrink-0">
            {i + 1}
          </span>
          <span className="flex-1 whitespace-pre-wrap break-all">{line}</span>
        </div>
      ))}
    </div>
  );
}

export function WorkspacePanel({
  open,
  onClose,
  threadId,
  initialPath,
}: WorkspacePanelProps) {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [contentLoading, setContentLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    new Set(),
  );
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const params = threadId ? `?threadId=${threadId}` : "";
      const res = await fetch(`/api/workspace/list${params}`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        const items = (data.items || [])
          .filter((f: any) => f.name !== ".gitkeep")
          .map((f: any) => {
            const parts = f.fullPath.split("/");
            let displayPath = f.fullPath;
            if (parts.length >= 3) {
              const isUuid = (s: string) =>
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                  s,
                );
              if (isUuid(parts[0])) {
                if (isUuid(parts[1])) {
                  displayPath = parts.slice(2).join("/");
                } else {
                  displayPath = parts.slice(1).join("/");
                }
              } else if (
                parts[0] === "uploads" &&
                parts.length >= 4 &&
                isUuid(parts[1]) &&
                isUuid(parts[2])
              ) {
                displayPath = `uploads/${parts[2]}/${parts.slice(3).join("/")}`;
              }
            }
            return {
              name: f.name,
              path: displayPath,
              fullPath: f.fullPath,
              type: f.type || "file",
              size: f.size,
              source: f.source || "ai",
              daysRemaining: f.daysRemaining,
            };
          });
        setFiles(items);
      }
    } catch {}
    setLoading(false);
  }, [threadId]);

  const loadFileContent = useCallback(
    async (path: string) => {
      setContentLoading(true);
      try {
        const res = await fetch(
          `/api/workspace/file?path=${encodeURIComponent(path)}&threadId=${threadId || ""}`,
          { credentials: "include" },
        );
        if (res.ok) {
          const data = await res.json();
          setFileContent(data.content || "");
        }
      } catch {
        setFileContent("Error loading file");
      }
      setContentLoading(false);
    },
    [threadId],
  );

  useEffect(() => {
    if (open) loadFiles();
  }, [open, loadFiles]);

  useEffect(() => {
    if (open && initialPath && files.length > 0) {
      setSelectedFile(initialPath);
    }
  }, [open, initialPath, files]);

  useEffect(() => {
    if (!open) {
      setSelectedFile(null);
      setFileContent("");
      setSelectedPaths(new Set());
    }
  }, [open]);

  useEffect(() => {
    if (selectedFile) {
      loadFileContent(selectedFile);
    }
  }, [selectedFile, loadFileContent]);

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleSelect = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const filteredFiles = useMemo(() => {
    let filtered = files;
    if (search) {
      filtered = filtered.filter((f) =>
        f.name.toLowerCase().includes(search.toLowerCase()),
      );
    }
    return filtered;
  }, [files, search]);

  const fileTree = useMemo(() => {
    const tree: FileItem[] = [];
    const folderMap: Record<string, FileItem> = {};
    filteredFiles.forEach((f) => {
      const parts = f.path.split("/");
      let current = tree;
      let currentPath = "";
      parts.forEach((part, i) => {
        currentPath += (i > 0 ? "/" : "") + part;
        const isLast = i === parts.length - 1;
        if (isLast) {
          current.push({ ...f, name: part });
        } else {
          let folder = folderMap[currentPath];
          if (!folder) {
            folder = {
              name: part,
              path: currentPath,
              type: "folder",
              children: [],
            };
            folderMap[currentPath] = folder;
            current.push(folder);
          }
          current = folder.children!;
        }
      });
    });
    return tree;
  }, [filteredFiles]);

  const renderTreeItem = (item: FileItem, depth = 0) => {
    const isFolder = item.type === "folder";
    const isExpanded = expandedFolders.has(item.path);
    const isFileSelected = selectedPaths.has(item.path);
    const isFileOpen = selectedFile === item.path;
    return (
      <div key={item.path}>
        <div
          className={cn(
            "flex items-center gap-1 px-2 py-1.5 cursor-pointer text-xs rounded group",
            isFileOpen
              ? "bg-primary/10 text-primary"
              : isFileSelected
                ? "bg-primary/5"
                : "hover:bg-muted/50",
          )}
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
          onClick={(e) => {
            if (isFolder) {
              toggleFolder(item.path);
            } else {
              // Single click = open file viewer
              setSelectedFile(item.path);
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {isFolder ? (
            <span className="size-4 flex items-center justify-center">
              {isExpanded ? (
                <ChevronDown className="size-3" />
              ) : (
                <ChevronRight className="size-3" />
              )}
            </span>
          ) : (
            <button
              className={cn(
                "size-4 flex items-center justify-center rounded border shrink-0",
                isFileSelected
                  ? "bg-primary border-primary text-primary-foreground"
                  : "border-muted-foreground/30 opacity-0 group-hover:opacity-100",
              )}
              onClick={(e) => toggleSelect(item.path, e)}
            >
              {isFileSelected && <Check className="size-2.5" />}
            </button>
          )}
          {getFileIcon(item.name, isFolder)}
          <span className="truncate flex-1">{item.name}</span>
          {item.daysRemaining != null && item.daysRemaining >= 0 && (
            <span
              className={cn(
                "text-[9px] px-1 py-0.5 rounded opacity-0 group-hover:opacity-100",
                item.daysRemaining <= 2
                  ? "bg-red-100 text-red-700"
                  : "bg-gray-100 text-gray-600",
              )}
            >
              {item.daysRemaining}d
            </span>
          )}
        </div>
        {isFolder &&
          isExpanded &&
          item.children?.map((child) => renderTreeItem(child, depth + 1))}
      </div>
    );
  };

  const handleDownloadZip = async (paths?: string[]) => {
    setDownloadingZip(true);
    try {
      const body: any = {};
      if (paths && paths.length > 0) {
        // Download selected files — find their fullPaths
        const fullPaths = paths
          .map((p) => files.find((f) => f.path === p)?.fullPath)
          .filter(Boolean);
        if (fullPaths.length === 0) {
          toast.error("No files found");
          setDownloadingZip(false);
          return;
        }
        body.paths = fullPaths;
      } else {
        body.threadId = threadId || "";
      }
      const res = await fetch("/api/workspace/zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `workspace${paths ? "-selected" : ""}-${threadId || "all"}.zip`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success("Downloaded ZIP");
      } else {
        toast.error("No files to download");
      }
    } catch {
      toast.error("Failed to create ZIP");
    }
    setDownloadingZip(false);
  };

  const handleDelete = async (displayPath: string) => {
    if (!confirm("Delete this file?")) return;
    const fileItem = files.find((f) => f.path === displayPath);
    const apiPath = fileItem?.fullPath || displayPath;
    try {
      await fetch("/api/workspace/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paths: [apiPath], threadId }),
      });
      toast.success("File deleted");
      loadFiles();
      if (selectedFile === displayPath) setSelectedFile(null);
      setSelectedPaths((prev) => {
        const next = new Set(prev);
        next.delete(displayPath);
        return next;
      });
    } catch {
      toast.error("Failed to delete");
    }
  };

  const handleCopyPath = (path: string) => {
    navigator.clipboard.writeText(path);
    toast.success("Path copied");
  };

  const handleDownloadFile = async (fullPath: string, filename: string) => {
    try {
      const res = await fetch(
        workspacePublicUrl(fullPath),
      );
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {}
  };

  const isImage = selectedFile?.match(/\.(png|jpg|jpeg|gif|svg|webp|bmp)$/i);
  const isPdf = selectedFile?.match(/\.pdf$/i);
  const language = selectedFile ? getLanguage(selectedFile) : "text";

  const selectedFileItem = selectedFile
    ? files.find((f) => f.path === selectedFile)
    : null;
  const selectedFullPath = selectedFileItem?.fullPath || selectedFile || "";

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-[98] bg-black/20 backdrop-blur-sm transition-opacity duration-200"
          onClick={onClose}
        />
      )}

      <div
        className={cn(
          "fixed top-0 right-0 h-full z-[99] bg-background border-l shadow-xl",
          "transition-all duration-300 ease-in-out flex flex-col",
          "w-full sm:w-[420px] md:w-[480px]",
          open ? "translate-x-0" : "translate-x-full",
          !open && "pointer-events-none",
        )}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-3 py-2 border-b bg-card shrink-0">
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
          <span className="text-sm font-medium">Workspace</span>
          <span className="text-xs text-muted-foreground">
            ({filteredFiles.length})
          </span>
          <div className="flex-1" />

          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            onClick={loadFiles}
            disabled={loading}
          >
            <RefreshCw className={cn("size-3", loading && "animate-spin")} />
          </Button>
          {!selectedFile && (
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              onClick={() => handleDownloadZip()}
              disabled={downloadingZip}
              title="Download all as ZIP"
            >
              <Download className={cn("size-3", downloadingZip && "animate-pulse")} />
            </Button>
          )}
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* File tree */}
          <div
            className={cn(
              "border-r flex flex-col overflow-hidden bg-card shrink-0 transition-all duration-300",
              selectedFile ? "w-0" : "w-full",
            )}
          >
            <div className="p-2 border-b">
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search files..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-7 pr-2 py-1.5 text-xs border rounded bg-background"
                />
              </div>
            </div>
            <div className="flex-1 overflow-auto py-1">
              {loading ? (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  Loading...
                </div>
              ) : fileTree.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  No files yet
                </div>
              ) : (
                fileTree.map((item) => renderTreeItem(item))
              )}
            </div>
          </div>

          {/* File content */}
          <div
            className={cn(
              "flex flex-col overflow-hidden transition-all duration-300",
              selectedFile ? "flex-1" : "w-0",
            )}
          >
            {selectedFile && (
              <>
                <div className="flex items-center gap-2 px-3 py-2 border-b bg-card shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    onClick={() => setSelectedFile(null)}
                  >
                    <ArrowLeft className="size-3" />
                  </Button>
                  <span className="text-xs font-medium truncate flex-1">
                    {selectedFile}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    onClick={() => handleCopyPath(selectedFile)}
                  >
                    <Copy className="size-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    onClick={() =>
                      handleDownloadFile(
                        selectedFullPath,
                        selectedFile.split("/").pop() || "file",
                      )
                    }
                  >
                    <Download className="size-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 text-destructive"
                    onClick={() => handleDelete(selectedFile)}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>

                <div className="flex-1 overflow-auto bg-muted/20">
                  {contentLoading ? (
                    <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                      Loading...
                    </div>
                  ) : isImage ? (
                    <div className="flex items-center justify-center h-full p-4">
                      <img
                        src={workspacePublicUrl(selectedFullPath)}
                        alt={selectedFile}
                        className="max-w-full max-h-full object-contain rounded shadow-lg"
                      />
                    </div>
                  ) : isPdf ? (
                    <iframe
                      src={workspacePublicUrl(selectedFullPath)}
                      className="w-full h-full"
                      title={selectedFile}
                    />
                  ) : (
                    <div className="p-4">
                      <SyntaxHighlight code={fileContent} language={language} />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Selected files bar */}
        {selectedPaths.size > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 border-t bg-card shrink-0">
            <span className="text-xs text-muted-foreground">
              {selectedPaths.size} file{selectedPaths.size > 1 ? "s" : ""} selected
            </span>
            <div className="flex-1" />
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              onClick={() => setSelectedPaths(new Set())}
              title="Clear selection"
            >
              <X className="size-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              onClick={() => handleDownloadZip(Array.from(selectedPaths))}
              disabled={downloadingZip}
              title="Download selected as ZIP"
            >
              <Download className={cn("size-3", downloadingZip && "animate-pulse")} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-6 text-destructive"
              onClick={async () => {
                if (!confirm(`Delete ${selectedPaths.size} file(s)?`)) return;
                const fullPaths = Array.from(selectedPaths)
                  .map((p) => files.find((f) => f.path === p)?.fullPath)
                  .filter(Boolean);
                if (fullPaths.length === 0) return;
                await fetch("/api/workspace/delete", {
                  method: "DELETE",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ paths: fullPaths, threadId }),
                });
                toast.success(`Deleted ${fullPaths.length} file(s)`);
                setSelectedPaths(new Set());
                loadFiles();
              }}
              title="Delete selected"
            >
              <Trash2 className="size-3" />
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
