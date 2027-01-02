import { Router, type Request, type Response } from "express";
import { prisma } from "../config/prisma.js";
import usermiddleware, { type AuthedRequest } from "../services/userMiddlerware.js";
import { requireOwnedProject } from "../services/ownership.js";
import { EnvManagerUnavailable, isBackendSecretValue } from "../services/envService.js";
import {
  GitError, connectGit, createGitHubRepoAndConnect, disconnectGit,
  gitBranches, gitCheckout, gitCommit, gitConnectionSummary, gitCreateBranch,
  gitLog, gitPull, gitPush, gitStatus, validateBranchName, validateRepoUrl,
} from "../services/gitService.js";

const router = Router();

// All git endpoints require JWT + project ownership (Phase 0 rules).
// The PAT is accepted on connect/create-repo and never returned.
router.use("/projects", usermiddleware);

function handleError(res: Response, err: any) {
  if (err instanceof GitError) return res.status(err.httpStatus).json({ error: err.message });
  if (err instanceof EnvManagerUnavailable) return res.status(503).json({ error: err.message });
  console.error(err);
  return res.status(500).json({ error: "Git operation failed" });
}

function readToken(req: Request, res: Response): string | null {
  const token = String(req.body?.token ?? "").trim();
  if (!token) {
    res.status(400).json({ error: "A GitHub Personal Access Token is required" });
    return null;
  }
  if (token.length > 512 || /\s/.test(token)) {
    res.status(400).json({ error: "That does not look like a valid GitHub token" });
    return null;
  }
  if (isBackendSecretValue(token)) {
    res.status(400).json({ error: "A backend secret cannot be used as a GitHub token." });
    return null;
  }
  return token;
}

router.get("/projects/:id/git", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    res.json(await gitConnectionSummary(project.id));
  } catch (err) { handleError(res, err); }
});

router.post("/projects/:id/git/connect", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  const check = validateRepoUrl(req.body?.repoUrl);
  if (!check.ok) return res.status(400).json({ error: check.error });
  const token = readToken(req, res);
  if (!token) return;
  try {
    res.json(await connectGit(project.id, check.url, token));
  } catch (err) { handleError(res, err); }
});

router.post("/projects/:id/git/create-repo", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  const token = readToken(req, res);
  if (!token) return;
  try {
    res.json(await createGitHubRepoAndConnect(
      project.id,
      String(req.body?.name ?? "").trim(),
      req.body?.private !== false,
      token,
    ));
  } catch (err) { handleError(res, err); }
});

router.delete("/projects/:id/git", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    res.json(await disconnectGit(project.id));
  } catch (err) { handleError(res, err); }
});

router.get("/projects/:id/git/status", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    res.json(await gitStatus(project.id));
  } catch (err) { handleError(res, err); }
});

router.post("/projects/:id/git/commit", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  const message = String(req.body?.message ?? "").trim();
  if (!message) return res.status(400).json({ error: "A commit message is required" });
  if (message.length > 500) return res.status(400).json({ error: "Commit message is too long (max 500 chars)" });
  try {
    const authUser = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: authUser.userId } }).catch(() => null);
    const author = {
      name: user?.username || authUser.username || "CitruSaaS User",
      email: user?.email || authUser.email || "user@citrusaas.local",
    };
    res.json(await gitCommit(project.id, message, author));
  } catch (err) { handleError(res, err); }
});

router.post("/projects/:id/git/push", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    res.json(await gitPush(project.id));
  } catch (err) { handleError(res, err); }
});

router.post("/projects/:id/git/pull", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    res.json(await gitPull(project.id));
  } catch (err) { handleError(res, err); }
});

router.get("/projects/:id/git/branches", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    res.json(await gitBranches(project.id));
  } catch (err) { handleError(res, err); }
});

router.post("/projects/:id/git/branches", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  const check = validateBranchName(req.body?.name);
  if (!check.ok) return res.status(400).json({ error: check.error });
  try {
    res.json(await gitCreateBranch(project.id, check.name));
  } catch (err) { handleError(res, err); }
});

router.post("/projects/:id/git/checkout", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  const check = validateBranchName(req.body?.name);
  if (!check.ok) return res.status(400).json({ error: check.error });
  try {
    res.json(await gitCheckout(project.id, check.name));
  } catch (err) { handleError(res, err); }
});

router.get("/projects/:id/git/log", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    res.json(await gitLog(project.id));
  } catch (err) { handleError(res, err); }
});

export default router;
