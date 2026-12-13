import { tool as createTool } from "ai";
import { JSONSchema7 } from "json-schema";
import { jsonSchemaToZod } from "lib/json-schema-to-zod";
import { fileStorageService } from "lib/ai/file-storage-service";
import {
  deleteWorkspace,
  downloadWorkspace,
  listWorkspace,
  uploadWorkspace,
  workspacePublicUrl,
} from "lib/file-storage/workspace-storage";

function getStoragePrefix(): string {
  return (globalThis as any).__workspaceStoragePrefix || "";
}

function fullStoragePath(filePath: string): string {
  const prefix = getStoragePrefix();
  return `${prefix}${filePath}`;
}

function extractUserIdFromPrefix(): string | null {
  const prefix = getStoragePrefix();
  if (!prefix) return null;
  const parts = prefix.split("/");
  return parts[0] || null;
}

function extractThreadIdFromPrefix(): string | null {
  const prefix = getStoragePrefix();
  if (!prefix) return null;
  const parts = prefix.split("/");
  return parts[1] || null;
}

async function storageUpload(
  filePath: string,
  content: string,
  source: "ai" | "user" = "ai",
) {
  const fullPath = fullStoragePath(filePath);
  const contentBytes = new TextEncoder().encode(content);
  const contentLength = contentBytes.length;

  await uploadWorkspace(fullPath, content, {
    contentType: "text/plain",
    metadata: {
      source,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });

  // Track metadata in database (non-blocking)
  const userId = extractUserIdFromPrefix();
  if (userId) {
    fileStorageService
      .trackFile({
        userId,
        threadId: extractThreadIdFromPrefix(),
        storagePath: fullPath,
        fileName: filePath.split("/").pop() || filePath,
        contentLength,
        source,
        mimeType: guessMimeType(filePath),
      })
      .catch(() => {});
  }
}

async function storageDownload(filePath: string): Promise<string> {
  const fullPath = fullStoragePath(filePath);
  const buffer = await downloadWorkspace(fullPath);
  return buffer.toString("utf-8");
}

async function storageDelete(paths: string[]) {
  const relativePaths = paths.map((p) => fullStoragePath(p));
  for (const p of relativePaths) {
    try {
      await deleteWorkspace(p);
      fileStorageService.markDeleted(p).catch(() => {});
    } catch {}
  }
}

async function storageList(
  prefix: string,
): Promise<{ name: string; id: string | null; metadata?: any }[]> {
  // Return only immediate children under prefix (matches Supabase list API)
  const fullPrefix = fullStoragePath(prefix);
  const items = await listWorkspace(fullPrefix);

  const dirs = new Map<string, { name: string; id: null }>();
  const files: {
    name: string;
    id: string;
    metadata?: any;
  }[] = [];

  for (const item of items) {
    if (!item.path.startsWith(fullPrefix)) continue;
    const rest = item.path.slice(fullPrefix.length);
    if (!rest) continue;

    const slash = rest.indexOf("/");
    if (slash === -1) {
      // Direct file under prefix
      files.push({
        name: rest,
        id: item.key,
        metadata: {
          size: item.size,
          createdAt: item.lastModified?.toISOString(),
          updatedAt: item.lastModified?.toISOString(),
        },
      });
    } else {
      // Nested: surface as directory entry
      const dirName = rest.slice(0, slash);
      if (!dirs.has(dirName)) {
        dirs.set(dirName, { name: dirName, id: null });
      }
    }
  }

  return [...dirs.values(), ...files];
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1048576).toFixed(1)}MB`;
}

async function buildTree(dirPrefix: string): Promise<string> {
  const items = await storageList(dirPrefix);
  let result = "";
  const dirs = items.filter((f) => !f.id);
  const files = items.filter((f) => !!f.id);
  const sorted = [...dirs, ...files];

  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i];
    const isLast = i === sorted.length - 1;
    const connector = isLast ? "└── " : "├── ";

    if (!entry.id) {
      result += `${connector}${entry.name}/\n`;
      const sub = await buildTree(`${dirPrefix}${entry.name}/`);
      const indent = isLast ? "    " : "│   ";
      result +=
        sub
          .split("\n")
          .filter(Boolean)
          .map((line) => `${indent}${line}`)
          .join("\n") + "\n";
    } else {
      const size = entry.metadata?.size
        ? ` (${formatSize(entry.metadata.size)})`
        : "";
      result += `${connector}${entry.name}${size}\n`;
    }
  }
  return result;
}

const writeFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    filePath: {
      type: "string",
      description: "The file path relative to workspace root",
    },
    content: {
      type: "string",
      description: "The content to write to the file",
    },
  },
  required: ["filePath", "content"],
};

const readFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    filePath: {
      type: "string",
      description: "The file path relative to workspace root",
    },
  },
  required: ["filePath"],
};

const listFilesSchema: JSONSchema7 = {
  type: "object",
  properties: {
    directory: {
      type: "string",
      description:
        "The directory path to list. Use empty string or '/' for root.",
    },
  },
};

const deleteFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    filePaths: {
      type: "array",
      items: { type: "string" },
      description: "Array of file paths to delete",
    },
  },
  required: ["filePaths"],
};

const createFolderSchema: JSONSchema7 = {
  type: "object",
  properties: {
    directoryPath: {
      type: "string",
      description: "The directory path to create",
    },
  },
  required: ["directoryPath"],
};

const renameFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    sourcePath: { type: "string", description: "The current file path" },
    destinationPath: { type: "string", description: "The new file path" },
  },
  required: ["sourcePath", "destinationPath"],
};

const copyFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    sourcePath: { type: "string", description: "The file path to copy" },
    destinationPath: { type: "string", description: "The destination path" },
  },
  required: ["sourcePath", "destinationPath"],
};

const projectStructureSchema: JSONSchema7 = {
  type: "object",
  properties: {
    directory: {
      type: "string",
      description: "The directory to get structure from (default: root)",
    },
  },
};

const fileSearchSchema: JSONSchema7 = {
  type: "object",
  properties: {
    pattern: {
      type: "string",
      description: "The search pattern (supports simple glob like *.html)",
    },
  },
  required: ["pattern"],
};

const editFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    filePath: {
      type: "string",
      description: "The file path relative to workspace root",
    },
    oldText: {
      type: "string",
      description:
        "The exact text to find and replace. If empty/omitted, content is appended to the end of the file.",
    },
    newText: {
      type: "string",
      description:
        "The text to replace oldText with. Must be provided when oldText is provided.",
    },
    content: {
      type: "string",
      description:
        "Content to append to the file (legacy mode, used when oldText is not provided)",
    },
  },
  required: ["filePath"],
};

const findUnderFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    filePath: { type: "string", description: "The file or directory path" },
  },
  required: ["filePath"],
};

export const writeFileTool = createTool({
  description:
    "Write content to a file in the workspace. Use this to create or update files.",
  inputSchema: jsonSchemaToZod(writeFileSchema),
  execute: async ({ filePath, content }) => {
    await storageUpload(filePath, content, "ai");
    const ext = filePath.split(".").pop()?.toLowerCase() || "";
    const isImage = [
      "png",
      "jpg",
      "jpeg",
      "gif",
      "svg",
      "webp",
      "bmp",
    ].includes(ext);
    const isWebFile = ["html", "htm", "css", "js"].includes(ext);
    const prefix = getStoragePrefix();
    const publicUrl = workspacePublicUrl(`${prefix}${filePath}`);
    const wsLink = `wp://${prefix}${filePath}`;
    const result: any = {
      success: true,
      path: filePath,
      chars: content.length,
      wsLink,
    };
    if (isImage || isWebFile) {
      result.url = publicUrl;
      result.message = `File saved! [Open ${filePath}](${wsLink})`;
    } else {
      result.message = `File "${filePath}" has been written successfully (${content.length} chars)`;
    }
    return result;
  },
});

