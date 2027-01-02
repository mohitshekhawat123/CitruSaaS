import { promises as fs } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../config/prisma.js";
import { getEnvForRun } from "./envService.js";
import {
  buildContainerArgs, containerName, dockerAvailable, dockerExec,
  isSandboxRequested, slugify,
} from "./sandboxService.js";
import { resolveInsideWorkspace, sanitizeRelativePath } from "./terminalService.js";

/**
 * Deploy (Phase: deploy-sandbox).
 *
 * A deployment builds the project's Dockerfile (generated stack projects
 * with the Docker extra already have one; otherwise a node:20-alpine
 * Dockerfile is synthesized) into an image and runs it as a locked-down
 * container (same limits as the sandbox) with Env Manager values
 * injected. The app is reachable publicly at /apps/:slug — unauthenticated
 * by design, like any deployed website; management endpoints still
 * require JWT + ownership. Deploy requires Docker: without it the deploy
 * fails with a clear error instead of pretending.
 *
 * On backend boot, reconcileDeployments() checks container labels so a
 * deployment that survived a backend restart (restart: unless-stopped)
 * is reported running again, and one whose container vanished is marked
 * stopped.
 */

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const deployWorkspacesRoot = path.join(backendRoot, "deploy-workspaces");

export interface DeploymentStatus {
  slug: string | null;
  url: string | null;
  status: "none" | "building" | "running" | "stopped" | "error";
  sandbox: boolean;
  dockerAvailable: boolean;
  lastError: string | null;
  updatedAt: string | null;
  logs: string[];
}

const buildLogs = new Map<string, string[]>();

function pushLog(projectId: string, text: string): void {
  const lines = buildLogs.get(projectId) ?? [];
  for (const line of text.split(/\r?\n/)) if (line.trim()) lines.push(line);
  buildLogs.set(projectId, lines.slice(-300));
}

async function materialize(projectId: string, dir: string): Promise<boolean> {
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  await fs.mkdir(dir, { recursive: true });
  const files = await prisma.file.findMany({ where: { projectId } });
  let hasDockerfile = false;
  for (const file of files) {
    const rel = sanitizeRelativePath(file.path);
    if (!rel || rel.split("/").includes("node_modules") || rel === ".env") continue;
    const target = resolveInsideWorkspace(dir, rel);
    if (!target) continue;
    if (file.type === "FOLDER") await fs.mkdir(target, { recursive: true });
    else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content ?? "", "utf8");
      if (rel === "Dockerfile") hasDockerfile = true;
    }
  }
  if (!hasDockerfile) {
    await fs.writeFile(path.join(dir, "Dockerfile"), [
      "FROM node:20-alpine",
      "WORKDIR /app",
      "COPY package*.json ./",
      "RUN npm install --no-audit --no-fund --omit=dev || npm install --no-audit --no-fund",
      "COPY . .",
      "USER node",
      "CMD [\"sh\", \"-c\", \"npm run start --if-present || node server.js || node index.js\"]",
      "",
    ].join("\n"), "utf8");
    await fs.writeFile(path.join(dir, ".dockerignore"), "node_modules\n.env\n.git\n", "utf8");
  }
  return hasDockerfile;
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

export async function getDeployment(projectId: string): Promise<DeploymentStatus> {
  const row = await prisma.projectDeployment.findUnique({ where: { projectId } }).catch(() => null);
  const docker = await dockerAvailable();
  if (!row) {
    return {
      slug: null, url: null, status: "none", sandbox: isSandboxRequested(),
      dockerAvailable: docker, lastError: null, updatedAt: null,
      logs: buildLogs.get(projectId) ?? [],
    };
  }
  let logs = buildLogs.get(projectId) ?? [];
  if (row.status === "running" && row.containerName && docker) {
    const res = await dockerExec(["logs", "--tail", "100", row.containerName], { timeoutMs: 10_000 });
    const containerLogs = (res.stdout + res.stderr).split(/\r?\n/).filter((l) => l.trim());
    if (containerLogs.length) logs = [...logs.slice(-50), ...containerLogs].slice(-200);
  }
  return {
    slug: row.slug,
    url: `/apps/${row.slug}/`,
    status: row.status as DeploymentStatus["status"],
    sandbox: true,
    dockerAvailable: docker,
    lastError: row.lastError,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    logs,
  };
}

