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
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button } from "ui/button";
import { cn } from "lib/utils";
import { toast } from "sonner";
import { workspacePublicUrl } from "lib/workspace-public-url";

interface FileItem {
  name: string;
  path: string;
  type: "file" | "folder";
  size?: number;
  children?: FileItem[];
  content?: string;
}

interface FileViewerProps {
  open: boolean;
  onClose: () => void;
  filePath?: string;
  threadId?: string;
  chatId?: string;
}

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

export function FileViewer({
  open,
  onClose,
  filePath,
  threadId,
}: FileViewerProps) {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(
    filePath || null,
  );
  const [fileContent, setFileContent] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    new Set(),
  );

  const loadFiles = useCallback(async () => {
    try {
      const params = threadId ? `?threadId=${threadId}` : "";
      const res = await fetch(`/api/workspace/list${params}`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        const items = (data.items || []).map((f: any) => ({
          name: f.name,
          path: f.fullPath,
          type: f.type || "file",
          size: f.size,
        }));
        setFiles(items);
      }
    } catch {}
  }, [threadId]);

  const loadFileContent = useCallback(
    async (path: string) => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/workspace/file?path=${encodeURIComponent(path)}&threadId=${threadId || ""}`,
          {
            credentials: "include",
          },
        );
        if (res.ok) {
          const data = await res.json();
          setFileContent(data.content || "");
        }
      } catch {
        setFileContent("Error loading file");
      }
      setLoading(false);
    },
    [threadId],
  );

  useEffect(() => {
    if (open) {
      loadFiles();
      if (filePath) setSelectedFile(filePath);
    }
  }, [open, filePath, loadFiles]);

  useEffect(() => {
    if (selectedFile) loadFileContent(selectedFile);
  }, [selectedFile, loadFileContent]);

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const fileTree = useMemo(() => {
    const tree: FileItem[] = [];
    const folderMap: Record<string, FileItem> = {};

    files.forEach((f) => {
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

    const filterTree = (items: FileItem[]): FileItem[] => {
      return items
        .map((item) => {
          if (item.type === "folder" && item.children) {
            const filtered = filterTree(item.children);
            if (
              filtered.length > 0 ||
              item.name.toLowerCase().includes(search.toLowerCase())
            ) {
              return { ...item, children: filtered };
            }
            return null;
          }
          if (item.name.toLowerCase().includes(search.toLowerCase()))
            return item;
          return null;
        })
        .filter(Boolean) as FileItem[];
    };

    return search ? filterTree(tree) : tree;
  }, [files, search]);

  const renderTreeItem = (item: FileItem, depth = 0) => {
    const isFolder = item.type === "folder";
    const isExpanded = expandedFolders.has(item.path);
    const isSelected = selectedFile === item.path;

    return (
      <div key={item.path}>
        <div
          className={cn(
            "flex items-center gap-1 px-2 py-1 cursor-pointer text-xs hover:bg-muted/50 rounded",
            isSelected && "bg-primary/10 text-primary",
          )}
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
          onClick={() => {
            if (isFolder) {
              toggleFolder(item.path);
            } else {
              setSelectedFile(item.path);
            }
          }}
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
            <span className="w-4" />
          )}
          {getFileIcon(item.name, isFolder)}
          <span className="truncate flex-1">{item.name}</span>
        </div>
        {isFolder &&
          isExpanded &&
          item.children?.map((child) => renderTreeItem(child, depth + 1))}
      </div>
    );
  };

  const isImage = selectedFile?.match(/\.(png|jpg|jpeg|gif|svg|webp|bmp)$/i);
  const isPdf = selectedFile?.match(/\.pdf$/i);
  const language = selectedFile ? getLanguage(selectedFile) : "text";

  if (!open) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 bg-background flex flex-col",
        isFullscreen ? "" : "m-4 rounded-lg border shadow-2xl",
      )}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2 border-b">
        <Button
          variant="ghost"
          size="icon"
          className="size-6"
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
        <span className="text-sm font-medium flex-1 truncate">
          {selectedFile || "Workspace Viewer"}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-6"
          onClick={() => setIsFullscreen(!isFullscreen)}
        >
          {isFullscreen ? (
            <Minimize2 className="size-3" />
          ) : (
            <Maximize2 className="size-3" />
          )}
        </Button>
        {selectedFile && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              onClick={() => {
                navigator.clipboard.writeText(fileContent);
                toast.success("Copied to clipboard");
              }}
            >
              <Copy className="size-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              onClick={() => {
                const a = document.createElement("a");
                a.href = workspacePublicUrl(selectedFile);
                a.download = selectedFile.split("/").pop() || "file";
                a.click();
              }}
            >
              <Download className="size-3" />
            </Button>
          </>
        )}
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* File tree sidebar */}
        <div className="w-64 border-r flex flex-col overflow-hidden">
          <div className="p-2 border-b">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search files..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-7 pr-2 py-1 text-xs border rounded bg-background"
              />
            </div>
          </div>
          <div className="flex-1 overflow-auto py-1">
            {fileTree.map((item) => renderTreeItem(item))}
          </div>
        </div>

        {/* File content */}
        <div className="flex-1 overflow-auto bg-muted/20">
          {!selectedFile ? (
            <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
              Select a file to view
            </div>
          ) : loading ? (
            <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
              Loading...
            </div>
          ) : isImage ? (
            <div className="flex items-center justify-center h-full p-4">
              <img
                src={workspacePublicUrl(selectedFile)}
                alt={selectedFile}
                className="max-w-full max-h-full object-contain rounded"
              />
            </div>
          ) : isPdf ? (
            <iframe
              src={workspacePublicUrl(selectedFile)}
              className="w-full h-full"
              title={selectedFile}
            />
          ) : (
            <div className="p-4">
              <SyntaxHighlight code={fileContent} language={language} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
