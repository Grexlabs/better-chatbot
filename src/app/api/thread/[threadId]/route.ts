import { NextRequest, NextResponse } from "next/server";
import { getSession } from "auth/server";
import { chatRepository } from "lib/db/repository";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ threadId: string }> },
) {
  try {
    const session = await getSession();
    if (!session?.user.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { threadId } = await params;

    const thread = await chatRepository.selectThreadDetails(threadId);
    if (!thread || thread.userId !== session.user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const messages = (thread.messages ?? []).map((m: any) => ({
      id: m.id,
      role: m.role,
      parts: m.parts,
      metadata: m.metadata,
    }));

    return NextResponse.json({ messages });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}
