import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { prisma } from "../config/prisma.js";

/**
 * Env Manager — per-project environment variables, encrypted at rest.
 *
 * Security model:
 * - Values are AES-256-GCM encrypted with ENV_ENCRYPTION_KEY (32 bytes,
 *   hex or base64) before they touch the database. Generate one with:
 *     openssl rand -hex 32
 *   In production the env manager refuses to work without the key. In
 *   development a clearly-labelled derived fallback is used with a warning
 *   so local testing works; never rely on it for real secrets.
 * - The API never returns plaintext after save: only key names, a masked
 *   preview (last 4 chars) and isSet.
 * - Values are injected ONLY into the Run child process. They are NOT
 *   injected into the terminal shell (which stays secret-free), never
 *   written into project files, and never included in the ZIP download.
 * - This is the sanctioned path for a generated app's own DATABASE_URL /
 *   MONGODB_URI / API keys. The project's .env *file* still has backend
 *   secret names stripped by the run service. As a final guard, a stored
 *   value that exactly equals one of CitruSaaS's own backend secrets is
 *   refused at save time and skipped at injection time.
 */

export class EnvManagerUnavailable extends Error {}

let warnedDevKey = false;

function encryptionKey(): Buffer {
  const raw = process.env.ENV_ENCRYPTION_KEY?.trim();
  if (raw) {
    const buf = /^[0-9a-fA-F]{64}$/.test(raw)
      ? Buffer.from(raw, "hex")
      : Buffer.from(raw, "base64");
    if (buf.length !== 32) {
      throw new EnvManagerUnavailable(
        "ENV_ENCRYPTION_KEY must be 32 bytes (64 hex chars — generate with: openssl rand -hex 32)"
      );
    }
    return buf;
  }
  if (process.env.NODE_ENV === "production") {
    throw new EnvManagerUnavailable(
      "Env Manager is disabled: set ENV_ENCRYPTION_KEY (openssl rand -hex 32) on the backend"
    );
  }
  if (!warnedDevKey) {
    warnedDevKey = true;
    console.warn(
      "[env] ENV_ENCRYPTION_KEY is not set — using a development-only derived key. " +
        "Set ENV_ENCRYPTION_KEY (openssl rand -hex 32) before storing real secrets."
    );
  }
  return createHash("sha256")
    .update("citrusaas-dev-env-key-do-not-use-in-production")
    .digest();
}

export function encryptEnvValue(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(":");
}

export function decryptEnvValue(stored: string): string {
  const [version, ivB64, tagB64, dataB64] = stored.split(":");
  if (version !== "v1" || !ivB64 || !tagB64 || dataB64 === undefined) {
    throw new Error("Stored env value has an unknown format");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function maskEnvValue(value: string): string {
  if (value.length <= 4) return "••••";
  return `••••${value.slice(-4)}`;
}

// Names that belong to CitruSaaS itself and must never be set per-project.
// DATABASE_URL / MONGODB_URI are deliberately allowed: they are the
// generated app's own database, supplied by the user through this manager.
const BLOCKED_NAMES = new Set([
  "ENV_ENCRYPTION_KEY",
  "jwt_secret",
  "CLIENT_ID",
  "CLIENT_SECRET",
  "GEMINI_API_KEY",
  "ENABLE_TERMINAL",
  "ENABLE_RUN",
]);

export function validateEnvKey(key: unknown): { ok: true; key: string } | { ok: false; error: string } {
  const name = String(key ?? "").trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    return { ok: false, error: `Invalid env var name "${name}". Use letters, digits and underscores, starting with a letter or underscore.` };
  }
  if (BLOCKED_NAMES.has(name) || name.startsWith("SUPABASE_") || name.startsWith("DODO_")) {
    return { ok: false, error: `"${name}" is reserved for CitruSaaS itself and cannot be set per-project.` };
  }
  if (name === "PORT" || name === "NODE_ENV") {
    return { ok: false, error: `"${name}" is assigned by CitruSaaS when the project runs and cannot be set.` };
  }
  return { ok: true, key: name };
}

/** Values of CitruSaaS's own secrets, for the equality guard. */
function backendSecretValues(): Set<string> {
  const names = [
    "DATABASE_URL", "jwt_secret", "CLIENT_SECRET", "GEMINI_API_KEY",
    "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ENV_ENCRYPTION_KEY",
    "DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_WEBHOOK_KEY", "DODO_WEBHOOK_SECRET",
  ];
  const values = new Set<string>();
  for (const name of names) {
    const value = process.env[name];
    if (value && value.length >= 8) values.add(value);
  }
  return values;
}

export function isBackendSecretValue(value: string): boolean {
  return backendSecretValues().has(value);
}

export interface EnvVarSummary {
  key: string;
  masked: string;
  isSet: true;
  updatedAt: string;
}

export async function listEnvVars(projectId: string): Promise<EnvVarSummary[]> {
  const rows = await prisma.projectEnvVar.findMany({
    where: { projectId },
    orderBy: { key: "asc" },
  });
  return rows.map((row: any) => {
    let masked = "••••";
    try {
      masked = maskEnvValue(decryptEnvValue(row.encryptedValue));
    } catch {
      masked = "•••• (unreadable — encryption key changed?)";
    }
    return { key: row.key, masked, isSet: true as const, updatedAt: row.updatedAt?.toISOString?.() ?? String(row.updatedAt) };
  });
}

export async function setEnvVar(projectId: string, key: string, value: string): Promise<void> {
  if (isBackendSecretValue(value)) {
    throw new Error("That value matches a CitruSaaS backend secret and cannot be stored as a project env var.");
  }
  const encryptedValue = encryptEnvValue(value);
  await prisma.projectEnvVar.upsert({
    where: { projectId_key: { projectId, key } },
    create: { projectId, key, encryptedValue },
    update: { encryptedValue },
  });
}

export async function deleteEnvVar(projectId: string, key: string): Promise<boolean> {
  const result = await prisma.projectEnvVar.deleteMany({ where: { projectId, key } });
  return result.count > 0;
}

/**
 * Decrypted env vars for injection into the Run child process.
 * Values equal to a backend secret are skipped (defence in depth — save
 * already refuses them) and reported by name so the run log can warn.
 */
export async function getEnvForRun(
  projectId: string
): Promise<{ env: Record<string, string>; skipped: string[] }> {
  const rows = await prisma.projectEnvVar.findMany({ where: { projectId } });
  const env: Record<string, string> = {};
  const skipped: string[] = [];
  for (const row of rows as any[]) {
    let value: string;
    try {
      value = decryptEnvValue(row.encryptedValue);
    } catch {
      skipped.push(row.key);
      continue;
    }
    if (isBackendSecretValue(value) || !validateEnvKey(row.key).ok) {
      skipped.push(row.key);
      continue;
    }
    env[row.key] = value;
  }
  return { env, skipped };
}
