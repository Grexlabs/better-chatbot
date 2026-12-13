import { NextRequest, NextResponse } from "next/server";
import { getSession } from "auth/server";
import {
  deleteWorkspace,
  listWorkspace,
} from "lib/file-storage/workspace-storage";

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userId = session.user.id;
    const body = await req.json();
    const { paths, threadId } = body;

    const pathsToDelete: string[] = [];

    if (threadId && !paths) {
      // Bulk delete all AI files for a specific user+chat
      const prefix = `${userId}/${threadId}/`;
      const items = await listWorkspace(prefix);
      pathsToDelete.push(...items.map((item) => item.path));
    } else if (paths && Array.isArray(paths)) {
      for (const p of paths) {
        if (p.startsWith("uploads/")) {
          // User upload path: uploads/{userId}/{chatId}/filename
          // or already relative with userId
          pathsToDelete.push(p);
        } else if (p.startsWith("workspace/")) {
          pathsToDelete.push(p.replace(/^workspace\//, ""));
        } else {
          // AI file path: {userId}/{chatId}/filename or just filename
          const fullPath = p.startsWith(userId + "/") ? p : `${userId}/${p}`;
          pathsToDelete.push(fullPath);
        }
      }
    }

    if (pathsToDelete.length === 0) {
      return NextResponse.json({ success: true, deleted: 0 });
    }

    let deletedCount = 0;
    const errors: string[] = [];

    for (const path of pathsToDelete) {
      try {
        await deleteWorkspace(path);
        deletedCount++;
      } catch (e: any) {
        errors.push(e?.message || `Failed to delete ${path}`);
      }
    }

    if (errors.length > 0 && deletedCount === 0) {
      return NextResponse.json({ error: errors.join("; ") }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      deleted: deletedCount,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
