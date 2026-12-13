import { fileStorageRepository } from "lib/db/repository";
import type {
  FileCategory,
  FileMetadataRecord,
} from "lib/db/pg/repositories/file-storage-repository.pg";

// ─── Retention Policies ──────────────────────────────────────────────────────
// All durations in milliseconds
const RETENTION = {
  temp: 0, // delete immediately after task completes
  cache: 24 * 60 * 60 * 1000, // 24 hours
  user_upload: 10 * 24 * 60 * 60 * 1000, // 10 days
  ai_generated: 30 * 24 * 60 * 60 * 1000, // 30 days
  attachment: 10 * 24 * 60 * 60 * 1000, // 10 days (same as user uploads)
  log: 24 * 60 * 60 * 1000, // 24 hours
} as const;

// File extensions that are considered "temporary" or "cache"
const TEMP_EXTENSIONS = new Set([
  "tmp",
  "temp",
  "swp",
  "swo",
  "bak",
  "orig",
  "log",
  "cache",
]);

const CACHE_EXTENSIONS = new Set([
  "pyc",
  "pyo",
  "__pycache__",
  "node_modules",
  ".cache",
  "dist",
  "build",
  ".next",
]);

// ─── Classification ──────────────────────────────────────────────────────────

export function classifyFile(filePath: string, source: string): FileCategory {
  const ext = filePath.split(".").pop()?.toLowerCase() || "";
  const fileName = filePath.split("/").pop() || "";

  // Temp files: delete immediately
  if (TEMP_EXTENSIONS.has(ext)) return "temp";

  // Cache/build artifacts
  if (CACHE_EXTENSIONS.has(ext)) return "cache";
  if (fileName === ".gitkeep" || fileName === ".DS_Store") return "temp";

  // Logs
  if (ext === "log" || fileName.endsWith(".log")) return "log";

  // User uploads (source starts with "user" or comes from upload path)
  if (
    source === "user" ||
    source === "upload" ||
    filePath.startsWith("uploads/")
  ) {
    return "user_upload";
  }

  // Attachments (source indicates attachment)
  if (source === "attachment" || source === "csv_ingest") {
    return "attachment";
  }

  // Default: AI-generated
  return "ai_generated";
}

export function getRetentionMs(category: FileCategory): number {
  return RETENTION[category];
}

export function getExpirationDate(category: FileCategory): Date | null {
  const ms = RETENTION[category];
  if (ms === 0) return null; // temp files don't get an expiration - they're deleted immediately
  return new Date(Date.now() + ms);
}

// ─── Service ─────────────────────────────────────────────────────────────────

export interface TrackFileInput {
  userId: string;
  threadId?: string | null;
  storagePath: string;
  fileName: string;
  contentLength: number;
  source: string; // tool name: "write_file", "download_url", "user_upload", etc.
  mimeType?: string;
}

export interface DeleteTrackedFileInput {
  storagePath: string;
  userId?: string;
}

class FileStorageService {
  /**
   * Track a file in the database after it's been uploaded to storage.
   * Classifies the file, sets expiration, and creates a metadata record.
   */
  async trackFile(input: TrackFileInput): Promise<FileMetadataRecord | null> {
    try {
      const category = classifyFile(input.storagePath, input.source);
      const expiresAt = getExpirationDate(category);

      return await fileStorageRepository.create({
        userId: input.userId,
        threadId: input.threadId ?? null,
        storagePath: input.storagePath,
        fileName: input.fileName,
        mimeType: input.mimeType ?? guessMimeType(input.fileName),
        fileSize: input.contentLength,
        fileCategory: category,
        source: input.source,
        expiresAt,
      });
    } catch (error) {
      // Non-blocking: don't fail the upload if metadata tracking fails
      console.error("Failed to track file metadata:", error);
      return null;
    }
  }

  /**
   * Mark a file as soft-deleted when the user/AI deletes it from storage.
   */
  async markDeleted(storagePath: string): Promise<void> {
    try {
      await fileStorageRepository.softDeleteByStoragePath(storagePath);
    } catch (error) {
      console.error("Failed to mark file deleted:", error);
    }
  }

  /**
   * Mark multiple files as soft-deleted.
   */
  async markDeletedMany(storagePaths: string[]): Promise<void> {
    for (const path of storagePaths) {
      await this.markDeleted(path);
    }
  }

  /**
   * Get all files for a user.
   */
  async getUserFiles(userId: string): Promise<FileMetadataRecord[]> {
    return fileStorageRepository.getByUser(userId);
  }

