import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../config/prisma.js";
import { resolveInsideWorkspace, sanitizeRelativePath } from "./terminalService.js";
import { getEnvForRun } from "./envService.js";
import {
  buildContainerArgs, containerName, dockerAvailable, dockerBin, dockerExec,
  executionEnabled, isProduction, isSandboxRequested,
} from "./sandboxService.js";

/**
 * Run + Preview (Phase: run-preview).
 *
 * Security model (mirrors the terminal service):
 * - Disabled in production unless ENABLE_RUN=true; ENABLE_RUN=false always
 *   disables it. Running user code is code execution on the host: local
 *   development only until each project runs inside a sandbox (Docker).
 * - All run endpoints require the normal JWT + project ownership.
 * - The preview proxy is reached from an <iframe>, which cannot send an
 *   Authorization header, so it uses a short-lived per-run signed token:
 *   issued only to the owner by the run/status endpoints, passed once as
 *   ?preview_token=..., then kept in an HttpOnly cookie scoped to
 *   /preview/<projectId> so sub-resources work.
 * - Child environment is an allowlist plus PORT, the project's own .env
 *   file values, and Env Manager values. Backend secret names
 *   (DATABASE_URL, jwt_secret, SUPABASE_*, DODO_*, CLIENT_SECRET,
 *   GEMINI_API_KEY, ...) are stripped from the .env *file*, so a project
 *   can never read CitruSaaS's own credentials from a file. The Env
 *   Manager is the sanctioned path for the app's own DATABASE_URL /
 *   MONGODB_URI / API keys: values are encrypted at rest, injected only
 *   here, and refused/skipped if they equal a backend secret value.
 *   Env Manager values are NOT injected into the terminal shell.
 * - Run workspaces live in backend/run-workspaces/<projectId>/, separate
 *   from terminal workspaces, so Run and Terminal never clobber each other.
 *   node_modules is kept between runs (install skipped when package.json
 *   is unchanged) and is never synced back to the DB or the ZIP.
 */

export type RunState = "idle" | "installing" | "running" | "stopped" | "error";

const MAX_RUNS_PER_USER = 2;
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const START_TIMEOUT_MS = 60 * 1000;
const LOG_CAP = 500;

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const runWorkspacesRoot = path.join(backendRoot, "run-workspaces");
const npmCacheDir = path.join(backendRoot, ".npm-cache");

export function isRunEnabled(): boolean {
  // Production: ENABLE_RUN=true only counts with DOCKER_SANDBOX=true.
  return executionEnabled(process.env.ENABLE_RUN);
}

interface RunRecord {
  projectId: string;
  userId: string;
  state: RunState;
  port: number | null;
  startedAt: number | null;
  exitCode: number | null;
  error: string | null;
  logs: string[];
  child: ChildProcess | null;
  previewToken: string;
  lastActivity: number;
  stopping: boolean;
  sandbox: boolean;
  container: string | null;
}

const runs = new Map<string, RunRecord>();

function log(record: RunRecord, line: string): void {
  for (const part of line.split(/\r?\n/)) {
    if (part.trim()) record.logs.push(part);
  }
  if (record.logs.length > LOG_CAP) record.logs.splice(0, record.logs.length - LOG_CAP);
}

export interface RunStatus {
  enabled: boolean;
  state: RunState;
  port: number | null;
  startedAt: string | null;
  exitCode: number | null;
  error: string | null;
  previewPath: string | null;
  sandbox: boolean;
  logs: string[];
}

export function getRunStatus(projectId: string): RunStatus {
  const record = runs.get(projectId);
  if (!record) {
    return {
      enabled: isRunEnabled(), state: "idle", port: null, startedAt: null,
      exitCode: null, error: null, previewPath: null,
      sandbox: isSandboxRequested(), logs: [],
    };
  }
  return {
    enabled: isRunEnabled(),
    state: record.state,
    port: record.port,
    startedAt: record.startedAt ? new Date(record.startedAt).toISOString() : null,
    exitCode: record.exitCode,
    error: record.error,
    previewPath:
      record.state === "running" && record.port
        ? `/preview/${projectId}/?preview_token=${record.previewToken}`
        : null,
    sandbox: record.sandbox,
    logs: record.logs.slice(-200),
  };
}

const BACKEND_SECRET_NAMES = new Set([
  "DATABASE_URL", "jwt_secret", "JWT_SECRET_BACKEND", "CLIENT_ID", "CLIENT_SECRET",
  "GEMINI_API_KEY", "DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_WEBHOOK_KEY",
  "DODO_WEBHOOK_SECRET", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_URL", "REDIRECT_URI", "FRONTEND_URL", "ENV_ENCRYPTION_KEY",
]);

