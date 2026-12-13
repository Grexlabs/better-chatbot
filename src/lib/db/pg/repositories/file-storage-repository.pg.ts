import { and, eq, sql, desc } from "drizzle-orm";
import { pgDb as db } from "../db.pg";
import { FileMetadataTable } from "../schema.pg";

export type FileCategory =
  | "ai_generated"
  | "user_upload"
  | "attachment"
  | "cache"
  | "temp"
  | "log";
export type FileStatus = "active" | "soft_deleted" | "expired";

export interface FileMetadataRecord {
  id: string;
  userId: string;
  threadId: string | null;
  storagePath: string;
  fileName: string;
  mimeType: string | null;
  fileSize: number;
  fileCategory: FileCategory;
  status: FileStatus;
  source: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  deletedAt: Date | null;
}

export interface CreateFileMetadataInput {
  userId: string;
  threadId?: string | null;
  storagePath: string;
  fileName: string;
  mimeType?: string;
  fileSize: number;
  fileCategory: FileCategory;
  source?: string;
  expiresAt?: Date | null;
}

export interface FileStorageRepository {
  create(input: CreateFileMetadataInput): Promise<FileMetadataRecord>;
  createMany(inputs: CreateFileMetadataInput[]): Promise<FileMetadataRecord[]>;

  getByStoragePath(storagePath: string): Promise<FileMetadataRecord | null>;
  getById(id: string): Promise<FileMetadataRecord | null>;
  getByThread(threadId: string): Promise<FileMetadataRecord[]>;
  getByUser(userId: string): Promise<FileMetadataRecord[]>;

  softDelete(id: string): Promise<void>;
  softDeleteByStoragePath(storagePath: string): Promise<void>;
  softDeleteMany(ids: string[]): Promise<void>;

  markExpired(id: string): Promise<void>;

  // Cleanup queries
  getExpiredFiles(): Promise<FileMetadataRecord[]>;
  getFilesExpiringBefore(cutoff: Date): Promise<FileMetadataRecord[]>;
  getSoftDeletedFiles(olderThan: Date): Promise<FileMetadataRecord[]>;
  getOrphanedFiles(): Promise<FileMetadataRecord[]>;

  // Stats
  getStorageStats(userId: string): Promise<{
    totalFiles: number;
    totalSize: number;
    byCategory: Record<FileCategory, { count: number; size: number }>;
  }>;

  // Prune old records
  pruneExpiredRecords(): Promise<number>;
}

