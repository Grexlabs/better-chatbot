import { NextResponse } from "next/server";
import { getSession } from "auth/server";
import { fileStorageService } from "lib/ai/file-storage-service";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)}KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)}MB`;
  return `${(bytes / 1073741824).toFixed(2)}GB`;
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.user.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const stats = await fileStorageService.getStorageStats(session.user.id);

    return NextResponse.json({
      totalFiles: stats.totalFiles,
      totalSize: stats.totalSize,
      totalSizeFormatted: formatSize(stats.totalSize),
      byCategory: Object.entries(stats.byCategory).map(([category, data]) => ({
        category,
        count: data.count,
        size: data.size,
        sizeFormatted: formatSize(data.size),
      })),
    });
  } catch (error: any) {
    console.error("Error fetching storage stats:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}
