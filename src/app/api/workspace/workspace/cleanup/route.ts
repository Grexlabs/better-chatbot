import { NextRequest, NextResponse } from "next/server";
import {
  deleteWorkspace,
  listWorkspace,
} from "lib/file-storage/workspace-storage";

const CRON_SECRET = process.env.CRON_SECRET || "";
const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = Date.now();
    const cutoff = now - TEN_DAYS_MS;
    const pathsToDelete: string[] = [];

    const uploadItems = await listWorkspace("uploads/");
    for (const item of uploadItems) {
      const uploadTime = item.lastModified?.getTime() || 0;
      if (uploadTime && uploadTime < cutoff) {
        pathsToDelete.push(item.path);
      }
    }

    for (const path of pathsToDelete) {
      try {
        await deleteWorkspace(path);
      } catch {}
    }

    return NextResponse.json({
      success: true,
      deleted: pathsToDelete.length,
      checked: uploadItems.length,
      cutoffDate: new Date(cutoff).toISOString(),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