  /**
   * Get all files for a thread.
   */
  async getThreadFiles(threadId: string): Promise<FileMetadataRecord[]> {
    return fileStorageRepository.getByThread(threadId);
  }

  /**
   * Get file by storage path.
   */
  async getFileByPath(storagePath: string): Promise<FileMetadataRecord | null> {
    return fileStorageRepository.getByStoragePath(storagePath);
  }

  /**
   * Get storage stats for a user.
   */
  async getStorageStats(userId: string) {
    return fileStorageRepository.getStorageStats(userId);
  }

  /**
   * Run the full cleanup cycle:
   * 1. Delete expired files from storage + DB
   * 2. Delete soft-deleted files (permanent cleanup after grace period)
   * 3. Delete orphaned files (thread deleted but file remains)
   * 4. Delete temp files immediately
   * 5. Prune old DB records
   */
  async runCleanup(): Promise<{
    expiredDeleted: number;
    softDeletedCleaned: number;
    orphansDeleted: number;
    tempDeleted: number;
    recordsPruned: number;
    errors: string[];
  }> {
    const errors: string[] = [];
    let expiredDeleted = 0;
    let softDeletedCleaned = 0;
    let orphansDeleted = 0;
    const tempDeleted = 0;
    let recordsPruned = 0;

    // 1. Delete expired files
    try {
      const expiredFiles = await fileStorageRepository.getExpiredFiles();
      for (const file of expiredFiles) {
        try {
          // Delete from storage (best-effort)
          await this.deleteFromStorage(file.storagePath);
          await fileStorageRepository.markExpired(file.id);
          expiredDeleted++;
        } catch (e: any) {
          errors.push(
            `Failed to delete expired file ${file.storagePath}: ${e.message}`,
          );
        }
      }
    } catch (e: any) {
      errors.push(`Failed to query expired files: ${e.message}`);
    }

    // 2. Delete soft-deleted files older than 24h (permanent removal)
    try {
      const gracePeriod = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const staleFiles =
        await fileStorageRepository.getSoftDeletedFiles(gracePeriod);
      for (const file of staleFiles) {
        try {
          await this.deleteFromStorage(file.storagePath);
          softDeletedCleaned++;
        } catch (e: any) {
          errors.push(
            `Failed to delete stale file ${file.storagePath}: ${e.message}`,
          );
        }
      }
    } catch (e: any) {
      errors.push(`Failed to query stale files: ${e.message}`);
    }

    // 3. Delete orphaned files (thread deleted, file remains)
    try {
      const orphanedFiles = await fileStorageRepository.getOrphanedFiles();
      for (const file of orphanedFiles) {
        try {
          await this.deleteFromStorage(file.storagePath);
          await fileStorageRepository.softDelete(file.id);
          orphansDeleted++;
        } catch (e: any) {
          errors.push(
            `Failed to delete orphaned file ${file.storagePath}: ${e.message}`,
          );
        }
      }
    } catch (e: any) {
      errors.push(`Failed to query orphaned files: ${e.message}`);
    }

    // 4. Prune old DB records (expired/soft_deleted for > 7 days)
    try {
      recordsPruned = await fileStorageRepository.pruneExpiredRecords();
    } catch (e: any) {
      errors.push(`Failed to prune records: ${e.message}`);
    }

    return {
      expiredDeleted,
      softDeletedCleaned,
      orphansDeleted,
      tempDeleted,
      recordsPruned,
      errors,
    };
  }

  /**
   * Delete a file from workspace storage (best-effort).
   * storagePath is relative to workspace root (no "workspace/" prefix).
   */
  private async deleteFromStorage(storagePath: string): Promise<void> {
    try {
      const { deleteWorkspace } = await import(
        "lib/file-storage/workspace-storage"
      );
      await deleteWorkspace(storagePath.replace(/^workspace\//, ""));
    } catch {
      // Best-effort - file might already be gone
    }
  }
}

function guessMimeType(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  const mimeMap: Record<string, string> = {
    html: "text/html",
    htm: "text/html",
    css: "text/css",
    js: "text/javascript",
    ts: "text/typescript",
    jsx: "text/javascript",
    tsx: "text/typescript",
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
    rs: "text/x-rust",
    sh: "text/x-shellscript",
    bash: "text/x-shellscript",
    sql: "text/x-sql",
    yaml: "text/yaml",
    yml: "text/yaml",
    toml: "text/plain",
    env: "text/plain",
    cfg: "text/plain",
    ini: "text/plain",
  };
  return mimeMap[ext] || "text/plain";
}

// Singleton
export const fileStorageService = new FileStorageService();
