import { NextResponse } from "next/server";
import { getSession } from "auth/server";
import {
  downloadWorkspace,
  listWorkspace,
} from "lib/file-storage/workspace-storage";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userId = session.user.id;
    const body = await req.json().catch(() => ({}));
    const threadId = body.threadId || "";
    const requestedPaths: string[] | undefined = body.paths;

    // Collect file paths
    let storagePaths: string[] = [];

    if (requestedPaths?.length) {
      storagePaths = requestedPaths.map((p: string) =>
        p.replace(/^workspace\//, ""),
      );
    } else {
      if (threadId) {
        const aiFiles = await listWorkspace(`${userId}/${threadId}/`);
        storagePaths.push(...aiFiles.map((f) => f.path));
      }
      const uploadFiles = await listWorkspace(`uploads/${userId}/`);
      storagePaths.push(...uploadFiles.map((f) => f.path));
    }

    if (storagePaths.length === 0) {
      return NextResponse.json({ error: "No files to download" }, { status: 404 });
    }

    const files: { name: string; data: Uint8Array }[] = [];
    for (const sp of storagePaths) {
      try {
        const buffer = await downloadWorkspace(sp);
        let friendlyName = sp;
        if (threadId && sp.startsWith(`${userId}/${threadId}/`)) {
          friendlyName = sp.replace(`${userId}/${threadId}/`, "");
        } else if (sp.startsWith(`uploads/${userId}/`)) {
          friendlyName = sp.replace(`uploads/${userId}/`, "uploads/");
        }
        files.push({
          name: friendlyName,
          data: new Uint8Array(buffer),
        });
      } catch {}
    }

    if (files.length === 0) {
      return NextResponse.json({ error: "No files found" }, { status: 404 });
    }

    const zipData = createZip(files);
    return new Response(Buffer.from(zipData), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="workspace-${threadId || "all"}.zip"`,
      },
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: e.message || "Failed to create zip" },
      { status: 500 },
    );
  }
}

function createZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localHeaders: Uint8Array[] = [];
  const centralHeaders: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const compressedSize = file.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length + compressedSize);
    const lh = new DataView(localHeader.buffer);
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(8, 0, true);
    lh.setUint32(14, crc32(file.data), true);
    lh.setUint32(18, compressedSize, true);
    lh.setUint32(22, compressedSize, true);
    lh.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);
    localHeader.set(file.data, 30 + nameBytes.length);
    localHeaders.push(localHeader);

    const centralEntry = new Uint8Array(46 + nameBytes.length);
    const cd = new DataView(centralEntry.buffer);
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint32(16, crc32(file.data), true);
    cd.setUint32(20, compressedSize, true);
    cd.setUint32(24, compressedSize, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    centralEntry.set(nameBytes, 46);
    centralHeaders.push(centralEntry);

    offset += 30 + nameBytes.length + compressedSize;
  }

  const centralDirOffset = offset;
  let centralDirSize = 0;
  for (const ch of centralHeaders) centralDirSize += ch.length;

  const eocd = new Uint8Array(22);
  const ed = new DataView(eocd.buffer);
  ed.setUint32(0, 0x06054b50, true);
  ed.setUint16(8, files.length, true);
  ed.setUint16(10, files.length, true);
  ed.setUint32(12, centralDirSize, true);
  ed.setUint32(16, centralDirOffset, true);

  const totalSize =
    localHeaders.reduce((s, h) => s + h.length, 0) + centralDirSize + 22;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const lh of localHeaders) {
    result.set(lh, pos);
    pos += lh.length;
  }
  for (const ch of centralHeaders) {
    result.set(ch, pos);
    pos += ch.length;
  }
  result.set(eocd, pos);

  return result;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  let table = _crcTable;
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c;
    }
    _crcTable = table;
  }
  for (let i = 0; i < data.length; i++)
    crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

let _crcTable: Uint32Array | null = null;
