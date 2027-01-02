import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import type { IncomingMessage } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";
import * as pty from "node-pty";
import { WebSocket, WebSocketServer } from "ws";
import { prisma } from "../config/prisma.js";
import {
  buildContainerArgs, containerName, dockerAvailable, dockerBin, dockerExec,
  executionEnabled, isProduction, isSandboxRequested,
} from "./sandboxService.js";

/**
 * Integrated terminal (Phase 2).
 *
 * Security model:
 * - Disabled in production unless ENABLE_TERMINAL=true; ENABLE_TERMINAL=false
 *   always disables it. This keeps a merged PR from silently exposing a
 *   shell on someone else's deployment.
 * - The client authenticates with its normal JWT in the first WebSocket
 *   message (not in the URL, so the token does not land in access logs).
 * - The project must belong to the token's user.
 * - Project files are materialized into backend/workspaces/<projectId>/ and
 *   the shell starts there. Paths from the DB are sanitized so a crafted
 *   file path cannot escape the workspace.
 * - The shell environment is an allowlist: backend secrets (DATABASE_URL,
 *   SUPABASE_SECRET_KEY, jwt_secret, CLIENT_SECRET, GEMINI_API_KEY, ...)
 *   are never passed to the shell, and HOME points at the workspace.
 *   Env Manager values are deliberately NOT injected here either — they
 *   are injected only into the Run child process (see envService.ts).
 * - NOTE: this is still a real shell on the host. It is meant for local
 *   development. Before exposing it publicly, run each session inside a
 *   sandbox (e.g. a Docker container per session with CPU/memory/time
 *   limits). See the README "Integrated Terminal" section.
 */

const MAX_SESSIONS_PER_USER = 3;
const AUTH_TIMEOUT_MS = 5_000;
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_SESSION_MS = 2 * 60 * 60 * 1000;
const SYNC_MAX_FILE_BYTES = 256 * 1024;
const SYNC_MAX_FILES = 500;
const SYNC_MAX_TOTAL_BYTES = 5 * 1024 * 1024;
const SYNC_SKIP_DIRS = new Set(["node_modules", ".git", ".cache", ".npm", ".config"]);
// Shell/tool history files live in the workspace because HOME points there;
// they are not project files and must never sync back.
const SYNC_SKIP_FILES = new Set([
  ".bash_history",
  ".zsh_history",
  ".node_repl_history",
  ".python_history",
]);

const backendRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const workspacesRoot = path.join(backendRoot, "workspaces");

export function isTerminalEnabled(): boolean {
  // Production: ENABLE_TERMINAL=true only counts with DOCKER_SANDBOX=true.
  return executionEnabled(process.env.ENABLE_TERMINAL);
}

interface Session {
  userId: string;
  projectId: string;
  workspaceDir: string;
  shell: pty.IPty;
  initialHashes: Map<string, string>;
  lastActivity: number;
  startedAt: number;
  finished: boolean;
}

const activeSessions = new Set<Session>();
// Rebuilding the workspace removes its previous contents. Wait for any
// in-flight startup or final sync before allowing another rebuild.
const workspaceJobs = new Map<string, Promise<unknown>>();
const startingUsers = new Map<string, string>();

function send(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function fail(ws: WebSocket, message: string, code = 4401): void {
  send(ws, { type: "error", message });
  ws.close(code, message.slice(0, 100));
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? Math.floor(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Returns a safe relative path inside the workspace, or null to skip. */
export function sanitizeRelativePath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes("\0")) return null;
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (/^[a-zA-Z]:/.test(normalized)) return null; // Windows drive path
  const segments = normalized.split("/").filter((s) => s !== "" && s !== ".");
  if (segments.length === 0 || segments.some((s) => s === "..")) return null;
  return segments.join("/");
}

export function resolveInsideWorkspace(workspaceDir: string, relPath: string): string | null {
  const target = path.resolve(workspaceDir, relPath);
  const root = path.resolve(workspaceDir);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

async function materializeProject(projectId: string, workspaceDir: string) {
  // The DB is the source of truth; start from a clean workspace so stale
  // files from an earlier session cannot leak into this one.
  // Windows can hold the working directory briefly after ConPTY closes.
  await fs.rm(workspaceDir, { recursive: true, force: true, maxRetries: 7 });
  await fs.mkdir(workspaceDir, { recursive: true });

  const files = await prisma.file.findMany({ where: { projectId } });
  const hashes = new Map<string, string>();
  for (const file of files) {
    const relPath = sanitizeRelativePath(file.path);
    if (!relPath) continue;
    const target = resolveInsideWorkspace(workspaceDir, relPath);
    if (!target) continue;
    if (file.type === "FOLDER") {
      await fs.mkdir(target, { recursive: true });
    } else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content ?? "", "utf8");
      hashes.set(relPath, createHash("sha256").update(file.content ?? "").digest("hex"));
    }
  }
  return hashes;
}