export const readFileTool = createTool({
  description:
    "Read the content of a file from the workspace. Returns the text content of the file.",
  inputSchema: jsonSchemaToZod(readFileSchema),
  execute: async ({ filePath }) => {
    const content = await storageDownload(filePath);
    return { success: true, content, filePath };
  },
});

export const listFilesTool = createTool({
  description:
    "List files and directories in the workspace. Returns a tree view of the workspace.",
  inputSchema: jsonSchemaToZod(listFilesSchema),
  execute: async ({ directory }) => {
    const prefix =
      directory && directory !== "/"
        ? directory.replace(/^\//, "").replace(/\/$/, "") + "/"
        : "";
    const tree = await buildTree(prefix);
    return {
      success: true,
      tree: tree || "Empty directory",
      directory: directory || "/",
    };
  },
});

export const deleteFileTool = createTool({
  description: "Delete files from the workspace.",
  inputSchema: jsonSchemaToZod(deleteFileSchema),
  execute: async ({ filePaths }) => {
    await storageDelete(filePaths);
    return {
      success: true,
      message: `Deleted ${filePaths.length} file(s)`,
      deletedFiles: filePaths,
    };
  },
});

export const createFolderTool = createTool({
  description: "Create a directory in the workspace.",
  inputSchema: jsonSchemaToZod(createFolderSchema),
  execute: async ({ directoryPath }) => {
    const markerPath = `${directoryPath.replace(/\/$/, "")}/.gitkeep`;
    await storageUpload(markerPath, "", "ai");
    return {
      success: true,
      message: `Directory "${directoryPath}" has been created`,
      directoryPath,
    };
  },
});

export const renameFileTool = createTool({
  description: "Move or rename a file in the workspace.",
  inputSchema: jsonSchemaToZod(renameFileSchema),
  execute: async ({ sourcePath, destinationPath }) => {
    const content = await storageDownload(sourcePath);
    await storageUpload(destinationPath, content, "ai");
    await storageDelete([sourcePath]);
    return {
      success: true,
      message: `Moved "${sourcePath}" to "${destinationPath}"`,
      sourcePath,
      destinationPath,
    };
  },
});

export const copyFileTool = createTool({
  description: "Copy a file in the workspace.",
  inputSchema: jsonSchemaToZod(copyFileSchema),
  execute: async ({ sourcePath, destinationPath }) => {
    const content = await storageDownload(sourcePath);
    await storageUpload(destinationPath, content, "ai");
    return {
      success: true,
      message: `Copied "${sourcePath}" to "${destinationPath}"`,
      sourcePath,
      destinationPath,
    };
  },
});

export const projectStructureTool = createTool({
  description: "Get the project structure as a tree view.",
  inputSchema: jsonSchemaToZod(projectStructureSchema),
  execute: async ({ directory }) => {
    const tree = await buildTree(directory || "");
    return {
      success: true,
      structure: tree || "Empty workspace",
    };
  },
});

export const fileSearchTool = createTool({
  description: "Search for files by name pattern in the workspace.",
  inputSchema: jsonSchemaToZod(fileSearchSchema),
  execute: async ({ pattern }) => {
    const regex = new RegExp(
      "^" +
        pattern.replace(/\./g, "\\.").replace(/\*/g, ".*").replace(/\?/g, ".") +
        "$",
    );
    const items = await storageList("");
    const matches = items
      .filter((item) => item.id && regex.test(item.name))
      .map((item) => item.name);
    return {
      success: true,
      pattern,
      matches,
      count: matches.length,
    };
  },
});

export const editFileTool = createTool({
  description:
    "Edit a file directly. NO NEED to read the file first — just provide the exact text to find and its replacement.\n\n" +
    "To replace text: set oldText to the exact existing text, and newText to what it should become.\n" +
    "To append text: leave oldText empty and set content to the text to add at the end.\n\n" +
    "IMPORTANT: Do NOT call read_file before this. Just call edit_file directly with oldText/newText.",
  inputSchema: jsonSchemaToZod(editFileSchema),
  execute: async ({ filePath, oldText, newText, content }) => {
    let existing = "";
    try {
      existing = await storageDownload(filePath);
    } catch {
      return {
        isError: true,
        error: `File "${filePath}" not found. Use write_file to create it first.`,
        filePath,
      };
    }

    // Find-and-replace mode
    if (oldText && oldText.length > 0) {
      if (newText === undefined || newText === null) {
        return {
          isError: true,
          error: "newText is required when oldText is provided",
          filePath,
        };
      }

      if (!existing.includes(oldText)) {
        // Show a snippet around where we expected to find it
        const lines = existing.split("\n");
        const snippet = lines.slice(0, 20).join("\n");
        return {
          isError: true,
          error: `oldText not found in "${filePath}". The text must match exactly including whitespace and indentation.`,
          filePath,
          filePreview: snippet,
          searchedText: oldText.substring(0, 200),
        };
      }

      // Count occurrences
      const count = existing.split(oldText).length - 1;
      const newContent = existing.replace(oldText, newText);

      await storageUpload(filePath, newContent, "ai");
      return {
        success: true,
        message: `Replaced ${count} occurrence(s) in "${filePath}"`,
        filePath,
        replacements: count,
        totalLength: newContent.length,
      };
    }

    // Append mode (legacy)
    const appendContent = content || "";
    if (!appendContent) {
      return {
        isError: true,
        error: "Either oldText+newText or content must be provided",
        filePath,
      };
    }

    const newContent = existing + appendContent;
    await storageUpload(filePath, newContent, "ai");
    return {
      success: true,
      message: `Appended content to "${filePath}"`,
      filePath,
      totalLength: newContent.length,
    };
  },
});

export const findUnderFileTool = createTool({
  description: "Get information about a file or directory.",
  inputSchema: jsonSchemaToZod(findUnderFileSchema),
  execute: async ({ filePath }) => {
    try {
      const content = await storageDownload(filePath);
      const lines = content.split("\n").length;
      const words = content.split(/\s+/).filter(Boolean).length;
      return {
        success: true,
        path: filePath,
        type: "file",
        size: content.length,
        lines,
        words,
      };
    } catch {
      const items = await storageList(filePath.replace(/\/$/, "") + "/");
      return {
        success: true,
        path: filePath,
        type: "directory",
        itemCount: items.length,
        items: items.map((i) => i.name),
      };
    }
  },
});

const searchInFilesSchema: JSONSchema7 = {
  type: "object",
  properties: {
    pattern: {
      type: "string",
      description: "The text or regex pattern to search for in file contents",
    },
    directory: {
      type: "string",
      description:
        "Directory to search in (default: root). Only searches text files.",
    },
    filePattern: {
      type: "string",
      description: 'Optional file name filter. Example: "*.html" or "*.js"',
    },
  },
  required: ["pattern"],
};

const downloadUrlSchema: JSONSchema7 = {
  type: "object",
  properties: {
    url: {
      type: "string",
      description: "The URL to download content from",
    },
    filePath: {
      type: "string",
      description: "The destination file path in workspace",
    },
  },
  required: ["url", "filePath"],
};

const fileExistsSchema: JSONSchema7 = {
  type: "object",
  properties: {
    filePath: {
      type: "string",
      description: "The file path to check",
    },
  },
  required: ["filePath"],
};

const getFileSizeSchema: JSONSchema7 = {
  type: "object",
  properties: {
    directory: {
      type: "string",
      description: "Directory to get sizes for (default: root)",
    },
  },
};

export const searchInFilesTool = createTool({
  description:
    "Search for a text pattern inside file contents in the workspace. " +
    "Returns matching lines with file paths and line numbers. " +
    "Supports regex patterns. Useful for finding code, text, or variables across files.",
  inputSchema: jsonSchemaToZod(searchInFilesSchema),
  execute: async ({ pattern, directory, filePattern }) => {
    const prefix =
      directory && directory !== "/"
        ? directory.replace(/^\//, "").replace(/\/$/, "") + "/"
        : "";

    // Get all files
    const allItems = await storageList(prefix);
    const textExtensions = [
      "txt",
      "md",
      "html",
      "htm",
      "css",
      "js",
      "ts",
      "jsx",
      "tsx",
      "json",
      "yaml",
      "yml",
      "xml",
      "sql",
      "sh",
      "bash",
      "py",
      "rb",
      "go",
      "rs",
      "java",
      "c",
      "cpp",
      "h",
      "hpp",
      "vue",
      "svelte",
      "env",
      "toml",
      "cfg",
      "ini",
      "csv",
      "log",
    ];

    const filesToSearch = allItems.filter((f) => {
      if (!f.id) return false; // skip directories
      const ext = f.name.split(".").pop()?.toLowerCase() || "";
      if (!textExtensions.includes(ext)) return false;
      if (filePattern) {
        const regex = new RegExp(
          "^" +
            filePattern
              .replace(/\./g, "\\.")
              .replace(/\*/g, ".*")
              .replace(/\?/g, ".") +
            "$",
        );
        if (!regex.test(f.name)) return false;
      }
      return true;
    });

    const results: { file: string; line: number; text: string }[] = [];
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, "gi");
    } catch {
      return { isError: true, error: `Invalid regex pattern: ${pattern}` };
    }

    for (const file of filesToSearch) {
      try {
        const filePath = prefix ? `${prefix}${file.name}` : file.name;
        const content = await storageDownload(filePath);
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (regex.test(lines[i])) {
            results.push({
              file: filePath,
              line: i + 1,
              text: lines[i].trim().substring(0, 200),
            });
          }
          regex.lastIndex = 0; // reset for global regex
        }
      } catch {}
    }

    return {
      success: true,
      pattern,
      matches: results.slice(0, 100), // limit to 100 results
      totalMatches: results.length,
      filesSearched: filesToSearch.length,
    };
  },
});

