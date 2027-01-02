import { spawn } from "node:child_process";

/**
 * Docker sandbox (Phase: deploy-sandbox).
 *
 * When DOCKER_SANDBOX=true and a Docker daemon is reachable, Run and
 * Terminal execute project code inside a locked-down container instead of
 * on the host:
 * - node:20-alpine base image, non-root `node` user
 * - read-only root filesystem, /tmp tmpfs; only the project workspace
 *   mount is writable
 * - CPU / memory / pids limits, all capabilities dropped,
 *   no-new-privileges
 * - no backend environment: only the same allowlisted/project env the
 *   host path would pass, via explicit -e flags
 * - app port published on 127.0.0.1 only, so the preview/deploy proxies
 *   remain the only way in
 * - network: default bridge (apps usually need their database/APIs);
 *   set SANDBOX_NETWORK=none to cut egress, TERMINAL_NETWORK=none for
 *   the terminal specifically.
 *
 * Production rule: ENABLE_RUN / ENABLE_TERMINAL=true in production only
 * takes effect when DOCKER_SANDBOX=true. If Docker is then unavailable,
 * execution fails loudly — it never silently falls back to the host in
 * production. Outside production, a missing Docker falls back to host
 * mode with a clear warning in the run/terminal logs.
 *
 * Honest limit: a container is isolation, not a perfect sandbox. Kernel
 * escapes exist; public multi-tenant hosting still needs host hardening,
 * egress controls and ideally a microVM/gVisor-class runtime.
 */

export function isSandboxRequested(): boolean {
  return process.env.DOCKER_SANDBOX?.trim().toLowerCase() === "true";
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Shared gate for Run/Terminal: flag=false always off; flag=true on, but
 * in production only with the sandbox; unset = on outside production.
 */
export function executionEnabled(flagValue: string | undefined): boolean {
  const flag = flagValue?.trim().toLowerCase();
  if (flag === "false") return false;
  if (flag === "true") return !isProduction() || isSandboxRequested();
  return !isProduction();
}

export interface SandboxLimits {
  cpus: string;
  memory: string;
  pids: string;
  image: string;
  network: string;
}

export function sandboxLimits(): SandboxLimits {
  return {
    cpus: process.env.SANDBOX_CPUS?.trim() || "1",
    memory: process.env.SANDBOX_MEMORY?.trim() || "512m",
    pids: process.env.SANDBOX_PIDS?.trim() || "256",
    image: process.env.SANDBOX_IMAGE?.trim() || "node:20-alpine",
    network: process.env.SANDBOX_NETWORK?.trim() || "bridge",
  };
}

let dockerProbe: Promise<boolean> | null = null;

/** Is a Docker daemon reachable? Cached; DOCKER_BIN overrides the CLI. */
export function dockerAvailable(): Promise<boolean> {
  if (!dockerProbe) {
    dockerProbe = new Promise((resolve) => {
      const child = spawn(dockerBin(), ["version", "--format", "{{.Server.Version}}"], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      child.stdout?.on("data", (d) => { out += d.toString(); });
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0 && out.trim().length > 0));
      setTimeout(() => { try { child.kill(); } catch {} resolve(false); }, 5000).unref();
    });
  }
  return dockerProbe;
}

export function dockerBin(): string {
  return process.env.DOCKER_BIN?.trim() || "docker";
}

/** Test hook: forget the cached probe (stub CLI tests). */
export function resetDockerProbe(): void {
  dockerProbe = null;
}

export interface ContainerSpec {
  name: string;
  workspaceDir: string;
  command: string[];
  env: Record<string, string>;
  /** host port published to the same container port on 127.0.0.1 */
  port?: number;
  interactive?: boolean;
  detached?: boolean;
  network?: string;
  labels?: Record<string, string>;
  image?: string;
  restart?: boolean;
  /** container workdir; default /workspace (the mount) */
  workdir?: string;
  /** mount workspaceDir at /workspace; default true, deployments use the image */
  mountWorkspace?: boolean;
}

/**
 * Build `docker run` args. Pure function so command construction is
 * unit-testable without a daemon. Env values are passed with -e; note
 * they are visible via `docker inspect` to anyone with daemon access —
 * same trust level as the host process environment.
 */
export function buildContainerArgs(spec: ContainerSpec): string[] {
  const limits = sandboxLimits();
  const args = ["run", "--rm"];
  if (spec.detached) args.push("-d");
  if (spec.interactive) args.push("-it");
  args.push(
    "--name", spec.name,
    "--user", "node",
    "--read-only",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=128m",
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--cpus", limits.cpus,
    "--memory", limits.memory,
    "--pids-limit", limits.pids,
    "--network", spec.network || limits.network,
    "-w", spec.workdir || "/workspace",
    "-e", "HOME=/tmp",
    "-e", "npm_config_cache=/tmp/.npm",
  );
  if (spec.restart) {
    // --rm and --restart conflict; deployments manage their own lifecycle.
    args.splice(args.indexOf("--rm"), 1);
    args.push("--restart", "unless-stopped");
  }
  for (const [k, v] of Object.entries(spec.labels ?? {})) {
    args.push("--label", `${k}=${v}`);
  }
  for (const [k, v] of Object.entries(spec.env)) {
    // Preserve the image's executable search path and writable temp paths.
    if (k === "PATH" || k === "HOME" || k === "npm_config_cache") continue;
    args.push("-e", `${k}=${v}`);
  }
  if (spec.mountWorkspace !== false) args.push("-v", `${spec.workspaceDir}:/workspace`);
  if (spec.port) args.push("-p", `127.0.0.1:${spec.port}:${spec.port}`);
  args.push(spec.image || limits.image, ...spec.command);
  return args;
}

export function slugify(name: string, projectId: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "app";
  const short = projectId.replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase();
  return `${base}-${short}`;
}

export function containerName(kind: "run" | "term" | "deploy", id: string): string {
  return `citru-${kind}-${id.replace(/[^a-z0-9]/gi, "").slice(0, 24).toLowerCase()}`;
}

/** Run a docker CLI command, capturing output. Never throws. */
export function dockerExec(
  args: string[],
  opts: { cwd?: string; timeoutMs?: number } = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(dockerBin(), args, { cwd: opts.cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => { stdout += d.toString(); });
    child.stderr?.on("data", (d) => { stderr += d.toString(); });
    const timer = opts.timeoutMs
      ? setTimeout(() => { try { child.kill("SIGKILL"); } catch {} }, opts.timeoutMs)
      : null;
    timer?.unref();
    child.on("error", (err) => { if (timer) clearTimeout(timer); resolve({ code: 1, stdout, stderr: err.message }); });
    child.on("close", (code) => { if (timer) clearTimeout(timer); resolve({ code: code ?? 1, stdout, stderr }); });
  });
}