async function collectWorkspaceFiles(
  dir: string,
  base: string,
  out: { relPath: string; absPath: string; size: number }[],
): Promise<void> {
  if (out.length >= SYNC_MAX_FILES) return;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (out.length >= SYNC_MAX_FILES) return;
    if (entry.isSymbolicLink()) continue;
    const absPath = path.join(dir, entry.name);
    const relPath = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (SYNC_SKIP_DIRS.has(entry.name)) continue;
      await collectWorkspaceFiles(absPath, relPath, out);
    } else if (entry.isFile() && !SYNC_SKIP_FILES.has(entry.name)) {
      const stat = await fs.stat(absPath).catch(() => null);
      if (stat) out.push({ relPath, absPath, size: stat.size });
    }
  }
}

/**
 * Writes changed/new text files back to the DB. Deletions made in the
 * terminal are intentionally NOT synced (a missing file on disk must never
 * silently delete the DB copy); delete files from the file explorer instead.
 */
async function syncWorkspaceBack(session: Session): Promise<void> {
  const found: { relPath: string; absPath: string; size: number }[] = [];
  await collectWorkspaceFiles(session.workspaceDir, "", found);

  const existing = await prisma.file.findMany({
    where: { projectId: session.projectId, type: "FILE" },
  });
  const byPath = new Map(existing.map((f) => [f.path, f]));

  let totalBytes = 0;
  for (const file of found) {
    if (file.size > SYNC_MAX_FILE_BYTES) continue;
    totalBytes += file.size;
    if (totalBytes > SYNC_MAX_TOTAL_BYTES) break;

    const buffer = await fs.readFile(file.absPath).catch(() => null);
    if (!buffer || buffer.includes(0)) continue; // skip binary files
    const content = buffer.toString("utf8");
    // An unchanged shell copy must not overwrite a newer editor save.
    if (session.initialHashes.get(file.relPath) === createHash("sha256").update(content).digest("hex")) continue;

    const record = byPath.get(file.relPath);
    if (record) {
      const unchanged =
        createHash("sha256").update(record.content ?? "").digest("hex") ===
        createHash("sha256").update(content).digest("hex");
      if (!unchanged) {
        await prisma.file.update({ where: { id: record.id }, data: { content } });
      }
    } else {
      await prisma.file.create({
        data: {
          name: path.posix.basename(file.relPath),
          path: file.relPath,
          type: "FILE",
          content,
          projectId: session.projectId,
        },
      });
    }
  }
}

function shellEnvironment(workspaceDir: string): Record<string, string> {
  // Allowlist only. Backend secrets must never reach the shell.
  const allowed = [
    "PATH",
    "PATHEXT",
    "SystemRoot",
    "windir",
    "COMSPEC",
    "TEMP",
    "TMP",
    "LANG",
    "LC_ALL",
    "TERM",
    "COLORTERM",
    "USER",
    "USERNAME",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
  ];
  const env: Record<string, string> = {};
  for (const key of allowed) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  env.TERM = env.TERM || "xterm-256color";
  env.HOME = workspaceDir;
  env.USERPROFILE = workspaceDir;
  env.CITRUSAAS_TERMINAL = "1";
  return env;
}

