import { NextRequest, NextResponse } from "next/server";
import { getSession } from "auth/server";
import { listWorkspace } from "lib/file-storage/workspace-storage";

const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userId = session.user.id;
    const threadId = req.nextUrl.searchParams.get("threadId") || "";

    const allFiles: any[] = [];
    const all = await listWorkspace("");

    // 1. AI-generated files: {userId}/{threadId}/*
    if (threadId) {
      const aiPrefix = `${userId}/${threadId}/`;
      for (const item of all) {
        if (!item.path.startsWith(aiPrefix)) continue;
        const relativePath = item.path.slice(aiPrefix.length);
        if (!relativePath) continue;

        allFiles.push({
          name: relativePath.split("/").pop() || relativePath,
          fullPath: item.path,
          type: "file",
          size: item.size,
          source: "ai",
          bucket: "workspace",
          createdAt: item.lastModified?.toISOString(),
        });
      }
    }

    // 2. User uploads: uploads/{userId}/{chatId}/*
    const uploadPrefix = `uploads/${userId}/`;
    for (const item of all) {
      if (!item.path.startsWith(uploadPrefix)) continue;
      const relativePath = item.path.slice(uploadPrefix.length);
      if (!relativePath) continue;

      const chatId = relativePath.split("/")[0] || "";
      const filename = relativePath.split("/").pop() || relativePath;
      const uploadedAt = item.lastModified?.toISOString();

      // Default 10-day retention if no metadata available
      const expiresAt = item.lastModified
        ? new Date(item.lastModified.getTime() + TEN_DAYS_MS).toISOString()
        : undefined;

      let daysRemaining = -1;
      if (expiresAt) {
        const msLeft = new Date(expiresAt).getTime() - Date.now();
        daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
      }

      allFiles.push({
        name: filename,
        fullPath: item.path,
        type: "file",
        size: item.size,
        source: "user",
        bucket: "workspace",
        createdAt: uploadedAt,
        chatId,
        daysRemaining,
        expiresAt,
      });
    }

    allFiles.sort((a, b) => {
      const dateA = new Date(a.createdAt || 0).getTime();
      const dateB = new Date(b.createdAt || 0).getTime();
      return dateB - dateA;
    });

    return NextResponse.json({ items: allFiles, total: allFiles.length });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
