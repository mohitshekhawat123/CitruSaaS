import { Router, type Request, type Response } from "express";
import { prisma } from "../config/prisma.js";
import usermiddleware from "../services/userMiddlerware.js";
import { requireOwnedProject } from "../services/ownership.js";
import {
  deleteEnvVar, isBackendSecretValue, listEnvVars, setEnvVars, validateEnvKey,
  EnvManagerUnavailable,
} from "../services/envService.js";
import { validateStackSelection } from "../config/stack.js";
import { requiredEnvVars } from "../services/stackGenerator.js";

const router = Router();

// All env endpoints require JWT + project ownership (Phase 0 rules).
// Plaintext values are accepted on PUT and never returned afterwards.
router.use("/projects", usermiddleware);

function handleError(res: Response, err: any) {
  if (err instanceof EnvManagerUnavailable) {
    return res.status(503).json({ error: err.message });
  }
  console.error(err);
  return res.status(500).json({ error: err?.message || "Env manager error" });
}

/** Required vars from the stack selection, falling back to .env.example. */
async function requiredForProject(projectId: string) {
  const manifest = await prisma.file.findFirst({
    where: { projectId, path: "citrusaas.json" },
  });
  if (manifest?.content) {
    try {
      const parsed = JSON.parse(manifest.content);
      const result = validateStackSelection(parsed.selection);
      if (result.ok) return requiredEnvVars(result.selection);
    } catch { /* fall through to .env.example */ }
  }
  const example = await prisma.file.findFirst({
    where: { projectId, path: ".env.example" },
  });
  const required: { name: string; comment: string }[] = [];
  let comment = "";
  for (const line of (example?.content ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) { comment = trimmed.replace(/^#\s*/, ""); continue; }
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=/);
    if (match && match[1] !== "PORT") required.push({ name: match[1]!, comment });
    comment = "";
  }
  return required;
}

router.get("/projects/:id/env", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    const [vars, required] = await Promise.all([
      listEnvVars(project.id),
      requiredForProject(project.id),
    ]);
    const setKeys = new Set(vars.map((v) => v.key));
    res.json({
      vars,
      required: required.map((r) => ({ ...r, isSet: setKeys.has(r.name) })),
      missing: required.filter((r) => !setKeys.has(r.name)).map((r) => r.name),
    });
  } catch (err: any) {
    handleError(res, err);
  }
});

router.put("/projects/:id/env", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    // Accept { key, value } or { vars: { KEY: "value", ... } }.
    const entries: [string, unknown][] = req.body?.vars && typeof req.body.vars === "object"
      ? Object.entries(req.body.vars)
      : [[req.body?.key, req.body?.value]];
    if (!entries.length) return res.status(400).json({ error: "No env vars provided" });
    const validated = new Map<string, string>();
    for (const [rawKey, rawValue] of entries) {
      const check = validateEnvKey(rawKey);
      if (!check.ok) return res.status(400).json({ error: check.error });
      if (typeof rawValue !== "string" || rawValue.length === 0) {
        return res.status(400).json({ error: `Value for ${check.key} must be a non-empty string` });
      }
      if (rawValue.length > 8192) {
        return res.status(400).json({ error: `Value for ${check.key} is too long (max 8192 chars)` });
      }
      if (isBackendSecretValue(rawValue)) {
        return res.status(400).json({ error: "A backend secret cannot be stored as a project env var." });
      }
      validated.set(check.key, rawValue);
    }
    await setEnvVars(project.id, validated);
    const vars = await listEnvVars(project.id);
    res.json({ vars });
  } catch (err: any) {
    handleError(res, err);
  }
});

router.delete("/projects/:id/env/:key", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  try {
    const check = validateEnvKey(req.params.key);
    if (!check.ok) return res.status(400).json({ error: check.error });
    const removed = await deleteEnvVar(project.id, check.key);
    if (!removed) return res.status(404).json({ error: `Env var ${check.key} is not set` });
    res.json({ vars: await listEnvVars(project.id) });
  } catch (err: any) {
    handleError(res, err);
  }
});

export default router;