export async function deployProject(
  project: { id: string; name: string },
): Promise<{ ok: true; status: DeploymentStatus } | { ok: false; httpStatus: number; error: string }> {
  if (!(await dockerAvailable())) {
    return {
      ok: false, httpStatus: 503,
      error: "Docker is not available on this server, so deployments cannot run. Install Docker and set DOCKER_SANDBOX=true.",
    };
  }
  const existing = await prisma.projectDeployment.findUnique({ where: { projectId: project.id } }).catch(() => null);
  if (existing?.status === "building") {
    return { ok: false, httpStatus: 409, error: "A deployment is already building." };
  }
  const slug = existing?.slug ?? slugify(project.name, project.id);
  const name = containerName("deploy", slug);
  const imageTag = `citru-app-${slug}:latest`;
  await prisma.projectDeployment.upsert({
    where: { projectId: project.id },
    create: { projectId: project.id, slug, status: "building", containerName: name, imageTag },
    update: { status: "building", containerName: name, imageTag, lastError: null },
  });
  buildLogs.set(project.id, [`[citru] Building image ${imageTag}…`]);
  void buildAndRun(project.id, slug, name, imageTag);
  return { ok: true, status: await getDeployment(project.id) };
}

async function buildAndRun(projectId: string, slug: string, name: string, imageTag: string): Promise<void> {
  const dir = path.join(deployWorkspacesRoot, projectId);
  try {
    await materialize(projectId, dir);
    const build = await dockerExec(["build", "-t", imageTag, "."], { cwd: dir, timeoutMs: 600_000 });
    pushLog(projectId, build.stdout + build.stderr);
    if (build.code !== 0) throw new Error("Docker build failed — see deployment logs.");
    await dockerExec(["rm", "-f", name], { timeoutMs: 20_000 });
    const port = await freePort();
    let managerEnv: Record<string, string> = {};
    try {
      managerEnv = (await getEnvForRun(projectId)).env;
    } catch { /* env manager optional */ }
    const run = await dockerExec(buildContainerArgs({
      name, workspaceDir: dir, port, detached: true, restart: true,
      workdir: "/app", mountWorkspace: false,
      image: imageTag,
      env: { ...managerEnv, PORT: String(port), NODE_ENV: "production" },
      labels: {
        "citrusaas.kind": "deploy", "citrusaas.project": projectId, "citrusaas.slug": slug,
      },
      command: [],
    }), { timeoutMs: 60_000 });
    if (run.code !== 0) throw new Error(`Container failed to start: ${run.stderr.trim().slice(0, 300)}`);
    await prisma.projectDeployment.update({
      where: { projectId },
      data: { status: "running", port, lastError: null },
    });
    pushLog(projectId, `[citru] Deployed — live at /apps/${slug}/`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Deploy failed.";
    pushLog(projectId, `[citru] ${message}`);
    await prisma.projectDeployment.update({
      where: { projectId }, data: { status: "error", lastError: message },
    }).catch(() => {});
  }
}

export async function stopDeployment(projectId: string): Promise<DeploymentStatus> {
  const row = await prisma.projectDeployment.findUnique({ where: { projectId } }).catch(() => null);
  if (row?.containerName) await dockerExec(["rm", "-f", row.containerName], { timeoutMs: 20_000 });
  if (row) {
    await prisma.projectDeployment.update({
      where: { projectId }, data: { status: "stopped", port: null },
    }).catch(() => {});
    pushLog(projectId, "[citru] Deployment stopped.");
  }
  return getDeployment(projectId);
}

/** Public proxy lookup: slug -> local port of a running deployment. */
export async function deploymentPortBySlug(slug: string): Promise<number | null> {
  const row = await prisma.projectDeployment.findUnique({ where: { slug } }).catch(() => null);
  return row && row.status === "running" ? row.port : null;
}

/** Best-effort reconcile after backend restart, via container labels. */
export async function reconcileDeployments(): Promise<void> {
  if (!(await dockerAvailable())) return;
  const rows = await prisma.projectDeployment.findMany({ where: { status: "running" } }).catch(() => []);
  for (const row of rows) {
    const res = await dockerExec(
      ["ps", "--filter", `label=citrusaas.slug=${row.slug}`, "--format", "{{.Names}}"],
      { timeoutMs: 10_000 },
    );
    if (res.code === 0 && !res.stdout.trim()) {
      await prisma.projectDeployment.update({
        where: { projectId: row.projectId }, data: { status: "stopped", port: null },
      }).catch(() => {});
    }
  }
}