function isBackendSecretName(name: string): boolean {
  return BACKEND_SECRET_NAMES.has(name) || name.startsWith("SUPABASE_") || name.startsWith("DODO_");
}

function parseDotEnv(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, "");
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) out[key] = value;
  }
  return out;
}

function childEnvironment(
  workspaceDir: string | null, port: number,
  projectEnv: Record<string, string>,
  managerEnv: Record<string, string> = {},
) {
  const hostOnly = [
    "PATH", "PATHEXT", "SystemRoot", "windir", "COMSPEC", "TEMP", "TMP",
    "LANG", "LC_ALL", "TERM", "USER", "USERNAME", "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE",
  ];
  const allowed = [
    ...(workspaceDir ? hostOnly : []),
    // Proxy settings so npm install works behind a corporate/VM proxy.
    "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy",
    "NODE_USE_ENV_PROXY",
  ];
  const env: Record<string, string> = {};
  for (const key of allowed) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  for (const [key, value] of Object.entries(projectEnv)) {
    if (isBackendSecretName(key)) continue; // never leak backend credentials via files
    env[key] = value;
  }
  // Env Manager values win over the .env file and may use names like
  // DATABASE_URL: they are the user's own app credentials, encrypted at
  // rest and already checked against backend secret values in envService.
  for (const [key, value] of Object.entries(managerEnv)) {
    env[key] = value;
  }
  env.PORT = String(port);
  env.NODE_ENV = "development";
  if (workspaceDir) {
    env.HOME = workspaceDir;
    env.USERPROFILE = workspaceDir;
    env.npm_config_cache = npmCacheDir;
  }
  env.CITRUSAAS_RUN = "1";
  return env;
}

async function materializeForRun(projectId: string, workspaceDir: string) {
  await fs.mkdir(workspaceDir, { recursive: true });
  // Clear previous files but keep node_modules + lockfile so unchanged
  // dependencies are not reinstalled on every run.
  for (const entry of await fs.readdir(workspaceDir).catch(() => [] as string[])) {
    if (entry === "node_modules" || entry === "package-lock.json" || entry === ".citru-install-hash") continue;
    await fs.rm(path.join(workspaceDir, entry), { recursive: true, force: true, maxRetries: 5 });
  }
  const files = await prisma.file.findMany({ where: { projectId } });
  let projectEnv: Record<string, string> = {};
  for (const file of files) {
    const relPath = sanitizeRelativePath(file.path);
    if (!relPath || relPath.split("/").includes("node_modules")) continue;
    const target = resolveInsideWorkspace(workspaceDir, relPath);
    if (!target) continue;
    if (file.type === "FOLDER") {
      await fs.mkdir(target, { recursive: true });
    } else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content ?? "", "utf8");
      if (relPath === ".env") projectEnv = parseDotEnv(file.content ?? "");
    }
  }
  return projectEnv;
}

function npmCommand(): string {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function runCommand(
  record: RunRecord, command: string, args: string[], cwd: string,
  env: Record<string, string>,
): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd, env, shell: process.platform === "win32",
    });
    record.child = child;
    child.stdout?.on("data", (d) => log(record, d.toString()));
    child.stderr?.on("data", (d) => log(record, d.toString()));
    child.on("error", (err) => { log(record, `[citru] ${err.message}`); resolve(1); });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as net.AddressInfo;
      srv.close(() => resolve(addr.port));
    });
  });
}

// Docker Desktop can accept TCP connections while npm is still installing.
// Any HTTP response (including 404 or 405) proves the app is listening.
export async function waitForPreview(port: number, timeoutMs: number, isAlive: () => boolean): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (isAlive() && Date.now() < deadline) {
    const ready = await new Promise<boolean>((resolve) => {
      const req = http.request({
        host: "127.0.0.1", port, method: "HEAD", agent: false,
        signal: AbortSignal.timeout(Math.max(1, Math.min(2000, deadline - Date.now()))),
      }, (res) => {
        res.resume();
        resolve(true);
      });
      req.once("error", () => resolve(false));
      req.end();
    });
    if (ready) return isAlive();
    await delay(Math.min(300, Math.max(0, deadline - Date.now())));
  }
  return false;
}

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { shell: true });
    return;
  }
  try { process.kill(-child.pid, "SIGTERM"); } catch { try { child.kill("SIGTERM"); } catch {} }
  setTimeout(() => {
    try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch {}
  }, 3000).unref();
}

