import { generateUUID } from "lib/utils";
import { FileNotFoundError } from "lib/errors";
import type {
  FileStorage,
  UploadContent,
  UploadResult,
} from "./file-storage.interface";
import { sanitizeFilename } from "./storage-utils";

const BUCKET = "workspace";
const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://spiocdqiryuyvvmktmya.supabase.co";
const SUPABASE_SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

function headers() {
  return {
    apikey: SUPABASE_SERVICE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
  };
}

function buildPathname(filename: string) {
  const safeName = sanitizeFilename(filename);
  const id = generateUUID();
  return `${id}-${safeName}`;
}

async function bufferToUint8Array(content: UploadContent): Promise<Uint8Array> {
  if (content instanceof Uint8Array) return content;
  if (content instanceof ArrayBuffer) return new Uint8Array(content);
  if (content instanceof Blob)
    return new Uint8Array(await content.arrayBuffer());
  if (Buffer.isBuffer(content)) return new Uint8Array(content);
  if (typeof content === "string") return new TextEncoder().encode(content);
  if (content instanceof ReadableStream) {
    const reader = content.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    const total = chunks.reduce((acc, c) => acc + c.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    return result;
  }
  return new TextEncoder().encode(String(content));
}

export const createSupabaseStorage = (): FileStorage => ({
  async upload(content, options): Promise<UploadResult> {
    const filename = options?.filename || "file";
    const contentType = options?.contentType || "application/octet-stream";
    const pathname = buildPathname(filename);
    const buffer = await bufferToUint8Array(content);

    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${pathname}`,
      {
        method: "POST",
        headers: {
          ...headers(),
          "Content-Type": contentType,
          "x-upsert": "true",
        },
        body: Buffer.from(buffer),
      },
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || `Upload failed: ${res.status}`);
    }

    const sourceUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${pathname}`;

    return {
      key: pathname,
      sourceUrl,
      metadata: {
        key: pathname,
        filename,
        contentType,
        size: buffer.length,
        uploadedAt: new Date(),
      },
    };
  },

  async download(key) {
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${key}`,
      { headers: headers() },
    );
    if (!res.ok) throw new FileNotFoundError(key);
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  },

  async delete(key) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify([`${BUCKET}/${key}`]),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Delete failed: ${res.status}`);
    }
  },

  async exists(key) {
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${key}`,
      { method: "HEAD", headers: headers() },
    );
    return res.ok;
  },

  async getMetadata(key) {
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/info/${BUCKET}/${key}`,
      { headers: headers() },
    );
    if (!res.ok) return null;
    const info = await res.json();
    return {
      key,
      filename: info.name || key,
      contentType: info.metadata?.mimetype || "application/octet-stream",
      size: info.metadata?.size || 0,
      uploadedAt: info.created_at ? new Date(info.created_at) : undefined,
    };
  },

  async getSourceUrl(key) {
    return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${key}`;
  },

  async getDownloadUrl(key) {
    return `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${key}`;
  },
});
