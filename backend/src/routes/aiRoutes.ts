import { Router, type Request, type Response } from "express";
import usermiddleware, { type AuthedRequest } from "../services/userMiddlerware.js";
import { requireOwnedProject } from "../services/ownership.js";
import {
  aiConfigured, aiModel, buildSystemPrompt, checkRateLimit, streamAiChat,
  AiNotConfigured, type ChatMessage,
} from "../services/aiService.js";

const router = Router();

// All AI endpoints require JWT + project ownership (Phase 0 rules).
router.use("/projects", usermiddleware);

router.get("/projects/:id/ai/status", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;
  res.json({ configured: aiConfigured(), model: aiModel() });
});

function parseMessages(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) return null;
  const messages: ChatMessage[] = [];
  for (const item of raw) {
    const role = (item as any)?.role;
    const content = (item as any)?.content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim() || content.length > 8000) {
      return null;
    }
    messages.push({ role, content });
  }
  if (messages[messages.length - 1]?.role !== "user") return null;
  return messages;
}

/**
 * POST /api/projects/:id/ai/chat — SSE stream of
 *   data: {"type":"chunk","text":"..."}
 *   data: {"type":"done"} | {"type":"error","error":"..."}
 */
router.post("/projects/:id/ai/chat", async (req: Request, res: Response) => {
  const project = await requireOwnedProject(req, res, req.params.id);
  if (!project) return;

  const messages = parseMessages(req.body?.messages);
  if (!messages) {
    return res.status(400).json({ error: "messages must be 1-20 {role, content} items ending with a user message" });
  }
  if (!aiConfigured()) {
    return res.status(503).json({ error: new AiNotConfigured().message });
  }
  const userId = (req as AuthedRequest).user?.userId ?? "unknown";
  if (!checkRateLimit(userId)) {
    return res.status(429).json({ error: "Too many AI requests. Wait a minute and try again." });
  }

  const abort = new AbortController();
  req.on("close", () => abort.abort());

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  const send = (event: Record<string, unknown>) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    const systemPrompt = await buildSystemPrompt(project.id, project.name, {
      currentFilePath: typeof req.body?.currentFilePath === "string" ? req.body.currentFilePath : undefined,
      includeCurrentFile: req.body?.includeCurrentFile !== false,
      selection: typeof req.body?.selection === "string" ? req.body.selection : undefined,
      errorText: typeof req.body?.errorText === "string" ? req.body.errorText : undefined,
    });
    for await (const chunk of streamAiChat(systemPrompt, messages, abort.signal)) {
      send({ type: "chunk", text: chunk });
    }
    send({ type: "done" });
  } catch (err: any) {
    if (!abort.signal.aborted) {
      console.error("AI chat failed:", err?.message || err);
      send({ type: "error", error: err instanceof AiNotConfigured ? err.message : "AI request failed. Check the backend logs and your GEMINI_API_KEY." });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});

export default router;
