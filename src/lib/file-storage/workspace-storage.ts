import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  type _Object,
} from "@aws-sdk/client-s3";
import {
  getContentTypeFromFilename,
  sanitizeFilename,
  toBuffer,
} from "./storage-utils";
import { generateUUID } from "lib/utils";

const WORKSPACE_BUCKET_PREFIX = "workspace";

const required = (name: string, value: string | undefined) => {
  if (!value) throw new Error(`Missing required env: ${name}`);
  return value;
};

function getClient() {
  const bucket = required(
    "FILE_STORAGE_S3_BUCKET",
    process.env.FILE_STORAGE_S3_BUCKET,
  );
  const region =
    process.env.FILE_STORAGE_S3_REGION || process.env.AWS_REGION || "us-east-005";
  const endpoint = process.env.FILE_STORAGE_S3_ENDPOINT;
  const forcePathStyle = /^1|true$/i.test(
    process.env.FILE_STORAGE_S3_FORCE_PATH_STYLE || "",
  );
  const publicBaseUrl = process.env.FILE_STORAGE_S3_PUBLIC_BASE_URL;

  const s3 = new S3Client({ region, endpoint, forcePathStyle });

  return { s3, bucket, publicBaseUrl, endpoint, forcePathStyle, region };
}

function toS3Key(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, "").replace(/^workspace\//, "");
  return `${WORKSPACE_BUCKET_PREFIX}/${clean}`;
}

function toRelativePath(s3Key: string): string {
  const prefix = `${WORKSPACE_BUCKET_PREFIX}/`;
  return s3Key.startsWith(prefix) ? s3Key.slice(prefix.length) : s3Key;
}

function buildPublicUrl(
  publicBaseUrl: string | undefined,
  endpoint: string | undefined,
  forcePathStyle: boolean,
  bucket: string,
  region: string,
  key: string,
): string {
  if (publicBaseUrl) {
    return `${publicBaseUrl.replace(/\/$/, "")}/${encodeURI(key)}`;
  }
  if (endpoint) {
    const base = endpoint.replace(/\/$/, "");
    if (forcePathStyle) return `${base}/${bucket}/${encodeURI(key)}`;
    try {
      const u = new URL(base);
      return `${u.protocol}//${bucket}.${u.host}/${encodeURI(key)}`;
    } catch {
      return `${base}/${bucket}/${encodeURI(key)}`;
    }
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${encodeURI(key)}`;
}

export interface WorkspaceListEntry {
  /** Path relative to workspace root (no "workspace/" prefix) */
  path: string;
  name: string;
  size: number;
  lastModified?: Date;
  key: string;
}

/** List all objects under a workspace-relative prefix (recursive). */
export async function listWorkspace(
  relativePrefix = "",
): Promise<WorkspaceListEntry[]> {
  const { s3, bucket } = getClient();
  const prefix = relativePrefix
    ? toS3Key(relativePrefix.replace(/^\/+/, ""))
    : `${WORKSPACE_BUCKET_PREFIX}/`;

  const results: WorkspaceListEntry[] = [];
  let continuationToken: string | undefined;

  do {
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
        MaxKeys: 1000,
      }),
    );
    for (const obj of res.Contents ?? []) {
      if (!obj.Key || obj.Key.endsWith("/")) continue;
      results.push({
        path: toRelativePath(obj.Key),
        name: path.posix.basename(obj.Key),
        size: Number(obj.Key && obj.Size) || 0,
        lastModified: obj.LastModified,
        key: obj.Key,
      });
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  return results;
}

/** Upload a file. relativePath is relative to workspace root. */
export async function uploadWorkspace(
  relativePath: string,
  content: Buffer | Uint8Array | ArrayBuffer | Blob | string,
  options: { contentType?: string; metadata?: Record<string, string> } = {},
) {
  const { s3, bucket, publicBaseUrl, endpoint, forcePathStyle, region } =
    getClient();
  const key = toS3Key(relativePath);
  const buffer = await toBuffer(content as any);
  const contentType =
    options.contentType || getContentTypeFromFilename(path.posix.basename(key));

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      Metadata: options.metadata,
    }),
  );

  const sourceUrl = buildPublicUrl(
    publicBaseUrl,
    endpoint,
    forcePathStyle,
    bucket,
    region,
    key,
  );

  return {
    key,
    path: toRelativePath(key),
    sourceUrl,
    size: buffer.byteLength,
    contentType,
  };
}

/** Download file content as Buffer. relativePath is relative to workspace root. */
export async function downloadWorkspace(relativePath: string): Promise<Buffer> {
  const { s3, bucket } = getClient();
  const key = toS3Key(relativePath);
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const body = res.Body;
    if (!body) throw new Error(`File not found: ${relativePath}`);
    const stream = body as unknown as NodeJS.ReadableStream;
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      stream.on("data", (c) =>
        chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)),
      );
      stream.once("end", () => resolve());
      stream.once("error", (e) => reject(e));
    });
    return Buffer.concat(chunks);
  } catch (error: any) {
    if (error?.$metadata?.httpStatusCode === 404) {
      throw new Error(`File not found: ${relativePath}`);
    }
    // Some S3-compatible backends return NoSuchKey
    if (error?.name === "NoSuchKey" || error?.Code === "NoSuchKey") {
      throw new Error(`File not found: ${relativePath}`);
    }
    throw error;
  }
}

/** Delete a single file. relativePath is relative to workspace root. */
export async function deleteWorkspace(relativePath: string): Promise<void> {
  const { s3, bucket } = getClient();
  const key = toS3Key(relativePath);
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

/** Delete many files. Paths relative to workspace root. */
export async function deleteWorkspaceMany(
  relativePaths: string[],
): Promise<{ deleted: number; errors: string[] }> {
  let deleted = 0;
  const errors: string[] = [];
  for (const p of relativePaths) {
    try {
      await deleteWorkspace(p);
      deleted++;
    } catch (e: any) {
      errors.push(e?.message || `Failed to delete ${p}`);
    }
  }
  return { deleted, errors };
}

/** Public URL for a workspace-relative path (no auth). */
export function workspacePublicUrl(relativePath: string): string {
  const { publicBaseUrl, endpoint, forcePathStyle, bucket, region } =
    getClient();
  return buildPublicUrl(
    publicBaseUrl,
    endpoint,
    forcePathStyle,
    bucket,
    region,
    toS3Key(relativePath),
  );
}

/** Generate a unique workspace-relative path for a user upload. */
export function buildUploadPath(
  userId: string,
  chatId: string,
  filename: string,
): string {
  const safeName =
    `${Date.now()}_${sanitizeFilename(filename)}`.replace(
      /[^a-zA-Z0-9._-]/g,
      "_",
    ) || `${Date.now()}_file`;
  return `uploads/${userId}/${chatId}/${safeName}`;
}

/** Generate a unique workspace-relative path for an AI-generated file. */
export function buildAiFilePath(
  userId: string,
  threadId: string,
  filename: string,
): string {
  const safeName = sanitizeFilename(filename || "file");
  return `${userId}/${threadId}/${generateUUID()}-${safeName}`;
}
