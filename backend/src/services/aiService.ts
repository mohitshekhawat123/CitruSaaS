import { prisma } from "../config/prisma.js";

/**
 * Citru AI assistant backed by the Gemini API (REST, no SDK).
 *
 * The API key lives only in backend/.env (GEMINI_API_KEY) and is sent to
 * Google in a header — it never reaches the frontend, logs, or the model
 * context. Project context (file tree + current file) is built server-side
 * from the DB; .env* files and Env Manager values are never included.
 */

export class AiNotConfigured extends Error {
  constructor() {
    super("AI assistant is not configured. Set GEMINI_API_KEY in backend/.env and restart the backend.");
    this.name = "AiNotConfigured";
  }
}

export function aiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function aiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

function geminiBaseUrl(): string {
  // Overridable for tests (local stub server); production uses Google.
  return (process.env.GEMINI_BASE_URL?.trim() || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
}

// ---- per-user rate limit (in-memory; single backend instance) ----
const hits = new Map<string, number[]>();

export function checkRateLimit(userId: string): boolean {
  const limit = Number(process.env.AI_RATE_LIMIT_PER_MIN) || 20;
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= limit) {
    hits.set(userId, recent);
    return false;
  }
  recent.push(now);
  hits.set(userId, recent);
  return true;
}

// ---- context building ----
const MAX_TREE_PATHS = 200;
const MAX_FILE_CHARS = 30_000;
const MAX_SELECTION_CHARS = 10_000;
const MAX_ERROR_CHARS = 4_000;

export function isEnvFilePath(path: string): boolean {
  const base = path.split("/").pop() ?? "";
  return base === ".env" || base.startsWith(".env.");
}

export interface AiContextInput {
  currentFilePath?: string;
  includeCurrentFile?: boolean;
  selection?: string;
  errorText?: string;
}

/** Build the system prompt with project context. Secrets never included. */
export async function buildSystemPrompt(projectId: string, projectName: string, input: AiContextInput): Promise<string> {
  const files = await prisma.file.findMany({
    where: { projectId },
    select: { path: true, type: true },
    orderBy: { path: "asc" },
  });
  const tree = files
    .filter((f: { path: string }) => !isEnvFilePath(f.path) || f.path.endsWith(".env.example"))
    .slice(0, MAX_TREE_PATHS)
    .map((f: { path: string }) => f.path)
    .join("\n");

  let currentFileSection = "";
  const path = input.currentFilePath?.trim();
  if (path && input.includeCurrentFile !== false && !isEnvFilePath(path)) {
    const file = await prisma.file.findFirst({ where: { projectId, path } });
    if (file?.content) {
      const content = file.content.slice(0, MAX_FILE_CHARS);
      const truncated = file.content.length > MAX_FILE_CHARS ? "\n…[truncated]" : "";
      currentFileSection = `\n\nCurrent file (${path}):\n\`\`\`\n${content}${truncated}\n\`\`\``;
    }
  }

  const selection = input.selection?.trim()
    ? `\n\nSelected code:\n\`\`\`\n${input.selection.slice(0, MAX_SELECTION_CHARS)}\n\`\`\``
    : "";
  const error = input.errorText?.trim()
    ? `\n\nRecent error/output the user is asking about:\n\`\`\`\n${input.errorText.slice(0, MAX_ERROR_CHARS)}\n\`\`\``
    : "";

  return [
    "You are Citru AI, the coding assistant inside CitruSaaS, a browser IDE where users pick a stack and get a ready-to-run project.",
    `The user's project is "${projectName}". Answer concisely and practically. When you suggest code, put it in fenced code blocks with a language tag so the user can copy or apply it. If you rewrite a whole file, output the complete file in one code block. Never invent env var values or secrets; refer to them by name and tell the user to set them in the Env panel.`,
    `\nProject files:\n${tree || "(empty project)"}`,
    currentFileSection + selection + error,
  ].join("\n");
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Stream a Gemini reply, yielding text chunks as they arrive.
 * Throws AiNotConfigured when no key is set.
 */
export async function* streamAiChat(
  systemPrompt: string,
  messages: ChatMessage[],
  signal?: AbortSignal
): AsyncGenerator<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new AiNotConfigured();

  const url = `${geminiBaseUrl()}/models/${encodeURIComponent(aiModel())}:streamGenerateContent?alt=sse`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
    }),
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gemini API error (${res.status}): ${detail.slice(0, 300) || res.statusText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const json = JSON.parse(payload);
        const parts = json?.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          if (typeof part?.text === "string" && part.text) yield part.text;
        }
      } catch { /* partial JSON line; ignore */ }
    }
  }
}
