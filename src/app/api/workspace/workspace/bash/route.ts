import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

// Dangerous commands that should be blocked
const BLOCKED_COMMANDS = [
  /\brm\s+-rf\s+\/\b/, // rm -rf /
  /\bmkfs\b/,          // format disk
  /\bdd\b.*of=\/dev/,  // dd to device
  /\b:(){ :\|:& };:/,  // fork bomb
  /\bsudo\s+rm\b/,     // sudo rm
  /\bshutdown\b/,
  /\breboot\b/,
  /\binit\s+[06]\b/,
];

function isCommandBlocked(command: string): boolean {
  return BLOCKED_COMMANDS.some((pattern) => pattern.test(command));
}

export async function POST(req: NextRequest) {
  try {
    const { command, timeout = 30000 } = await req.json();

    if (!command) {
      return NextResponse.json(
        { error: "Missing command" },
        { status: 400 },
      );
    }

    if (isCommandBlocked(command)) {
      return NextResponse.json({
        isError: true,
        error: "Command blocked for security reasons",
        command,
      });
    }

    const limitedTimeout = Math.min(timeout, 60000);
    const startTime = Date.now();

    try {
      const { stdout, stderr } = await execAsync(command, {
        timeout: limitedTimeout,
        maxBuffer: 1024 * 1024,
        cwd: "/tmp",
        env: {
          ...process.env,
          PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
          HOME: "/tmp",
        },
      });

      const duration = Date.now() - startTime;
      const output = stdout || "(no output)";
      const errorOutput = stderr ? `\n\nStderr:\n${stderr}` : "";

      return NextResponse.json({
        success: true,
        command,
        output: output + errorOutput,
        duration: `${duration}ms`,
        exitCode: 0,
      });
    } catch (execError: any) {
      const duration = Date.now() - startTime;
      return NextResponse.json({
        isError: true,
        command,
        output: execError.stdout || "",
        error: execError.stderr || execError.message,
        duration: `${duration}ms`,
        exitCode: execError.code || 1,
      });
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
