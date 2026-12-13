import { NextRequest, NextResponse } from "next/server";
import { getSession } from "auth/server";
import { downloadWorkspace } from "lib/file-storage/workspace-storage";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userId = session.user.id;
    const path = req.nextUrl.searchParams.get("path") || "";
    const threadId = req.nextUrl.searchParams.get("threadId") || "";
    const isPublic = req.nextUrl.searchParams.get("ispub") === "1";

    let storagePath: string;

    if (isPublic) {
      storagePath = path;
    } else {
      if (path.startsWith("uploads/")) {
        // path is "uploads/{chatId}/{filename}"
        // Storage path is "uploads/{userId}/{chatId}/{filename}"
        storagePath = `uploads/${userId}/${path.replace("uploads/", "")}`;
      } else {
        storagePath = threadId
          ? `${userId}/${threadId}/${path}`
          : `${userId}/${path}`;
      }
    }

    const buffer = await downloadWorkspace(storagePath);
    const content = buffer.toString("utf-8");
    const filename = path.split("/").pop() || path;

    return NextResponse.json({
      content,
      filename,
      path,
      size: content.length,
    });
  } catch (e: any) {
    if (e?.message?.includes("not found")) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
