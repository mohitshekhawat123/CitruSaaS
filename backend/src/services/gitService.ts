import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../config/prisma.js";
import { decryptEnvValue, encryptEnvValue, maskEnvValue } from "./envService.js";
import { resolveInsideWorkspace, sanitizeRelativePath } from "./terminalService.js";

/**
 * Git integration — connect a project to a GitHub repository.
 *
 * Security model:
 * - GitHub OAuth only requests read:user/user:email and its token is not
 *   stored, so each project connects with a user-supplied Personal Access
 *   Token. The PAT is AES-256-GCM encrypted at rest (same service/key as
 *   the Env Manager), masked in every response, and never logged. It is
 *   handed to git via GIT_CONFIG_* environment variables (an Authorization
 *   extraheader), never embedded in the remote URL or process arguments.
 * - All endpoints require JWT + project ownership (Phase 0 rules).
 * - Workspaces live in backend/git-workspaces/<projectId>/, separate from
 *   terminal and run workspaces, so the three never clobber each other.
 *   A per-project queue serialises git operations.
 * - DB files are the source of truth: status/commit materialise DB ->
 *   workspace first; pull/checkout sync workspace -> DB afterwards (with
 *   caps). .env files and node_modules are never materialised, committed
 *   or synced; .gitignore is enforced to cover them, so Env Manager
 *   values can never be committed.
 * - Pull is fast-forward only. Divergence is a clear error, never a merge
 *   commit or conflict markers dumped into the editor.
 * - Requires the `git` CLI on the backend host.
 */

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const gitWorkspacesRoot = path.join(backendRoot, "git-workspaces");

const SYNC_MAX_FILE_BYTES = 256 * 1024;
const SYNC_MAX_FILES = 500;
const SYNC_MAX_TOTAL_BYTES = 5 * 1024 * 1024;
const GIT_TIMEOUT_MS = 120 * 1000;

export class GitError extends Error {
  httpStatus: number;
  constructor(message: string, httpStatus = 400) {
    super(message);
    this.httpStatus = httpStatus;
  }
}

// --- URL / branch validation -------------------------------------------------

export function validateRepoUrl(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  const url = String(raw ?? "").trim();
  if (/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(\.git)?\/?$/.test(url)) {
    return { ok: true, url: url.replace(/\/$/, "") };
  }
  // Local bare repos are handy for development/testing; never in production.
  if (process.env.NODE_ENV !== "production" && url.startsWith("file://")) {
    return { ok: true, url };
  }
  return {
    ok: false,
    error: "Repository URL must look like https://github.com/owner/repository",
  };
}

export function validateBranchName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  const name = String(raw ?? "").trim();
  if (
    !name || name.length > 100 || name.startsWith("-") || name.startsWith("/") ||
    name.endsWith("/") || name.endsWith(".lock") || name.includes("..") ||
    name.includes("@{") || /[\s~^:?*[\\]/.test(name)
  ) {
    return { ok: false, error: `Invalid branch name "${name}"` };
  }
  return { ok: true, name };
}

// --- git execution -----------------------------------------------------------

function redact(text: string, token: string | null): string {
  let out = text;
  if (token) {
    out = out.split(token).join("***");
    out = out.split(Buffer.from(`x-access-token:${token}`).toString("base64")).join("***");
  }
  // Belt and braces: strip any Authorization header git might echo.
  return out.replace(/Authorization:\s*\S+(?:\s+\S+)?/gi, "Authorization: ***");
}

