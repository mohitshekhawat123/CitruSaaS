// Stack selection model — single source of truth for generation rules.
// Frontend mirrors these categories in frontend/src/types/config.ts;
// the backend re-validates every request, so invalid combos are rejected
// even if a client sends them directly.

export type StackLanguage = "javascript" | "typescript";
export type StackAuth = "jwt" | "oauth" | "sessions" | "none";
export type StackDatabase = "mongodb" | "postgresql" | "none";
export type StackExtra =
  | "websocket" | "stripe" | "zod"
  | "redis" | "razorpay" | "resend" | "cloudinary" | "swagger" | "docker";

export interface StackSelection {
  language: StackLanguage;
  auth: StackAuth;
  database: StackDatabase;
  extras: StackExtra[];
}

export const STACK_LANGUAGES: StackLanguage[] = ["javascript", "typescript"];
export const STACK_AUTHS: StackAuth[] = ["jwt", "oauth", "sessions", "none"];
export const STACK_DATABASES: StackDatabase[] = ["mongodb", "postgresql", "none"];
// Add future extras here only when a manifest exists for them in
// services/stackGenerator.ts — never offer unimplemented options.
export const STACK_EXTRAS: StackExtra[] = [
  "websocket", "stripe", "zod",
  "redis", "razorpay", "resend", "cloudinary", "swagger", "docker",
];

const ALIASES: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  postgre: "postgresql",
  postgres: "postgresql",
  mongo: "mongodb",
  session: "sessions",
  websockets: "websocket",
  openapi: "swagger",
  email: "resend",
  upload: "cloudinary",
  cache: "redis",
};

function norm(value: unknown): string {
  const v = String(value ?? "").trim().toLowerCase();
  return ALIASES[v] ?? v;
}

export type StackValidation =
  | { ok: true; selection: StackSelection }
  | { ok: false; error: string };

/**
 * Validates a raw selection. Categories language/auth/database are
 * single-choice: arrays with more than one distinct value (e.g. both
 * JavaScript and TypeScript, or JWT and OAuth) are rejected.
 */
export function validateStackSelection(raw: any): StackValidation {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Stack selection is required" };
  }

  const single = (value: unknown, field: string): string | null => {
    if (Array.isArray(value)) {
      const distinct = [...new Set(value.map(norm).filter(Boolean))];
      if (distinct.length > 1) return null;
      return distinct[0] ?? "";
    }
    return norm(value);
  };

  const language = single(raw.language, "language");
  if (language === null) {
    return { ok: false, error: "Choose only one language: JavaScript or TypeScript" };
  }
  if (!STACK_LANGUAGES.includes(language as StackLanguage)) {
    return { ok: false, error: `Invalid language "${raw.language}". Choose JavaScript or TypeScript` };
  }

  const auth = single(raw.auth ?? "none", "auth");
  if (auth === null) {
    return { ok: false, error: "Choose only one auth method: JWT, OAuth, Sessions or None" };
  }
  if (!STACK_AUTHS.includes(auth as StackAuth)) {
    return { ok: false, error: `Invalid auth "${raw.auth}". Choose JWT, OAuth, Sessions or None` };
  }

  const database = single(raw.database ?? "none", "database");
  if (database === null) {
    return { ok: false, error: "Choose only one database: MongoDB, PostgreSQL or None" };
  }
  if (!STACK_DATABASES.includes(database as StackDatabase)) {
    return { ok: false, error: `Invalid database "${raw.database}". Choose MongoDB, PostgreSQL or None` };
  }

  const rawExtras = raw.extras ?? raw.modules ?? [];
  if (!Array.isArray(rawExtras)) {
    return { ok: false, error: "Extras must be a list" };
  }
  const extras: StackExtra[] = [];
  for (const item of rawExtras) {
    const extra = norm(item);
    // Auth/database ids smuggled into extras would break exclusivity.
    if ((STACK_AUTHS as string[]).includes(extra) && extra !== "none") {
      return { ok: false, error: `"${item}" is an auth choice — pick it in the Auth category, only one auth method is allowed` };
    }
    if ((STACK_DATABASES as string[]).includes(extra) && extra !== "none") {
      return { ok: false, error: `"${item}" is a database choice — pick it in the Database category, only one database is allowed` };
    }
    if (!STACK_EXTRAS.includes(extra as StackExtra)) {
      return { ok: false, error: `Unknown extra "${item}". Available: ${STACK_EXTRAS.join(", ")}` };
    }
    if (!extras.includes(extra as StackExtra)) extras.push(extra as StackExtra);
  }

  return {
    ok: true,
    selection: {
      language: language as StackLanguage,
      auth: auth as StackAuth,
      database: database as StackDatabase,
      extras,
    },
  };
}

/** Merge an add-modules request into an existing project's selection. */
export function mergeStackSelection(
  current: StackSelection,
  raw: any
): StackValidation {
  const incoming = validateStackSelection({
    language: raw?.language ?? current.language,
    auth: raw?.auth ?? current.auth,
    database: raw?.database ?? current.database,
    extras: raw?.extras ?? [],
  });
  if (!incoming.ok) return incoming;
  const next = incoming.selection;

  if (next.language !== current.language) {
    return {
      ok: false,
      error: `Project language is already ${current.language}; it cannot be changed to ${next.language}. Create a new project to switch language.`,
    };
  }
  if (current.auth !== "none" && next.auth !== current.auth) {
    return {
      ok: false,
      error: `Project already uses ${current.auth} auth; only one auth method is allowed.`,
    };
  }
  if (current.database !== "none" && next.database !== current.database) {
    return {
      ok: false,
      error: `Project already uses ${current.database}; only one database is allowed.`,
    };
  }

  return {
    ok: true,
    selection: {
      language: current.language,
      auth: next.auth,
      database: next.database,
      extras: [...new Set([...current.extras, ...next.extras])],
    },
  };
}

export function describeStack(s: StackSelection): string {
  const parts = [
    s.language === "typescript" ? "TypeScript" : "JavaScript",
    "Express",
    s.auth !== "none" ? `${s.auth} auth` : null,
    s.database !== "none" ? s.database : null,
    ...s.extras,
  ].filter(Boolean);
  return parts.join(" · ");
}
