/**
 * Build a public URL for a workspace file (path relative to workspace root).
 * Client-safe: only uses NEXT_PUBLIC_* env vars.
 */
export function workspacePublicUrl(path: string): string {
  const base = (
    process.env.NEXT_PUBLIC_FILE_BASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).replace(/\/$/, "");
  const clean = path.replace(/^\/+/, "").replace(/^workspace\//, "");
  if (!base) {
    return `/api/workspace/download?path=${encodeURIComponent(clean)}`;
  }
  return `${base}/workspace/${encodeURI(clean)}`;
}
