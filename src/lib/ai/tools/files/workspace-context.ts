// Workspace context - stores userId/chatId path for secure file isolation

let currentPath: string | null = null;

export function setWorkspacePath(userId: string, threadId: string) {
  currentPath = `${userId}/${threadId}`;
}

export function getWorkspacePath(): string | null {
  return currentPath;
}

export function clearWorkspacePath() {
  currentPath = null;
}

// Legacy compat
export function setWorkspaceThreadId(_threadId: string | null) {
  // no-op, use setWorkspacePath instead
}

export function getWorkspaceThreadId(): string | null {
  // extract threadId from path
  if (!currentPath) return null;
  const parts = currentPath.split("/");
  return parts[1] || null;
}

export function getWorkspacePrefix(): string {
  if (!currentPath) return "";
  return `${currentPath}/`;
}