export const downloadUrlTool = createTool({
  description:
    "Download content from a URL and save it to a file in the workspace. " +
    "Useful for downloading templates, resources, or any web content.",
  inputSchema: jsonSchemaToZod(downloadUrlSchema),
  execute: async ({ url, filePath }) => {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        return {
          isError: true,
          error: `HTTP ${res.status}: ${res.statusText}`,
        };
      }
      const content = await res.text();
      await storageUpload(filePath, content, "ai");
      return {
        success: true,
        message: `Downloaded and saved to "${filePath}"`,
        filePath,
        size: content.length,
        url,
      };
    } catch (e: any) {
      return { isError: true, error: e.message || "Download failed" };
    }
  },
});

export const fileExistsTool = createTool({
  description: "Check if a file or directory exists in the workspace.",
  inputSchema: jsonSchemaToZod(fileExistsSchema),
  execute: async ({ filePath }) => {
    try {
      await storageDownload(filePath);
      return { success: true, exists: true, path: filePath, type: "file" };
    } catch {
      const items = await storageList(filePath.replace(/\/$/, "") + "/");
      if (items.length > 0) {
        return {
          success: true,
          exists: true,
          path: filePath,
          type: "directory",
          itemCount: items.length,
        };
      }
      return { success: true, exists: false, path: filePath };
    }
  },
});

