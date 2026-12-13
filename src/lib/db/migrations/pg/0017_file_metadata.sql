-- File Metadata Table for Smart Storage Management
-- Tracks every file in Supabase Storage for lifecycle management,
-- retention policies, orphan detection, and automatic cleanup.

CREATE TABLE IF NOT EXISTS "file_metadata" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "thread_id" uuid REFERENCES "chat_thread"("id") ON DELETE SET NULL,
  "storage_path" text NOT NULL,
  "file_name" text NOT NULL,
  "mime_type" text DEFAULT 'text/plain',
  "file_size" bigint DEFAULT 0 NOT NULL,
  "file_category" varchar DEFAULT 'ai_generated' NOT NULL,
  "status" varchar DEFAULT 'active' NOT NULL,
  "source" text,
  "created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "expires_at" timestamp,
  "deleted_at" timestamp
);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "file_metadata_user_id_idx" ON "file_metadata" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "file_metadata_thread_id_idx" ON "file_metadata" ("thread_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "file_metadata_status_idx" ON "file_metadata" ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "file_metadata_expires_at_idx" ON "file_metadata" ("expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "file_metadata_category_idx" ON "file_metadata" ("file_category");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "file_metadata_storage_path_idx" ON "file_metadata" ("storage_path");
