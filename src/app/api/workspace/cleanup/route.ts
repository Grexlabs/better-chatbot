import { NextRequest, NextResponse } from "next/server";
import { fileStorageService } from "lib/ai/file-storage-service";
import {
  deleteWorkspace,
  listWorkspace,
} from "lib/file-storage/workspace-storage";

const CRON_SECRET = process.env.CRON_SECRET || "";

// ─── Retention Policies ──────────────────────────────────────────────────────
const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

// Extensions that are AI-generated binary files (30-day retention)
const AI_BINARY_EXTENSIONS = new Set([
  "apk",
  "zip",
  "tar",
  "gz",
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "exe",
  "dmg",
  "deb",
  "rpm",
  "bin",
]);

// Extensions that are temporary/cache (delete quickly)
const TEMP_EXTENSIONS = new Set([
  "tmp",
  "temp",
  "swp",
  "swo",
  "bak",
  "orig",
  "log",
  "cache",
  "pyc",
  "pyo",
]);

function getRetentionMs(ext: string, source: string): number {
  if (TEMP_EXTENSIONS.has(ext)) return 0;
  if (source === "user") return TEN_DAYS_MS;
  if (AI_BINARY_EXTENSIONS.has(ext)) return THIRTY_DAYS_MS;
  return TEN_DAYS_MS;
}

// ─── Main Cleanup Handler ────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startTime = Date.now();
  const logEntries: string[] = [];

  try {
    // ── Phase 1: Database-driven cleanup ──────────────────────────────────
    logEntries.push("Phase 1: Running database-driven cleanup...");
    const dbResult = await fileStorageService.runCleanup();
    logEntries.push(
      `  Expired: ${dbResult.expiredDeleted}, Soft-deleted: ${dbResult.softDeletedCleaned}, Orphans: ${dbResult.orphansDeleted}, Pruned: ${dbResult.recordsPruned}`,
    );
    if (dbResult.errors.length) {
      logEntries.push(`  Errors: ${dbResult.errors.join("; ")}`);
    }

    // ── Phase 2: Storage scan for files without DB records ────────────────
    logEntries.push("Phase 2: Scanning storage for legacy/orphaned files...");
    const now = Date.now();
    const pathsToDelete: string[] = [];
    let scanned = 0;

    const all = await listWorkspace("");
    scanned = all.length;

    for (const item of all) {
      const ext =
        item.name.split(".").pop()?.toLowerCase() || "";
      const createdAtMs = item.lastModified?.getTime() || 0;

      if (item.path.startsWith("uploads/")) {
        // User uploads: 10-day retention based on last modified
        if (createdAtMs && createdAtMs < now - TEN_DAYS_MS) {
          pathsToDelete.push(item.path);
        }
      } else {
        // AI-generated files: {userId}/{threadId}/...
        const parts = item.path.split("/");
        if (parts.length < 3) continue;
        const source = "ai";
        const retentionMs = getRetentionMs(ext, source);
        let cutoff: number;
        if (retentionMs === 0) {
          cutoff = now - TWENTY_FOUR_HOURS_MS;
        } else {
          cutoff = now - retentionMs;
        }
        if (createdAtMs && createdAtMs < cutoff) {
          pathsToDelete.push(item.path);
        }
      }
    }

    let legacyDeleted = 0;
    for (const path of pathsToDelete) {
      try {
        await deleteWorkspace(path);
        legacyDeleted++;
      } catch (e: any) {
        logEntries.push(`  Delete error for ${path}: ${e.message}`);
      }
    }

    logEntries.push(
      `  Scanned ${scanned} storage objects, deleted ${legacyDeleted} legacy files`,
    );

    // ── Phase 3: Stats ────────────────────────────────────────────────────
    const elapsed = Date.now() - startTime;
    logEntries.push(`Cleanup completed in ${elapsed}ms`);

    return NextResponse.json({
      success: true,
      elapsed,
      database: {
        expiredDeleted: dbResult.expiredDeleted,
        softDeletedCleaned: dbResult.softDeletedCleaned,
        orphansDeleted: dbResult.orphansDeleted,
        recordsPruned: dbResult.recordsPruned,
      },
      storage: {
        scanned,
        legacyDeleted,
      },
      errors: dbResult.errors,
      log: logEntries,
    });
  } catch (e: any) {
    logEntries.push(`Fatal error: ${e.message}`);
    return NextResponse.json(
      { error: e.message, log: logEntries },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