async function pipeline(record: RunRecord): Promise<void> {
  const workspaceDir = path.join(runWorkspacesRoot, record.projectId);
  try {
    record.state = "installing";
    log(record, "[citru] Preparing workspace…");
    const projectEnv = await materializeForRun(record.projectId, workspaceDir);

    const pkgRaw = await fs.readFile(path.join(workspaceDir, "package.json"), "utf8").catch(() => null);
    if (!pkgRaw) throw new Error("No package.json in project root — nothing to run.");
    const pkg = JSON.parse(pkgRaw);
    const script = pkg.scripts?.dev ? "dev" : pkg.scripts?.start ? "start" : null;
    if (!script) throw new Error("package.json has no dev or start script.");

    const port = await freePort();
    record.port = port;
    let managerEnv: Record<string, string> = {};
    try {
      const fromManager = await getEnvForRun(record.projectId);
      managerEnv = fromManager.env;
      if (Object.keys(managerEnv).length) {
        log(record, `[citru] Injecting Env Manager vars: ${Object.keys(managerEnv).sort().join(", ")}`);
      }
      if (fromManager.skipped.length) {
        log(record, `[citru] Skipped Env Manager vars (unreadable or backend-secret value): ${fromManager.skipped.join(", ")}`);
      }
    } catch (err) {
      log(record, `[citru] Env Manager unavailable: ${err instanceof Error ? err.message : "unknown error"}`);
    }
    if (isSandboxRequested()) {
      if (await dockerAvailable()) {
        record.sandbox = true;
        const env = childEnvironment(null, port, projectEnv, managerEnv);
        await pipelineSandbox(record, workspaceDir, script, port, env);
        return;
      }
      if (isProduction()) {
        throw new Error("DOCKER_SANDBOX=true but Docker is unavailable; refusing host execution in production.");
      }
      log(record, "[citru] WARNING: DOCKER_SANDBOX=true but Docker unavailable — falling back to HOST execution (dev only).");
    }

    const env = childEnvironment(workspaceDir, port, projectEnv, managerEnv);
    // Skip install when package.json is unchanged and node_modules exists.
    const pkgHash = createHash("sha256").update(pkgRaw).digest("hex");
    const hashFile = path.join(workspaceDir, ".citru-install-hash");
    const prevHash = await fs.readFile(hashFile, "utf8").catch(() => "");
    const hasModules = await fs.stat(path.join(workspaceDir, "node_modules")).then(() => true).catch(() => false);
    if (hasModules && prevHash.trim() === pkgHash) {
      log(record, "[citru] Dependencies unchanged — skipping npm install.");
    } else {
      log(record, "[citru] Installing dependencies (npm install)…");
      const code = await runCommand(record, npmCommand(), ["install", "--no-audit", "--no-fund"], workspaceDir, env);
      if (record.stopping) return;
      if (code !== 0) throw new Error(`npm install failed with exit code ${code}.`);
      await fs.writeFile(hashFile, pkgHash, "utf8").catch(() => {});
    }

    if (record.stopping) return;
    log(record, `[citru] Starting: npm run ${script} (PORT=${port})`);
    const child = spawn(npmCommand(), ["run", script], {
      cwd: workspaceDir, env,
      shell: process.platform === "win32",
      detached: process.platform !== "win32",
    });
    record.child = child;
    record.startedAt = Date.now();
    let exited = false;
    child.stdout?.on("data", (d) => log(record, d.toString()));
    child.stderr?.on("data", (d) => log(record, d.toString()));
    child.on("error", (err) => log(record, `[citru] ${err.message}`));
    child.on("close", (code) => {
      exited = true;
      record.exitCode = code;
      if (!record.stopping) {
        record.state = "error";
        record.error = `Process exited with code ${code}.`;
        log(record, `[citru] Process exited with code ${code}.`);
      }
    });

    const up = await waitForPreview(port, START_TIMEOUT_MS, () => !exited && !record.stopping);
    if (record.stopping) return;
    if (up) {
      record.state = "running";
      record.lastActivity = Date.now();
      log(record, `[citru] App is running — preview is live.`);
    } else if (!exited) {
      record.state = "error";
      record.error = `App did not open port ${port} within ${START_TIMEOUT_MS / 1000}s. Check it listens on process.env.PORT.`;
      log(record, `[citru] ${record.error}`);
      killTree(child);
    }
  } catch (err) {
    if (record.stopping) return;
    record.state = "error";
    record.error = err instanceof Error ? err.message : "Run failed.";
    log(record, `[citru] ${record.error}`);
  }
}