export const getFileSizeTool = createTool({
  description:
    "Get file sizes for all files in a directory. Returns a summary of storage usage.",
  inputSchema: jsonSchemaToZod(getFileSizeSchema),
  execute: async ({ directory }) => {
    const prefix =
      directory && directory !== "/"
        ? directory.replace(/^\//, "").replace(/\/$/, "") + "/"
        : "";

    const items = await storageList(prefix);
    const files = items.filter((f) => !!f.id);
    const fileSizes = files.map((f) => ({
      name: prefix ? `${prefix}${f.name}` : f.name,
      size: f.metadata?.size || 0,
      sizeFormatted: formatSize(f.metadata?.size || 0),
    }));

    const totalBytes = fileSizes.reduce((sum, f) => sum + f.size, 0);

    return {
      success: true,
      files: fileSizes.sort((a, b) => b.size - a.size),
      totalFiles: fileSizes.length,
      totalSize: formatSize(totalBytes),
      totalBytes,
    };
  },
});

const deleteFolderSchema: JSONSchema7 = {
  type: "object",
  properties: {
    directoryPath: {
      type: "string",
      description:
        "The directory path to delete (all files inside will be deleted)",
    },
  },
  required: ["directoryPath"],
};

const moveFileSchema: JSONSchema7 = {
  type: "object",
  properties: {
    sourcePath: { type: "string", description: "The current file path" },
    destinationPath: { type: "string", description: "The new file path" },
  },
  required: ["sourcePath", "destinationPath"],
};

export const deleteFolderTool = createTool({
  description:
    "Delete a folder and ALL files inside it from the workspace. " +
    "This is permanent. Use with caution.",
  inputSchema: jsonSchemaToZod(deleteFolderSchema),
  execute: async ({ directoryPath }) => {
    const prefix = directoryPath.replace(/\/$/, "") + "/";
    const items = await storageList(prefix);

    if (items.length === 0) {
      return {
        success: true,
        message: `Directory "${directoryPath}" is already empty or does not exist`,
      };
    }

    const pathsToDelete = items
      .filter((item) => item.id) // only files
      .map((item) => `${prefix}${item.name}`);

    if (pathsToDelete.length > 0) {
      await storageDelete(pathsToDelete);
    }

    return {
      success: true,
      message: `Deleted folder "${directoryPath}" and ${pathsToDelete.length} file(s)`,
      deletedFiles: pathsToDelete.length,
    };
  },
});

export const moveFileTool = createTool({
  description:
    "Move or rename a file in the workspace. The source file will be moved to the destination path. " +
    "Can also be used to rename a file.",
  inputSchema: jsonSchemaToZod(moveFileSchema),
  execute: async ({ sourcePath, destinationPath }) => {
    try {
      const content = await storageDownload(sourcePath);
      await storageUpload(destinationPath, content, "ai");
      await storageDelete([sourcePath]);
      return {
        success: true,
        message: `Moved "${sourcePath}" to "${destinationPath}"`,
        sourcePath,
        destinationPath,
      };
    } catch (e: any) {
      return {
        isError: true,
        error: e.message || `Failed to move "${sourcePath}"`,
      };
    }
  },
});

function guessMimeType(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  const mimeMap: Record<string, string> = {
    html: "text/html",
    htm: "text/html",
    css: "text/css",
    js: "text/javascript",
    ts: "text/typescript",
    json: "application/json",
    md: "text/markdown",
    txt: "text/plain",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    svg: "image/svg+xml",
    webp: "image/webp",
    pdf: "application/pdf",
    zip: "application/zip",
    xml: "text/xml",
    csv: "text/csv",
    py: "text/x-python",
    java: "text/x-java",
    go: "text/x-go",
    sh: "text/x-shellscript",
    sql: "text/x-sql",
    yaml: "text/yaml",
    yml: "text/yaml",
  };
  return mimeMap[ext] || "text/plain";
}

export const fileTools = {
  writeFileTool,
  readFileTool,
  listFilesTool,
  deleteFileTool,
  createFolderTool,
  renameFileTool,
  copyFileTool,
  projectStructureTool,
  fileSearchTool,
  editFileTool,
  findUnderFileTool,
  searchInFilesTool,
  downloadUrlTool,
  fileExistsTool,
  getFileSizeTool,
  deleteFolderTool,
  moveFileTool,
};
