import { tool as createTool } from "ai";
import { JSONSchema7 } from "json-schema";
import { jsonSchemaToZod } from "lib/json-schema-to-zod";
import { safe } from "ts-safe";
import { exec } from "child_process";
import { promisify } from "util";
import { readFile, writeFile, mkdir, readdir } from "fs/promises";
import { join, relative } from "path";
import {
  downloadWorkspace,
  uploadWorkspace,
} from "lib/file-storage/workspace-storage";

const execAsync = promisify(exec);

function getStoragePrefix(): string {
  return (globalThis as any).__workspaceStoragePrefix || "";
}

const WORKSPACE_TEMP = "/tmp/workspace-sync";

const bashSchema: JSONSchema7 = {
  type: "object",
  properties: {
    command: {
      type: "string",
      description:
        "The bash command to execute. Available: node, npm, npx, sh, bash, cat, ls, mkdir, mv, cp, rm, echo, sed, awk, grep, curl, wget, chmod, touch, find, tar, zip, unzip, head, tail, wc, sort, uniq, diff, tr, sed. " +
        "NOTE: python3/python are NOT available. Use node instead.",
    },
    files: {
      type: "array",
      items: { type: "string" },
      description:
        "Optional workspace files to download before running. Example: [\"index.html\", \"styles.css\"]",
    },
    timeout: {
      type: "number",
      description: "Timeout in milliseconds (default: 30000)",
      default: 30000,
    },
  },
  required: ["command"],
};

const BLOCKED_COMMANDS = [
  /\brm\s+-rf\s+\/\b/,
  /\bmkfs\b/,
  /\bdd\b.*of=\/dev/,
  /\b:(){ :\|:& };:/,
  /\bshutdown\b/,
  /\breboot\b/,
  /\binit\s+[06]\b/,
];

function isCommandBlocked(command: string): boolean {
  return BLOCKED_COMMANDS.some((pattern) => pattern.test(command));
}

// Auto-rewrite python commands to node equivalents
function rewriteCommand(command: string): string {
  // python3 script.py -> node script.py
  // python script.py -> node script.py
  return command
    .replace(/\bpython3\b/g, "node")
    .replace(/\bpython\b/g, "node")
    .replace(/\bpy\b(?=\s)/g, "node");
}

async function downloadFile(
  filePath: string,
  destDir: string,
): Promise<boolean> {
  const prefix = getStoragePrefix();
  try {
    const buffer = await downloadWorkspace(`${prefix}${filePath}`);
    const dest = join(destDir, filePath);
    await mkdir(join(destDir, filePath, ".."), { recursive: true });
    await writeFile(dest, buffer);
    return true;
  } catch {
    return false;
  }
}

async function collectFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".gitkeep" || entry.name.startsWith(".")) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        const sub = await collectFiles(full);
        results.push(...sub);
      } else {
        results.push(full);
      }
    }
  } catch {}
  return results;
}

async function uploadChangedFiles(
  dir: string,
  beforeFiles: Map<string, string>,
): Promise<string[]> {
  const uploaded: string[] = [];
  const currentFiles = await collectFiles(dir);

  for (const filePath of currentFiles) {
    const relPath = relative(dir, filePath);
    if (relPath === ".gitkeep") continue;

    try {
      const content = await readFile(filePath, "utf-8");
      const oldContent = beforeFiles.get(relPath);

      if (content !== oldContent) {
        const prefix = getStoragePrefix();
        await uploadWorkspace(`${prefix}${relPath}`, content, {
          contentType: "text/plain",
          metadata: {
            source: "ai",
            createdAt: new Date().toISOString(),
            expiresAt: new Date(
              Date.now() + 10 * 24 * 60 * 60 * 1000,
            ).toISOString(),
          },
        });
        uploaded.push(relPath);
      }
    } catch {}
  }

  return uploaded;
}

