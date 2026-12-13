import { NextResponse } from "next/server";
import { getSession } from "auth/server";
import { downloadWorkspace } from "lib/file-storage/workspace-storage";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { paths } = await request.json();
    if (!paths?.length) {
      return NextResponse.json({ error: "No paths provided" }, { status: 400 });
    }

    const files: { name: string; data: Uint8Array }[] = [];

    for (const filePath of paths) {
      const relative = String(filePath).replace(/^workspace\//, "");
      try {
        const buffer = await downloadWorkspace(relative);
        files.push({
          name: relative.split("/").pop() || relative,
          data: new Uint8Array(buffer),
        });
      } catch {}
    }

    if (files.length === 0) {
      return NextResponse.json({ error: "No files found" }, { status: 404 });
    }

    const zipData = createZip(files);
    return new NextResponse(Buffer.from(zipData), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="workspace-files.zip"',
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to create zip" },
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
    const uncompressedSize = file.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length + compressedSize);
    const lh = new DataView(localHeader.buffer);

    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0, true);
    lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true);
    lh.setUint16(12, 0, true);
    lh.setUint32(14, crc32(file.data), true);
    lh.setUint32(18, compressedSize, true);
    lh.setUint32(22, uncompressedSize, true);
    lh.setUint16(26, nameBytes.length, true);
    lh.setUint16(28, 0, true);

    localHeader.set(nameBytes, 30);
    localHeader.set(file.data, 30 + nameBytes.length);
    localHeaders.push(localHeader);

    const centralEntry = new Uint8Array(46 + nameBytes.length);
    const cd = new DataView(centralEntry.buffer);

    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, 0, true);
    cd.setUint16(14, 0, true);
    cd.setUint32(16, crc32(file.data), true);
    cd.setUint32(20, compressedSize, true);
    cd.setUint32(24, uncompressedSize, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint16(30, 0, true);
    cd.setUint16(32, 0, true);
    cd.setUint16(34, 0, true);
    cd.setUint16(36, 0, true);
    cd.setUint32(38, 0, true);
    cd.setUint32(42, offset, true);

    centralEntry.set(nameBytes, 46);
    centralHeaders.push(centralEntry);

    offset += 30 + nameBytes.length + compressedSize;
  }

  const centralDirOffset = offset;
  let centralDirSize = 0;
  for (const ch of centralHeaders) {
    centralDirSize += ch.length;
  }

  const eocd = new Uint8Array(22);
  const ed = new DataView(eocd.buffer);

  ed.setUint32(0, 0x06054b50, true);
  ed.setUint16(4, 0, true);
  ed.setUint16(6, 0, true);
  ed.setUint16(8, files.length, true);
  ed.setUint16(10, files.length, true);
  ed.setUint32(12, centralDirSize, true);
  ed.setUint32(16, centralDirOffset, true);
  ed.setUint16(20, 0, true);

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
  const table = crc32Table();
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

let _crcTable: Uint32Array | null = null;
function crc32Table(): Uint32Array {
  if (_crcTable) return _crcTable;
  _crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    _crcTable[i] = c;
  }
  return _crcTable;
}
