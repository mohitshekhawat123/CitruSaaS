import http from "node:http";
import { Router, type Request, type Response } from "express";
import usermiddleware from "../services/userMiddlerware.js";
import { requireOwnedProject } from "../services/ownership.js";
import {
  deployProject, deploymentPortBySlug, getDeployment, stopDeployment,
} from "../services/deployService.js";

const router = Router();

// Management endpoints: JWT + ownership (Phase 0 rules).
router.use("/projects", usermiddleware);

router.get("/projects/:id/deployment", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  res.json(await getDeployment(project.id));
});

router.post("/projects/:id/deploy", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  const result = await deployProject(project);
  if (!result.ok) return res.status(result.httpStatus).json({ error: result.error });
  res.json(result.status);
});

router.post("/projects/:id/deployment/stop", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  res.json(await stopDeployment(project.id));
});

export default router;

// --- Public app proxy --------------------------------------------------------
// /apps/:slug/* -> the deployment container. Unauthenticated by design:
// this is the deployed public website. Only running deployments resolve;
// unknown/stopped slugs are a plain 404.

export async function appsProxyHandler(req: Request, res: Response): Promise<void> {
  const parsed = new URL(req.originalUrl, "http://apps.local");
  const match = parsed.pathname.match(/^\/apps\/([^/]+)(\/.*)?$/);
  if (!match) {
    res.status(404).json({ error: "App not found" });
    return;
  }
  const slug = decodeURIComponent(match[1]!);
  const port = await deploymentPortBySlug(slug);
  if (!port) {
    res.status(404).json({ error: "App not found or not running" });
    return;
  }
  const query = parsed.searchParams.toString();
  const rest = (match[2] || "/") + (query ? `?${query}` : "");
  const headers: Record<string, string | string[] | undefined> = { ...req.headers };
  delete headers.host;
  delete headers.authorization;
  delete headers.cookie;
  headers["x-forwarded-for"] = req.ip;
  headers["x-forwarded-proto"] = req.protocol;
  headers["x-forwarded-prefix"] = `/apps/${slug}`;

  const upstream = http.request(
    { host: "127.0.0.1", port, path: rest, method: req.method, headers },
    (upRes) => {
      res.writeHead(upRes.statusCode ?? 502, upRes.headers);
      upRes.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.status(502).json({ error: "Deployed app is not responding" });
    else res.end();
  });
  req.pipe(upstream);
}
