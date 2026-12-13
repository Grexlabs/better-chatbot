import { NextRequest, NextResponse } from "next/server";
import { getSession } from "auth/server";
import {
  buildUploadPath,
  uploadWorkspace,
  workspacePublicUrl,
} from "lib/file-storage/workspace-storage";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userId = session.user.id;
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const chatId = (formData.get("chatId") as string) || "general";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const relPath = buildUploadPath(userId, chatId, file.name);
    const expiresAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();

    await uploadWorkspace(relPath, buffer, {
      contentType: file.type || "application/octet-stream",
      metadata: {
        source: "user",
        chatId,
        userId,
        uploadedAt: new Date().toISOString(),
        expiresAt,
      },
    });

    return NextResponse.json({
      success: true,
      filename: relPath.split("/").pop() || relPath,
      path: relPath,
      url: workspacePublicUrl(relPath),
      expiresAt,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