function gitEnv(token: string | null): Record<string, string> {
  const allowed = [
    "PATH", "PATHEXT", "SystemRoot", "windir", "COMSPEC", "TEMP", "TMP",
    "LANG", "LC_ALL", "USER", "USERNAME",
    "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY",
    "http_proxy", "https_proxy", "no_proxy", "all_proxy",
    "SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS",
  ];
  const env: Record<string, string> = {};
  for (const key of allowed) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  env.GIT_TERMINAL_PROMPT = "0"; // never hang waiting for credentials
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.HOME = gitWorkspacesRoot;
  env.USERPROFILE = gitWorkspacesRoot;
  if (token) {
    // Authorization via config env vars: not in argv, not in the remote
    // URL, not persisted into .git/config.
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.https://github.com/.extraheader";
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${basic}`;
  }
  return env;
}

function runGit(
  args: string[],
  opts: { cwd?: string; token?: string | null } = {},
): Promise<{ stdout: string; stderr: string }> {
  const token = opts.token ?? null;
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      { cwd: opts.cwd, env: gitEnv(token), timeout: GIT_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
      (err: any, stdout, stderr) => {
        if (err) {
          if (err.code === "ENOENT") {
            return reject(new GitError("git CLI is not installed on the backend host", 503));
          }
          const detail = redact(String(stderr || stdout || err.message || "").trim(), token);
          return reject(new GitError(detail.split("\n").slice(-4).join("\n") || "git command failed", 400));
        }
        resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

// Per-project serialisation so concurrent clicks cannot race the workspace.
const queues = new Map<string, Promise<unknown>>();
export function withProjectLock<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  const previous = queues.get(projectId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(fn);
  queues.set(projectId, next.catch(() => undefined));
  return next;
}

function workspaceDir(projectId: string): string {
  return path.join(gitWorkspacesRoot, projectId);
}

async function getConnection(projectId: string) {
  return prisma.projectGitConnection.findUnique({ where: { projectId } });
}

function decryptToken(connection: { encryptedToken: string }): string {
  try {
    return decryptEnvValue(connection.encryptedToken);
  } catch {
    throw new GitError("Stored GitHub token is unreadable (encryption key changed?) — reconnect the repository", 503);
  }
}

async function requireConnection(projectId: string) {
  const connection = await getConnection(projectId);
  if (!connection) throw new GitError("No GitHub repository is connected to this project", 404);
  return connection;
}

// --- DB <-> workspace sync ---------------------------------------------------

function isSecretPath(relPath: string): boolean {
  const base = path.posix.basename(relPath);
  return (base === ".env" || base.startsWith(".env.")) && base !== ".env.example";
}

const GITIGNORE_LINES = ["node_modules/", ".env", ".env.*", "!.env.example"];

async function ensureGitignore(dir: string): Promise<void> {
  const file = path.join(dir, ".gitignore");
  const existing = await fs.readFile(file, "utf8").catch(() => "");
  const lines = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  const missing = GITIGNORE_LINES.filter((l) => !lines.has(l));
  if (missing.length) {
    const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
    await fs.writeFile(file, existing + prefix + missing.join("\n") + "\n", "utf8");
  }
}

/** Mirror DB files into the workspace (DB is the source of truth). */
async function materializeDbToWorkspace(projectId: string, dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const files = await prisma.file.findMany({ where: { projectId } });
  const wanted = new Set<string>();
  for (const file of files) {
    const relPath = sanitizeRelativePath(file.path);
    if (!relPath || relPath.split("/").includes("node_modules") || isSecretPath(relPath)) continue;
    if (file.type === "FILE") wanted.add(relPath);
  }
  // Remove workspace files that no longer exist in the DB (explorer
  // deletions should show up as git deletions), keeping .git intact.
  async function prune(current: string, base: string): Promise<void> {
    const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (base === "" && entry.name === ".git") continue;
      const relPath = base ? `${base}/${entry.name}` : entry.name;
      const absPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules") continue;
        await prune(absPath, relPath);
        const remaining = await fs.readdir(absPath).catch(() => ["x"]);
        if (remaining.length === 0) await fs.rmdir(absPath).catch(() => undefined);
      } else if (!wanted.has(relPath) && relPath !== ".gitignore") {
        await fs.rm(absPath, { force: true });
      }
    }
  }
  await prune(dir, "");
  for (const file of files) {
    const relPath = sanitizeRelativePath(file.path);
    if (!relPath || relPath.split("/").includes("node_modules") || isSecretPath(relPath)) continue;
    const target = resolveInsideWorkspace(dir, relPath);
    if (!target) continue;
    if (file.type === "FOLDER") {
      await fs.mkdir(target, { recursive: true });
    } else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content ?? "", "utf8");
    }
  }
  await ensureGitignore(dir);
}

/** Sync workspace files back to the DB after pull/checkout/clone. */
async function syncWorkspaceToDb(projectId: string, dir: string): Promise<{ upserted: number; deleted: number }> {
  const found: { relPath: string; absPath: string; size: number }[] = [];
  async function walk(current: string, base: string): Promise<void> {
    if (found.length >= SYNC_MAX_FILES) return;
    const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (found.length >= SYNC_MAX_FILES) return;
      if (entry.isSymbolicLink()) continue;
      if (base === "" && entry.name === ".git") continue;
      const relPath = base ? `${base}/${entry.name}` : entry.name;
      const absPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") await walk(absPath, relPath);
      } else if (entry.isFile() && !isSecretPath(relPath)) {
        const stat = await fs.stat(absPath).catch(() => null);
        if (stat) found.push({ relPath, absPath, size: stat.size });
      }
    }
  }
  await walk(dir, "");

  const existing = await prisma.file.findMany({ where: { projectId, type: "FILE" } });
  const byPath = new Map<string, any>(existing.map((f: any) => [f.path, f]));
  const seen = new Set<string>();
  let upserted = 0;
  let totalBytes = 0;
  for (const file of found) {
    if (file.size > SYNC_MAX_FILE_BYTES) continue;
    totalBytes += file.size;
    if (totalBytes > SYNC_MAX_TOTAL_BYTES) break;
    const buffer = await fs.readFile(file.absPath).catch(() => null);
    if (!buffer || buffer.includes(0)) continue; // skip binary
    const content = buffer.toString("utf8");
    seen.add(file.relPath);
    const record = byPath.get(file.relPath);
    if (record) {
      if ((record.content ?? "") !== content) {
        await prisma.file.update({ where: { id: record.id }, data: { content } });
        upserted++;
      }
    } else {
      await prisma.file.create({
        data: {
          name: path.posix.basename(file.relPath),
          path: file.relPath,
          type: "FILE",
          content,
          projectId,
        },
      });
      upserted++;
    }
  }
  // Files removed upstream disappear from the DB too — except secret
  // files, which are never synced in either direction.
  let deleted = 0;
  for (const record of existing as any[]) {
    if (!seen.has(record.path) && !isSecretPath(record.path)) {
      await prisma.file.delete({ where: { id: record.id } }).catch(() => undefined);
      deleted++;
    }
  }
  return { upserted, deleted };
}

// --- Workspace lifecycle -----------------------------------------------------

async function ensureWorkspace(projectId: string, repoUrl: string, token: string): Promise<string> {
  const dir = workspaceDir(projectId);
  const gitDir = path.join(dir, ".git");
  const hasGit = await fs.stat(gitDir).then(() => true).catch(() => false);
  if (hasGit) {
    const { stdout } = await runGit(["remote", "get-url", "origin"], { cwd: dir }).catch(() => ({ stdout: "" }));
    if (stdout.trim() === repoUrl) return dir;
  }
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
  await fs.mkdir(gitWorkspacesRoot, { recursive: true });
  // Verify reachability/credentials first so connect fails cleanly.
  await runGit(["ls-remote", repoUrl], { token });
  await runGit(["clone", "--quiet", repoUrl, dir], { token });
  return dir;
}

async function currentBranch(dir: string): Promise<string | null> {
  const { stdout } = await runGit(["branch", "--show-current"], { cwd: dir }).catch(() => ({ stdout: "" }));
  return stdout.trim() || null;
}

async function hasCommits(dir: string): Promise<boolean> {
  const { stdout } = await runGit(["rev-list", "--count", "HEAD"], { cwd: dir }).catch(() => ({ stdout: "0" }));
  return Number(stdout.trim()) > 0;
}

// --- Public operations -------------------------------------------------------

export interface GitConnectionSummary {
  connected: boolean;
  repoUrl?: string;
  branch?: string | null;
  tokenMasked?: string;
  updatedAt?: string;
}

export async function gitConnectionSummary(projectId: string): Promise<GitConnectionSummary> {
  const connection = await getConnection(projectId);
  if (!connection) return { connected: false };
  let tokenMasked = "••••";
  try {
    tokenMasked = maskEnvValue(decryptEnvValue(connection.encryptedToken));
  } catch { /* unreadable token: still report connected */ }
  const dir = workspaceDir(projectId);
  const branch = await fs.stat(path.join(dir, ".git"))
    .then(() => currentBranch(dir))
    .catch(() => null);
  return {
    connected: true,
    repoUrl: connection.repoUrl,
    branch,
    tokenMasked,
    updatedAt: connection.updatedAt?.toISOString?.() ?? String(connection.updatedAt),
  };
}

export async function connectGit(projectId: string, repoUrl: string, token: string) {
  return withProjectLock(projectId, async () => {
    const dir = await ensureWorkspace(projectId, repoUrl, token);
    await prisma.projectGitConnection.upsert({
      where: { projectId },
      create: { projectId, repoUrl, encryptedToken: encryptEnvValue(token) },
      update: { repoUrl, encryptedToken: encryptEnvValue(token) },
    });
    // Empty DB + non-empty repo = import. Otherwise DB is source of truth.
    const dbFileCount = await prisma.file.count({ where: { projectId, type: "FILE" } });
    let imported = 0;
    if (dbFileCount === 0) {
      imported = (await syncWorkspaceToDb(projectId, dir)).upserted;
    } else {
      await materializeDbToWorkspace(projectId, dir);
    }
    return { ...(await gitConnectionSummary(projectId)), importedFiles: imported };
  });
}

export async function disconnectGit(projectId: string) {
  return withProjectLock(projectId, async () => {
    await prisma.projectGitConnection.deleteMany({ where: { projectId } });
    await fs.rm(workspaceDir(projectId), { recursive: true, force: true, maxRetries: 5 });
    return { connected: false as const };
  });
}

export interface ChangedFile { path: string; status: string }

export async function gitStatus(projectId: string) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    await materializeDbToWorkspace(projectId, dir);
    const { stdout } = await runGit(["status", "--porcelain=v1", "-b"], { cwd: dir });
    const lines = stdout.split("\n").filter(Boolean);
    const header = lines.find((l) => l.startsWith("## ")) ?? "";
    const changed: ChangedFile[] = lines
      .filter((l) => !l.startsWith("## "))
      .map((l) => ({ status: l.slice(0, 2).trim() || "M", path: l.slice(3).replace(/^"|"$/g, "") }));
    let ahead = Number(header.match(/ahead (\d+)/)?.[1] ?? 0);
    const behind = Number(header.match(/behind (\d+)/)?.[1] ?? 0);
    if (!header.includes("...") || header.includes("[gone]")) {
      // No upstream tracking yet (before first push): every local commit
      // is "to push" relative to the remote branch, if it exists at all.
      const branch = await currentBranch(dir);
      if (branch && (await hasCommits(dir))) {
        const remoteRef = `refs/remotes/origin/${branch}`;
        const remoteExists = await runGit(["rev-parse", "--verify", "--quiet", remoteRef], { cwd: dir })
          .then(() => true).catch(() => false);
        const range = remoteExists ? `${remoteRef}..HEAD` : "HEAD";
        const { stdout: count } = await runGit(["rev-list", "--count", range], { cwd: dir })
          .catch(() => ({ stdout: "0" }));
        ahead = Number(count.trim()) || 0;
      }
    }
    return {
      ...(await gitConnectionSummary(projectId)),
      branch: await currentBranch(dir),
      ahead,
      behind,
      changed,
      clean: changed.length === 0,
    };
  });
}

export async function gitCommit(
  projectId: string,
  message: string,
  author: { name: string; email: string },
) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    await materializeDbToWorkspace(projectId, dir);
    await runGit(["add", "-A"], { cwd: dir });
    const { stdout: staged } = await runGit(["diff", "--cached", "--name-only"], { cwd: dir });
    if (!staged.trim()) throw new GitError("Nothing to commit — the project matches the last commit");
    await runGit(
      [
        "-c", `user.name=${author.name}`,
        "-c", `user.email=${author.email}`,
        "commit", "--quiet", "-m", message,
      ],
      { cwd: dir },
    );
    const { stdout: hash } = await runGit(["rev-parse", "--short", "HEAD"], { cwd: dir });
    return { committed: true, hash: hash.trim(), files: staged.trim().split("\n") };
  });
}

export async function gitPush(projectId: string) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    if (!(await hasCommits(dir))) {
      throw new GitError("Nothing to push — make a commit first");
    }
    const branch = await currentBranch(dir);
    if (!branch) throw new GitError("Not on a branch — check out a branch before pushing");
    try {
      await runGit(["push", "--quiet", "-u", "origin", branch], { cwd: dir, token });
    } catch (err: any) {
      if (/non-fast-forward|fetch first|rejected/i.test(err.message)) {
        throw new GitError("Push rejected: the remote has newer commits. Pull first, then push again.", 409);
      }
      throw err;
    }
    return { pushed: true, branch };
  });
}

export async function gitPull(projectId: string) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    const branch = await currentBranch(dir);
    if (!branch) throw new GitError("Not on a branch — check out a branch before pulling");
    await runGit(["fetch", "--quiet", "origin"], { cwd: dir, token });
    const remoteRef = `refs/remotes/origin/${branch}`;
    const remoteExists = await runGit(["rev-parse", "--verify", "--quiet", remoteRef], { cwd: dir })
      .then(() => true).catch(() => false);
    if (!remoteExists) {
      return { pulled: false, branch, message: `Branch "${branch}" does not exist on the remote yet — push it first.` };
    }
    if (await hasCommits(dir)) {
      try {
        await runGit(["merge", "--ff-only", "--quiet", remoteRef], { cwd: dir });
      } catch {
        throw new GitError(
          "Pull stopped: your branch and the remote have diverged (fast-forward only). " +
          "Resolve it in the terminal or on GitHub, then pull again.",
          409,
        );
      }
    } else {
      await runGit(["reset", "--hard", "--quiet", remoteRef], { cwd: dir });
    }
    const synced = await syncWorkspaceToDb(projectId, dir);
    return { pulled: true, branch, ...synced };
  });
}

export async function gitBranches(projectId: string) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    await runGit(["fetch", "--quiet", "--prune", "origin"], { cwd: dir, token }).catch(() => undefined);
    const { stdout } = await runGit(
      ["for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes/origin"],
      { cwd: dir },
    );
    const names = new Set<string>();
    for (const line of stdout.split("\n").map((l) => l.trim()).filter(Boolean)) {
      if (line === "origin/HEAD") continue;
      names.add(line.startsWith("origin/") ? line.slice("origin/".length) : line);
    }
    return { branch: await currentBranch(dir), branches: [...names].sort() };
  });
}

export async function gitCreateBranch(projectId: string, name: string) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    await materializeDbToWorkspace(projectId, dir);
    await runGit(["checkout", "-b", name], { cwd: dir });
    return { branch: name };
  });
}

export async function gitCheckout(projectId: string, name: string) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    await materializeDbToWorkspace(projectId, dir);
    const { stdout } = await runGit(["status", "--porcelain"], { cwd: dir });
    if (stdout.trim()) {
      throw new GitError("You have uncommitted changes. Commit them before switching branches.", 409);
    }
    await runGit(["fetch", "--quiet", "origin"], { cwd: dir, token }).catch(() => undefined);
    const localExists = await runGit(["rev-parse", "--verify", "--quiet", `refs/heads/${name}`], { cwd: dir })
      .then(() => true).catch(() => false);
    if (localExists) {
      await runGit(["checkout", "--quiet", name], { cwd: dir });
    } else {
      await runGit(["checkout", "--quiet", "-b", name, `origin/${name}`], { cwd: dir });
    }
    const synced = await syncWorkspaceToDb(projectId, dir);
    return { branch: name, ...synced };
  });
}

export async function gitLog(projectId: string, limit = 20) {
  return withProjectLock(projectId, async () => {
    const connection = await requireConnection(projectId);
    const token = decryptToken(connection);
    const dir = await ensureWorkspace(projectId, connection.repoUrl, token);
    if (!(await hasCommits(dir))) return { commits: [] };
    const { stdout } = await runGit(
      ["log", `-${Math.min(Math.max(limit, 1), 50)}`, "--pretty=format:%h%x1f%s%x1f%an%x1f%aI"],
      { cwd: dir },
    );
    const commits = stdout.split("\n").filter(Boolean).map((line) => {
      const [hash, subject, author, date] = line.split("\x1f");
      return { hash, subject, author, date };
    });
    return { commits };
  });
}

/** Create a repository on GitHub with the user's PAT, then connect it. */
export async function createGitHubRepoAndConnect(
  projectId: string,
  name: string,
  isPrivate: boolean,
  token: string,
) {
  if (!/^[A-Za-z0-9_.-]+$/.test(name) || name.length > 100) {
    throw new GitError("Repository name may only contain letters, digits, -, _ and .");
  }
  const response = await fetch("https://api.github.com/user/repos", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "CitruSaaS",
    },
    body: JSON.stringify({ name, private: isPrivate, auto_init: false }),
  }).catch(() => null);
  if (!response) throw new GitError("Could not reach the GitHub API", 502);
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = response.status === 401
      ? "GitHub rejected the token — check it has not expired and has repository access"
      : redact(String(data?.message || `GitHub API error (${response.status})`), token);
    throw new GitError(detail, response.status === 422 ? 409 : 400);
  }
  const repoUrl = String(data.clone_url || "").replace(/\.git$/, "");
  const check = validateRepoUrl(repoUrl);
  if (!check.ok) throw new GitError("GitHub returned an unexpected repository URL", 502);
  return connectGit(projectId, check.url, token);
}