export const pgFileStorageRepository: FileStorageRepository = {
  async create(input) {
    const [result] = await db
      .insert(FileMetadataTable)
      .values({
        userId: input.userId,
        threadId: input.threadId ?? null,
        storagePath: input.storagePath,
        fileName: input.fileName,
        mimeType: input.mimeType ?? "text/plain",
        fileSize: input.fileSize,
        fileCategory: input.fileCategory,
        status: "active",
        source: input.source ?? null,
        expiresAt: input.expiresAt ?? null,
      })
      .returning();
    return result as FileMetadataRecord;
  },

  async createMany(inputs) {
    if (inputs.length === 0) return [];
    const results = await db
      .insert(FileMetadataTable)
      .values(
        inputs.map((input) => ({
          userId: input.userId,
          threadId: input.threadId ?? null,
          storagePath: input.storagePath,
          fileName: input.fileName,
          mimeType: input.mimeType ?? "text/plain",
          fileSize: input.fileSize,
          fileCategory: input.fileCategory,
          status: "active" as const,
          source: input.source ?? null,
          expiresAt: input.expiresAt ?? null,
        })),
      )
      .returning();
    return results as FileMetadataRecord[];
  },

  async getByStoragePath(storagePath) {
    const [result] = await db
      .select()
      .from(FileMetadataTable)
      .where(eq(FileMetadataTable.storagePath, storagePath));
    return (result as FileMetadataRecord) || null;
  },

  async getById(id) {
    const [result] = await db
      .select()
      .from(FileMetadataTable)
      .where(eq(FileMetadataTable.id, id));
    return (result as FileMetadataRecord) || null;
  },

  async getByThread(threadId) {
    const results = await db
      .select()
      .from(FileMetadataTable)
      .where(
        and(
          eq(FileMetadataTable.threadId, threadId),
          eq(FileMetadataTable.status, "active"),
        ),
      )
      .orderBy(desc(FileMetadataTable.createdAt));
    return results as FileMetadataRecord[];
  },

  async getByUser(userId) {
    const results = await db
      .select()
      .from(FileMetadataTable)
      .where(
        and(
          eq(FileMetadataTable.userId, userId),
          eq(FileMetadataTable.status, "active"),
        ),
      )
      .orderBy(desc(FileMetadataTable.createdAt));
    return results as FileMetadataRecord[];
  },

  async softDelete(id) {
    await db
      .update(FileMetadataTable)
      .set({ status: "soft_deleted", deletedAt: new Date() })
      .where(eq(FileMetadataTable.id, id));
  },

  async softDeleteByStoragePath(storagePath) {
    await db
      .update(FileMetadataTable)
      .set({ status: "soft_deleted", deletedAt: new Date() })
      .where(
        and(
          eq(FileMetadataTable.storagePath, storagePath),
          eq(FileMetadataTable.status, "active"),
        ),
      );
  },

  async softDeleteMany(ids) {
    if (ids.length === 0) return;
    await db
      .update(FileMetadataTable)
      .set({ status: "soft_deleted", deletedAt: new Date() })
      .where(
        and(
          sql`${FileMetadataTable.id} IN ${ids}`,
          eq(FileMetadataTable.status, "active"),
        ),
      );
  },

  async markExpired(id) {
    await db
      .update(FileMetadataTable)
      .set({ status: "expired", deletedAt: new Date() })
      .where(eq(FileMetadataTable.id, id));
  },

  async getExpiredFiles() {
    const now = new Date();
    const results = await db
      .select()
      .from(FileMetadataTable)
      .where(
        and(
          eq(FileMetadataTable.status, "active"),
          sql`${FileMetadataTable.expiresAt} IS NOT NULL AND ${FileMetadataTable.expiresAt} < ${now}`,
        ),
      )
      .orderBy(FileMetadataTable.expiresAt);
    return results as FileMetadataRecord[];
  },

  async getFilesExpiringBefore(cutoff) {
    const results = await db
      .select()
      .from(FileMetadataTable)
      .where(
        and(
          eq(FileMetadataTable.status, "active"),
          sql`${FileMetadataTable.expiresAt} IS NOT NULL AND ${FileMetadataTable.expiresAt} < ${cutoff}`,
        ),
      )
      .orderBy(FileMetadataTable.expiresAt);
    return results as FileMetadataRecord[];
  },

  async getSoftDeletedFiles(olderThan) {
    const results = await db
      .select()
      .from(FileMetadataTable)
      .where(
        and(
          eq(FileMetadataTable.status, "soft_deleted"),
          sql`${FileMetadataTable.deletedAt} IS NOT NULL AND ${FileMetadataTable.deletedAt} < ${olderThan}`,
        ),
      )
      .orderBy(FileMetadataTable.deletedAt);
    return results as FileMetadataRecord[];
  },

  async getOrphanedFiles() {
    // Files whose thread no longer exists (thread deleted but file metadata remains)
    const results = await db
      .select()
      .from(FileMetadataTable)
      .where(
        and(
          eq(FileMetadataTable.status, "active"),
          sql`${FileMetadataTable.threadId} IS NOT NULL`,
          sql`NOT EXISTS (
            SELECT 1 FROM "chat_thread"
            WHERE "chat_thread"."id" = ${FileMetadataTable.threadId}
          )`,
        ),
      );
    return results as FileMetadataRecord[];
  },

  async getStorageStats(userId) {
    const results = await db
      .select({
        fileCategory: FileMetadataTable.fileCategory,
        count: sql<number>`count(*)::int`,
        size: sql<number>`coalesce(sum(${FileMetadataTable.fileSize}), 0)::int`,
      })
      .from(FileMetadataTable)
      .where(
        and(
          eq(FileMetadataTable.userId, userId),
          eq(FileMetadataTable.status, "active"),
        ),
      )
      .groupBy(FileMetadataTable.fileCategory);

    const totalFiles = results.reduce((sum, r) => sum + r.count, 0);
    const totalSize = results.reduce((sum, r) => sum + r.size, 0);

    const byCategory: Record<FileCategory, { count: number; size: number }> = {
      ai_generated: { count: 0, size: 0 },
      user_upload: { count: 0, size: 0 },
      attachment: { count: 0, size: 0 },
      cache: { count: 0, size: 0 },
      temp: { count: 0, size: 0 },
      log: { count: 0, size: 0 },
    };

    for (const r of results) {
      if (r.fileCategory in byCategory) {
        byCategory[r.fileCategory as FileCategory] = {
          count: r.count,
          size: r.size,
        };
      }
    }

    return { totalFiles, totalSize, byCategory };
  },

  async pruneExpiredRecords() {
    const now = new Date();
    // Delete records that have been expired/soft_deleted for more than 7 days
    const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const result = await db.delete(FileMetadataTable).where(
      sql`(${FileMetadataTable.status} = 'expired' OR ${FileMetadataTable.status} = 'soft_deleted')
            AND ${FileMetadataTable.deletedAt} IS NOT NULL
            AND ${FileMetadataTable.deletedAt} < ${cutoff}`,
    );
    return result.rowCount ?? 0;
  },
};