// node-pty 1.1's bundled ConPTY waits for another output chunk after kill()
// to dispose its worker. A quiet shell may never send one. Use the input
// pipe's close event, which also works when kill is deferred during startup.
function cleanupWindowsWorker(shell: pty.IPty): void {
  if (process.platform !== "win32") return;
  const agent = (shell as pty.IPty & {
    _agent?: {
      inSocket?: NodeJS.EventEmitter;
      _conoutSocketWorker?: { dispose?: () => void };
    };
  })._agent;
  agent?.inSocket?.once("close", () => agent._conoutSocketWorker?.dispose?.());
}

function defaultShell(): { file: string; args: string[] } {
  if (process.platform === "win32") {
    return { file: "powershell.exe", args: ["-NoLogo"] };
  }
  return { file: process.env.SHELL || "bash", args: [] };
}

function isOriginAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser client; JWT auth still applies
  const allowed = [
    "http://localhost:5173",
    "http://localhost:3000",
    process.env.FRONTEND_URL,
  ].filter(Boolean) as string[];
  return allowed.includes(origin);
}

async function handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  if (!isOriginAllowed(req)) {
    fail(ws, "Origin not allowed", 4403);
    return;
  }

  const authTimer = setTimeout(() => fail(ws, "Authentication timed out"), AUTH_TIMEOUT_MS);
  let session: Session | null = null;
  let authenticating = false;

  const finish = (exited = false) => {
    if (!session || session.finished) return;
    session.finished = true;
    activeSessions.delete(session);
    if (!exited) {
      try {
        session.shell.kill();
      } catch {
        // shell already exited
      }
    }
    const { projectId } = session;
    const sync = syncWorkspaceBack(session).catch((err) =>
      console.error("[terminal] sync-back failed:", err),
    ).finally(() => workspaceJobs.delete(projectId));
    workspaceJobs.set(projectId, sync);
  };

  ws.on("close", () => {
    clearTimeout(authTimer);
    finish();
  });
  ws.on("error", () => {
    clearTimeout(authTimer);
    finish();
    ws.terminate();
  });

  ws.on("message", async (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString()) as Record<string, unknown>;
    } catch {
      if (!session) fail(ws, "Invalid message");
      return;
    }

    if (!session) {
      if (authenticating) return; // drop resize/input racing the async auth
      authenticating = true;
      // First message must authenticate.
      clearTimeout(authTimer);
      try {
        if (msg.type !== "auth") throw new Error("First message must be auth");
        const token = typeof msg.token === "string" ? msg.token : "";
        const projectId = typeof msg.projectId === "string" ? msg.projectId : "";
        if (!token || !projectId) throw new Error("token and projectId are required");

        const secret = process.env.jwt_secret;
        if (!secret) throw new Error("Server auth is not configured");
        const decoded = jwt.verify(token, secret) as { userId?: string };
        if (!decoded.userId) throw new Error("Invalid token");

        const project = await prisma.project.findUnique({ where: { id: projectId } });
        if (!project) throw new Error("Project not found");
        if (!project.userId || project.userId !== decoded.userId) {
          throw new Error("You do not own this project");
        }
        while (workspaceJobs.has(projectId) && ws.readyState === WebSocket.OPEN) {
          await workspaceJobs.get(projectId);
        }
        if (ws.readyState !== WebSocket.OPEN) return;

        const userSessionCount = [...activeSessions].filter(
          (s) => s.userId === decoded.userId,
        ).length + [...startingUsers.values()].filter(id => id === decoded.userId).length;
        if (userSessionCount >= MAX_SESSIONS_PER_USER) {
          throw new Error("Too many terminal sessions open");
        }
        if ([...activeSessions].some((s) => s.projectId === projectId)) {
          throw new Error("A terminal is already open for this project");
        }

        const workspaceDir = path.join(workspacesRoot, projectId);
        startingUsers.set(projectId, decoded.userId);
        const startup = materializeProject(projectId, workspaceDir);
        workspaceJobs.set(projectId, startup.catch(() => undefined));
        let initialHashes;
        try {
          initialHashes = await startup;
        } finally {
          startingUsers.delete(projectId);
          workspaceJobs.delete(projectId);
        }
        if (ws.readyState !== WebSocket.OPEN) return;
        const fileCount = initialHashes.size;

        let { file, args } = defaultShell();
        let sandboxNote = "";
        if (isSandboxRequested()) {
          if (await dockerAvailable()) {
            const name = containerName("term", projectId);
            await dockerExec(["rm", "-f", name], { timeoutMs: 15_000 });
            if (ws.readyState !== WebSocket.OPEN) return;
            const network = process.env.TERMINAL_NETWORK?.trim();
            file = dockerBin();
            args = buildContainerArgs({
              name, workspaceDir, interactive: true,
              env: { TERM: "xterm-256color" },
              ...(network ? { network } : {}),
              labels: { "citrusaas.kind": "terminal", "citrusaas.project": projectId },
              command: ["sh"],
            });
            sandboxNote = " (Docker sandbox: non-root, read-only rootfs, workspace mounted)";
          } else if (isProduction()) {
            throw new Error("DOCKER_SANDBOX=true but Docker is unavailable; refusing host shell in production.");
          } else {
            sandboxNote = " (WARNING: Docker unavailable — HOST shell, dev only)";
          }
        }
        const shell = pty.spawn(file, args, {
          useConptyDll: process.platform === "win32",
          name: "xterm-256color",
          cols: clamp(msg.cols, 20, 400, 80),
          rows: clamp(msg.rows, 5, 200, 24),
          cwd: workspaceDir,
          env: shellEnvironment(workspaceDir),
        });
        cleanupWindowsWorker(shell);

        session = {
          userId: decoded.userId,
          projectId,
          workspaceDir,
          initialHashes,
          shell,
          lastActivity: Date.now(),
          startedAt: Date.now(),
          finished: false,
        };
        activeSessions.add(session);

        shell.onData((data) => {
          if (session) session.lastActivity = Date.now();
          send(ws, { type: "output", data });
        });
        shell.onExit(({ exitCode }) => {
          send(ws, { type: "exit", exitCode });
          finish(true);
          ws.close(1000, "Shell exited");
        });

        send(ws, {
          type: "ready",
          message: `Terminal ready — ${fileCount} project file(s) loaded${sandboxNote}. Changes sync back when the terminal closes.`,
        });
      } catch (err) {
        fail(ws, err instanceof Error ? err.message : "Authentication failed");
      }
      return;
    }

    session.lastActivity = Date.now();
    if (msg.type === "input" && typeof msg.data === "string") {
      session.shell.write(msg.data);
    } else if (msg.type === "resize") {
      session.shell.resize(
        clamp(msg.cols, 20, 400, 80),
        clamp(msg.rows, 5, 200, 24),
      );
    }
  });
}

export function createTerminalServer(): WebSocketServer | null {
  if (!isTerminalEnabled()) {
    console.log(
      "[terminal] Integrated terminal disabled (set ENABLE_TERMINAL=true to enable outside local development).",
    );
    return null;
  }

  // noServer: webSockets.ts routes upgrade requests so the preview proxy can
  // share the same HTTP server (ws would otherwise abort non-terminal
  // upgrade handshakes with a 400).
  const wss = new WebSocketServer({ noServer: true });
  wss.on("connection", (ws, req) => {
    handleConnection(ws, req).catch((err) => {
      console.error("[terminal] connection error:", err);
      fail(ws, "Terminal failed to start", 4500);
    });
  });

  // Idle / lifetime enforcement plus keep-alive pings.
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const session of [...activeSessions]) {
      if (
        now - session.lastActivity > IDLE_TIMEOUT_MS ||
        now - session.startedAt > MAX_SESSION_MS
      ) {
        try {
          session.shell.kill();
        } catch {
          // already gone
        }
      }
    }
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.ping();
    }
  }, 30_000);
  sweeper.unref();
  wss.once("close", () => clearInterval(sweeper));

  console.log("[terminal] Integrated terminal enabled at /ws/terminal");
  return wss;
}