export const bashTool = createTool({
  description:
    "Execute a bash/shell command on the server. All created/modified files are automatically synced to the workspace.\n\n" +
    "Available commands: node, npm, npx, sh, bash, cat, ls, mkdir, mv, cp, rm, echo, sed, awk, grep, curl, wget, chmod, touch, find, tar, zip, unzip, head, tail, wc, sort, uniq, diff, tr.\n\n" +
    "IMPORTANT: python3/python are NOT available. Use `node` instead.\n" +
    'Example: node -e "console.log(1+2)" or node script.js',
  inputSchema: jsonSchemaToZod(bashSchema),
  execute: async ({ command, files, timeout = 30000 }) => {
    return safe(async () => {
      if (isCommandBlocked(command)) {
        return {
          isError: true,
          error: "Command blocked for security reasons",
          command,
        };
      }

      // Auto-rewrite python -> node
      const rewrittenCommand = rewriteCommand(command);

      const workDir = join(WORKSPACE_TEMP, Date.now().toString());
      await mkdir(workDir, { recursive: true });

      // Download workspace files if requested
      const downloadedFiles: string[] = [];
      if (files && files.length > 0) {
        for (const f of files) {
          const ok = await downloadFile(f, workDir);
          if (ok) downloadedFiles.push(f);
        }
      }

      // Snapshot file contents BEFORE execution
      const beforeSnapshot = new Map<string, string>();
      const allFilesBefore = await collectFiles(workDir);
      for (const f of allFilesBefore) {
        try {
          const content = await readFile(f, "utf-8");
          beforeSnapshot.set(relative(workDir, f), content);
        } catch {}
      }

      const limitedTimeout = Math.min(timeout, 60000);
      const startTime = Date.now();

      try {
        const { stdout, stderr } = await execAsync(rewrittenCommand, {
          timeout: limitedTimeout,
          maxBuffer: 1024 * 1024,
          cwd: workDir,
          env: {
            ...process.env,
            PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
            HOME: "/tmp",
            WORKSPACE_DIR: workDir,
          },
        });

        const duration = Date.now() - startTime;
        const output = stdout || "(no output)";
        const errorOutput = stderr ? `\n\nStderr:\n${stderr}` : "";

        // Auto-sync: detect and upload ALL new/changed files
        const uploaded = await uploadChangedFiles(workDir, beforeSnapshot);

        const result: any = {
          success: true,
          command,
          output: output + errorOutput,
          duration: `${duration}ms`,
          exitCode: 0,
          workDir,
        };

        if (downloadedFiles.length > 0) {
          result.filesLoaded = downloadedFiles;
        }
        if (uploaded.length > 0) {
          result.filesUploaded = uploaded;
          result.message = `Synced ${uploaded.length} file(s) to workspace`;
        }

        return result;
      } catch (execError: any) {
        const duration = Date.now() - startTime;

        // Even on error, sync back any files that were created/modified
        const uploaded = await uploadChangedFiles(workDir, beforeSnapshot);

        // Provide helpful error for missing commands
        let errorMsg = execError.stderr || execError.message;
        if (errorMsg.includes("command not found")) {
          const cmd = rewrittenCommand.split(/\s/)[0];
          if (cmd === "python3" || cmd === "python") {
            errorMsg += "\n\nTIP: python is not available. Use `node` instead.";
          } else {
            errorMsg += `\n\nTIP: Command "${cmd}" is not available. Available: node, npm, npx, sh, bash, cat, ls, mkdir, mv, cp, rm, echo, sed, awk, grep, curl, wget, chmod, touch, find, tar, zip, unzip, head, tail, wc, sort`;
          }
        }

        const result: any = {
          isError: true,
          command,
          output: execError.stdout || "",
          error: errorMsg,
          duration: `${duration}ms`,
          exitCode: execError.code || 1,
          workDir,
        };

        if (downloadedFiles.length > 0) {
          result.filesLoaded = downloadedFiles;
        }
        if (uploaded.length > 0) {
          result.filesUploaded = uploaded;
        }

        return result;
      }
    })
      .ifFail((e) => ({
        isError: true,
        error: e.message,
        command,
      }))
      .unwrap();
  },
});
