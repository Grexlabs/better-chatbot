import { NextRequest, NextResponse } from "next/server";
import { getSession } from "auth/server";
import { downloadWorkspace } from "lib/file-storage/workspace-storage";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const filePath = req.nextUrl.searchParams.get("path");
  if (!filePath) {
    return NextResponse.json({ error: "Missing path" }, { status: 400 });
  }

  try {
    // Accept both "workspace/..." and relative paths
    const relative = filePath.replace(/^workspace\//, "");
    const buffer = await downloadWorkspace(relative);
    const fileName = relative.split("/").pop() || "download";

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (e: any) {
    if (e?.message?.includes("not found")) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    return NextResponse.json(
      { error: e.message || "Download failed" },
      { status: 500 },
    );
  }
}
