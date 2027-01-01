import http from "node:http";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { Router, type Request, type Response } from "express";
import usermiddleware, { type AuthedRequest } from "../services/userMiddlerware.js";
import { requireOwnedProject } from "../services/ownership.js";
import {
  getRunStatus, isRunEnabled, previewPort, startRun, stopRun, verifyPreviewToken,
} from "../services/runService.js";

const router = Router();

// All run endpoints require JWT + project ownership (Phase 0 rules).
router.use("/projects", usermiddleware);

router.post("/projects/:id/run", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  const result = startRun(project.id, (req as AuthedRequest).user.userId);
  if (!result.ok) return res.status(result.httpStatus).json({ error: result.error });
  res.json(result.status);
});

router.post("/projects/:id/stop", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  res.json(await stopRun(project.id));
});

router.get("/projects/:id/run/status", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  res.json(getRunStatus(project.id));
});

export default router;

// --- Preview proxy -----------------------------------------------------------
// GET /preview/:projectId/* -> http://127.0.0.1:<appPort>/*
// Auth: ?preview_token=... once (issued to the owner by run/status), then an
// HttpOnly cookie scoped to /preview/<projectId> for sub-resources.

function cookieToken(req: IncomingMessage, projectId: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const name = `citru_preview_${projectId}=`;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(name)) return decodeURIComponent(trimmed.slice(name.length));
  }
  return null;
}

function parsePreviewUrl(url: string): { projectId: string; rest: string; token: string | null } | null {
  const parsed = new URL(url, "http://preview.local");
  const match = parsed.pathname.match(/^\/preview\/([^/]+)(\/.*)?$/);
  if (!match) return null;
  const projectId = decodeURIComponent(match[1]!);
  const token = parsed.searchParams.get("preview_token");
  parsed.searchParams.delete("preview_token");
  const query = parsed.searchParams.toString();
  const rest = (match[2] || "/") + (query ? `?${query}` : "");
  return { projectId, rest, token };
}

export function previewProxyHandler(req: Request, res: Response): void {
  const parsed = parsePreviewUrl(req.originalUrl);
  if (!parsed) {
    res.status(404).json({ error: "Preview not found" });
    return;
  }
  const { projectId, rest, token } = parsed;
  const record = verifyPreviewToken(projectId, token ?? cookieToken(req, projectId));
  if (!record || !record.port) {
    res.status(404).json({ error: "Preview not running or token invalid" });
    return;
  }

  const headers: Record<string, string | string[] | undefined> = { ...req.headers };
  delete headers.host;
  delete headers.authorization;
  delete headers.cookie;
  headers["x-forwarded-for"] = req.ip;
  headers["x-forwarded-proto"] = req.protocol;

  const upstream = http.request(
    { host: "127.0.0.1", port: record.port, path: rest, method: req.method, headers },
    (upRes) => {
      const outHeaders: Record<string, string | string[] | undefined> = { ...upRes.headers };
      // Allow the app to render inside the IDE iframe.
      delete outHeaders["x-frame-options"];
      delete outHeaders["content-security-policy"];
      if (token) {
        outHeaders["set-cookie"] =
          `citru_preview_${projectId}=${encodeURIComponent(token)}; Path=/preview/${projectId}; HttpOnly; SameSite=Lax`;
      }
      res.writeHead(upRes.statusCode ?? 502, outHeaders);
      upRes.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.status(502).json({ error: "Preview app is not responding" });
    else res.end();
  });
  req.pipe(upstream);
}

/** WebSocket upgrade proxy for preview apps (e.g. generated WebSocket module). */
export function handlePreviewUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean {
  if (!req.url?.startsWith("/preview/")) return false;
  const parsed = parsePreviewUrl(req.url);
  if (!parsed) { socket.destroy(); return true; }
  const record = verifyPreviewToken(
    parsed.projectId, parsed.token ?? cookieToken(req, parsed.projectId),
  );
  const port = record?.port ?? previewPort(parsed.projectId);
  if (!record || !port) { socket.destroy(); return true; }

  const upstream = http.request({
    host: "127.0.0.1", port, path: parsed.rest, method: "GET",
    headers: { ...req.headers, host: `127.0.0.1:${port}` },
  });
  upstream.on("upgrade", (upRes, upSocket, upHead) => {
    const lines = [`HTTP/1.1 101 Switching Protocols`];
    for (const [key, value] of Object.entries(upRes.headers)) {
      if (value !== undefined) lines.push(`${key}: ${Array.isArray(value) ? value.join(", ") : value}`);
    }
    socket.write(lines.join("\r\n") + "\r\n\r\n");
    if (upHead.length) socket.write(upHead);
    if (head.length) upSocket.write(head);
    upSocket.pipe(socket);
    socket.pipe(upSocket);
    upSocket.on("error", () => socket.destroy());
    socket.on("error", () => upSocket.destroy());
  });
  upstream.on("error", () => socket.destroy());
  upstream.end();
  return true;
}

export { isRunEnabled };