async function pipelineSandbox(
  record: RunRecord, workspaceDir: string, script: string, port: number,
  env: Record<string, string>,
): Promise<void> {
  const name = containerName("run", record.projectId);
  record.container = name;
  await dockerExec(["rm", "-f", name], { timeoutMs: 15_000 });
  log(record, `[citru] Sandbox: starting container ${name} (non-root, read-only rootfs, limits applied)…`);
  const child = spawn(dockerBin(), buildContainerArgs({
    name, workspaceDir, port, env,
    labels: { "citrusaas.kind": "run", "citrusaas.project": record.projectId },
    command: ["sh", "-c", `npm install --no-audit --no-fund && exec npm run ${script}`],
  }), { stdio: ["ignore", "pipe", "pipe"] });
  record.child = child;
  record.startedAt = Date.now();
  let exited = false;
  child.stdout?.on("data", (d) => log(record, d.toString()));
  child.stderr?.on("data", (d) => log(record, d.toString()));
  child.on("error", (err) => log(record, `[citru] ${err.message}`));
  child.on("close", (code) => {
    exited = true;
    record.exitCode = code;
    if (!record.stopping) {
      record.state = "error";
      record.error = `Sandbox container exited with code ${code}.`;
      log(record, `[citru] ${record.error}`);
    }
  });
  const up = await waitForPreview(port, START_TIMEOUT_MS * 3, () => !exited && !record.stopping);
  if (record.stopping) return;
  if (up) {
    record.state = "running";
    record.lastActivity = Date.now();
    log(record, "[citru] App is running in sandbox — preview is live.");
  } else if (!exited) {
    record.state = "error";
    record.error = "Sandbox app did not open its port in time. Check logs; it must listen on process.env.PORT.";
    log(record, `[citru] ${record.error}`);
    await dockerExec(["rm", "-f", name], { timeoutMs: 15_000 });
  }
}

export function startRun(projectId: string, userId: string): { ok: true; status: RunStatus } | { ok: false; httpStatus: number; error: string } {
  if (!isRunEnabled()) {
    return { ok: false, httpStatus: 403, error: "Run is disabled on this server (ENABLE_RUN)." };
  }
  const existing = runs.get(projectId);
  if (existing && (existing.state === "installing" || existing.state === "running")) {
    return { ok: true, status: getRunStatus(projectId) };
  }
  const activeForUser = [...runs.values()].filter(
    (r) => r.userId === userId && (r.state === "installing" || r.state === "running"),
  ).length;
  if (activeForUser >= MAX_RUNS_PER_USER) {
    return { ok: false, httpStatus: 429, error: `You already have ${MAX_RUNS_PER_USER} projects running. Stop one first.` };
  }
  const record: RunRecord = {
    projectId, userId, state: "installing", port: null, startedAt: null,
    exitCode: null, error: null, logs: [], child: null,
    previewToken: randomBytes(24).toString("hex"),
    lastActivity: Date.now(), stopping: false, sandbox: false, container: null,
  };
  runs.set(projectId, record);
  void pipeline(record);
  return { ok: true, status: getRunStatus(projectId) };
}

export async function stopRun(projectId: string): Promise<RunStatus> {
  const record = runs.get(projectId);
  if (!record) return getRunStatus(projectId);
  record.stopping = true;
  if (record.container) await dockerExec(["rm", "-f", record.container], { timeoutMs: 15_000 });
  if (record.child) killTree(record.child);
  record.state = "stopped";
  record.port = null;
  log(record, "[citru] Stopped.");
  return getRunStatus(projectId);
}

export function stopAllRuns(): void {
  for (const record of runs.values()) {
    record.stopping = true;
    if (record.container) void dockerExec(["rm", "-f", record.container], { timeoutMs: 15_000 });
    if (record.child) killTree(record.child);
  }
}

/** Verify a preview token (query or cookie) for a running project. */
export function verifyPreviewToken(projectId: string, token: string | null): RunRecord | null {
  const record = runs.get(projectId);
  if (!record || record.state !== "running" || !record.port || !token) return null;
  const a = Buffer.from(token);
  const b = Buffer.from(record.previewToken);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  record.lastActivity = Date.now();
  return record;
}

export function previewPort(projectId: string): number | null {
  const record = runs.get(projectId);
  return record && record.state === "running" ? record.port : null;
}

// Idle auto-stop sweeper.
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const record of runs.values()) {
    if (
      (record.state === "running" || record.state === "installing") &&
      now - record.lastActivity > IDLE_TIMEOUT_MS &&
      now - (record.startedAt ?? now) > IDLE_TIMEOUT_MS
    ) {
      log(record, "[citru] Auto-stopped after 30 minutes idle.");
      void stopRun(record.projectId);
    }
  }
}, 60_000);
sweeper.unref();
