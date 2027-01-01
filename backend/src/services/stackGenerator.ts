// Manifest-based stack generator.
//
// Every selectable module declares a manifest: files it adds, npm
// dependencies, env vars, and code injections into the base skeleton's
// hooks (imports / pre-routes / middleware / routes / server). Generation
// is pure (selection -> file map) so it can be tested without a database;
// fileController writes the map into DB File records.
//
// To add a module later (Redis, Razorpay, ...): write one manifest below
// and add its id to STACK_EXTRAS in config/stack.ts. Nothing else changes.

import type { StackSelection } from "../config/stack.js";
import { describeStack } from "../config/stack.js";

export interface GeneratedFile {
  path: string;
  content: string;
}

interface EnvVar {
  name: string;
  placeholder: string;
  comment: string;
}

interface ModuleManifest {
  id: string;
  label: string;
  dependencies: Record<string, string>;
  devDependencies?: Record<string, string>;
  env: EnvVar[];
  files: (ext: string, ts: boolean) => GeneratedFile[];
  imports?: (ext: string) => string[];
  preRoutes?: string[]; // mounted before express.json() (e.g. Stripe webhook)
  middleware?: string[];
  routes?: string[];
  serverImports?: (ext: string) => string[];
  serverHooks?: string[]; // statements run with `server` (http.Server) in scope
  readme: string[];
}

const V = {
  express: "^5.2.1",
  cors: "^2.8.6",
  dotenv: "^17.3.1",
  jsonwebtoken: "^9.0.3",
  expressSession: "^1.18.1",
  mongoose: "^8.9.5",
  pg: "^8.20.0",
  zod: "^4.3.6",
  ws: "^8.23.4",
  stripe: "^17.5.0",
};

// ---------------------------------------------------------------------------
// Module manifests
// ---------------------------------------------------------------------------

const jwtManifest: ModuleManifest = {
  id: "jwt",
  label: "JWT auth",
  dependencies: { jsonwebtoken: V.jsonwebtoken },
  devDependencies: { "@types/jsonwebtoken": "^9.0.10" },
  env: [{ name: "JWT_SECRET", placeholder: "change-me-to-a-long-random-string", comment: "Secret used to sign JWTs" }],
  files: (ext) => [{ path: `src/modules/auth.${ext}`, content: jwtAuthCode(ext) }],
  imports: () => [`import authRouter from "./modules/auth.js";`],
  routes: [`app.use("/api/auth", authRouter);`],
  readme: ["JWT auth: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` (Bearer token). Users are kept in memory in this starter — swap the store in `src/modules/auth` for your database."],
};

const oauthManifest: ModuleManifest = {
  id: "oauth",
  label: "Google OAuth",
  dependencies: { jsonwebtoken: V.jsonwebtoken },
  devDependencies: { "@types/jsonwebtoken": "^9.0.10" },
  env: [
    { name: "GOOGLE_CLIENT_ID", placeholder: "your-google-client-id", comment: "Google OAuth client id (Google Cloud Console)" },
    { name: "GOOGLE_CLIENT_SECRET", placeholder: "your-google-client-secret", comment: "Google OAuth client secret" },
    { name: "GOOGLE_REDIRECT_URI", placeholder: "http://localhost:5000/api/auth/google/callback", comment: "Must match the redirect URI in Google Cloud Console" },
    { name: "JWT_SECRET", placeholder: "change-me-to-a-long-random-string", comment: "Secret used to sign the session JWT after OAuth login" },
  ],
  files: (ext) => [{ path: `src/modules/auth.${ext}`, content: oauthCode(ext) }],
  imports: () => [`import authRouter from "./modules/auth.js";`],
  routes: [`app.use("/api/auth", authRouter);`],
  readme: ["Google OAuth: open `GET /api/auth/google` to sign in; the callback returns a JWT you send as `Authorization: Bearer <token>` to `GET /api/auth/me`."],
};

const sessionsManifest: ModuleManifest = {
  id: "sessions",
  label: "Sessions & cookies",
  dependencies: { "express-session": V.expressSession },
  devDependencies: { "@types/express-session": "^1.18.1" },
  env: [{ name: "SESSION_SECRET", placeholder: "change-me-to-a-long-random-string", comment: "Secret used to sign the session cookie" }],
  files: (ext) => [{ path: `src/modules/auth.${ext}`, content: sessionsCode(ext) }],
  imports: () => [
    `import session from "express-session";`,
    `import authRouter from "./modules/auth.js";`,
  ],
  middleware: [
    `app.use(session({ secret: (() => { const s = process.env.SESSION_SECRET; if (s) return s; if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set in production"); console.warn("SESSION_SECRET not set: using a random dev secret, sessions reset on restart"); return crypto.randomUUID(); })(), resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: "lax" } }));`,
  ],
  routes: [`app.use("/api/auth", authRouter);`],
  readme: ["Session auth: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`. The session cookie is set automatically; users are kept in memory in this starter."],
};

const mongoManifest: ModuleManifest = {
  id: "mongodb",
  label: "MongoDB",
  dependencies: { mongoose: V.mongoose },
  env: [{ name: "MONGODB_URI", placeholder: "mongodb://127.0.0.1:27017/myapp", comment: "MongoDB connection string" }],
  files: (ext) => [
    { path: `src/modules/database.${ext}`, content: mongoDbCode(ext) },
    { path: `src/modules/items.${ext}`, content: mongoItemsCode(ext) },
  ],
  imports: () => [
    `import { connectDatabase, databaseStatus } from "./modules/database.js";`,
    `import itemsRouter from "./modules/items.js";`,
  ],
  middleware: [`void connectDatabase();`],
  routes: [
    `app.get("/api/db/health", (_req, res) => res.json({ database: databaseStatus() }));`,
    `app.use("/api/items", itemsRouter);`,
  ],
  readme: ["MongoDB via Mongoose: set `MONGODB_URI` in `.env`. Example CRUD at `/api/items`, connection state at `GET /api/db/health`. The server still boots if MongoDB is unreachable."],
};

const postgresManifest: ModuleManifest = {
  id: "postgresql",
  label: "PostgreSQL",
  dependencies: { pg: V.pg },
  devDependencies: { "@types/pg": "^8.18.0" },
  env: [{ name: "DATABASE_URL", placeholder: "postgresql://user:password@localhost:5432/myapp", comment: "PostgreSQL connection string" }],
  files: (ext) => [
    { path: `src/modules/database.${ext}`, content: postgresDbCode(ext) },
    { path: `src/modules/items.${ext}`, content: postgresItemsCode(ext) },
  ],
  imports: () => [
    `import { databaseStatus } from "./modules/database.js";`,
    `import itemsRouter from "./modules/items.js";`,
  ],
  routes: [
    `app.get("/api/db/health", async (_req, res) => res.json({ database: await databaseStatus() }));`,
    `app.use("/api/items", itemsRouter);`,
  ],
  readme: ["PostgreSQL via `pg`: set `DATABASE_URL` in `.env`. Example CRUD at `/api/items` (the `items` table is created on first use), connection state at `GET /api/db/health`. The server still boots if PostgreSQL is unreachable."],
};

const zodManifest: ModuleManifest = {
  id: "zod",
  label: "Zod validation",
  dependencies: { zod: V.zod },
  env: [],
  files: (ext) => [{ path: `src/modules/validation.${ext}`, content: zodCode(ext) }],
  imports: () => [`import validationRouter from "./modules/validation.js";`],
  routes: [`app.use("/api/validation", validationRouter);`],
  readme: ["Zod validation: `validate(schema)` middleware in `src/modules/validation`; try `POST /api/validation/echo` with `{ \"name\": \"Ada\", \"age\": 36 }` — invalid bodies get a 400 with field errors."],
};

const websocketManifest: ModuleManifest = {
  id: "websocket",
  label: "WebSocket",
  dependencies: { ws: V.ws },
  devDependencies: { "@types/ws": "^8.18.2" },
  env: [],
  files: (ext) => [{ path: `src/modules/websocket.${ext}`, content: websocketCode(ext) }],
  serverImports: () => [`import { attachWebSocket } from "./modules/websocket.js";`],
  serverHooks: [`attachWebSocket(server);`],
  readme: ["WebSocket: connect to `ws://localhost:<PORT>/ws`; send any text and the server echoes it back, and broadcasts a join notice to other clients."],
};

const stripeManifest: ModuleManifest = {
  id: "stripe",
  label: "Stripe payments",
  dependencies: { stripe: V.stripe },
  env: [
    { name: "STRIPE_SECRET_KEY", placeholder: "sk_test_replace_me", comment: "Stripe secret key (test mode)" },
    { name: "STRIPE_WEBHOOK_SECRET", placeholder: "whsec_replace_me", comment: "Stripe webhook signing secret" },
    { name: "CLIENT_URL", placeholder: "http://localhost:5173", comment: "Frontend URL Stripe redirects back to" },
  ],
  files: (ext) => [{ path: `src/modules/payments.${ext}`, content: stripeCode(ext) }],
  imports: () => [`import paymentsRouter, { stripeWebhook } from "./modules/payments.js";`],
  preRoutes: [`app.post("/api/payments/webhook", express.raw({ type: "application/json" }), stripeWebhook);`],
  routes: [`app.use("/api/payments", paymentsRouter);`],
  readme: ["Stripe: `POST /api/payments/checkout-session` with `{ \"amount\": 49900, \"currency\": \"inr\", \"name\": \"Pro plan\" }` returns a Checkout URL. Webhook receiver at `POST /api/payments/webhook` (raw body, signature verified when `STRIPE_WEBHOOK_SECRET` is set)."],
};

const MANIFESTS: Record<string, ModuleManifest> = {
  jwt: jwtManifest,
  oauth: oauthManifest,
  sessions: sessionsManifest,
  mongodb: mongoManifest,
  postgresql: postgresManifest,
  zod: zodManifest,
  websocket: websocketManifest,
  stripe: stripeManifest,
};

/** Env vars a selection needs (for the Env Manager's required list). */
export function requiredEnvVars(s: StackSelection): { name: string; comment: string }[] {
  const seen = new Map<string, string>();
  for (const manifest of selectedManifests(s)) {
    for (const env of manifest.env) {
      if (!seen.has(env.name)) seen.set(env.name, env.comment);
    }
  }
  return [...seen.entries()].map(([name, comment]) => ({ name, comment }));
}

export function selectedManifests(s: StackSelection): ModuleManifest[] {
  const ids = [
    ...(s.auth !== "none" ? [s.auth] : []),
    ...(s.database !== "none" ? [s.database] : []),
    ...s.extras,
  ];
  return ids.map((id) => {
    const manifest = MANIFESTS[id];
    if (!manifest) throw new Error(`No manifest for module "${id}"`);
    return manifest;
  });
}

// ---------------------------------------------------------------------------
// Base skeleton + generation
// ---------------------------------------------------------------------------

function slugify(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "citrusaas-project";
}

function baseAppCode(ext: string, manifests: ModuleManifest[]): string {
  const imports = manifests.flatMap((m) => m.imports?.(ext) ?? []);
  const preRoutes = manifests.flatMap((m) => m.preRoutes ?? []);
  const middleware = manifests.flatMap((m) => m.middleware ?? []);
  const routes = manifests.flatMap((m) => m.routes ?? []);
  const ts = ext === "ts";
  return `import "dotenv/config";
import express${ts ? ", { type Request, type Response }" : ""} from "express";
import cors from "cors";
// @HOOK: IMPORTS
${imports.join("\n")}


const app = express();
app.use(cors());

// Routes that need the raw body (e.g. Stripe webhook) mount before JSON parsing.
// @HOOK: PRE_ROUTES
${preRoutes.join("\n")}

app.use(express.json());

// @HOOK: MIDDLEWARE
${middleware.join("\n")}

app.get("/", (_req${ts ? ": Request" : ""}, res${ts ? ": Response" : ""}) => {
  res.json({ name: process.env.npm_package_name || "citrusaas-project", status: "ok" });
});

app.get("/health", (_req${ts ? ": Request" : ""}, res${ts ? ": Response" : ""}) => {
  res.json({ status: "ok", uptime: process.uptime(), timestamp: new Date().toISOString() });
});

// @HOOK: ROUTES
${routes.join("\n")}

app.use((_req${ts ? ": Request" : ""}, res${ts ? ": Response" : ""}) => {
  res.status(404).json({ error: "Route not found" });
});

export default app;
`;
}

function baseServerCode(ext: string, manifests: ModuleManifest[]): string {
  const imports = manifests.flatMap((m) => m.serverImports?.(ext) ?? []);
  const hooks = manifests.flatMap((m) => m.serverHooks ?? []);
  return `import http from "node:http";
import app from "./app.js";
// @HOOK: SERVER_IMPORTS
${imports.join("\n")}

const port = Number(process.env.PORT || 5000);
const server = http.createServer(app);

// @HOOK: SERVER
${hooks.join("\n")}

server.listen(port, () => {
  console.log(\`Server listening on http://localhost:\${port}\`);
});
`;
}

export function generateStackProject(
  selection: StackSelection,
  projectName: string
): GeneratedFile[] {
  const ts = selection.language === "typescript";
  const ext = ts ? "ts" : "js";
  const manifests = selectedManifests(selection);

  const dependencies: Record<string, string> = {
    cors: V.cors,
    dotenv: V.dotenv,
    express: V.express,
  };
  const devDependencies: Record<string, string> = {};
  if (ts) {
    Object.assign(devDependencies, {
      "@types/cors": "^2.8.19",
      "@types/express": "^5.0.6",
      "@types/node": "^25.1.0",
      tsx: "^4.21.0",
      typescript: "^5.9.3",
    });
  }
  for (const m of manifests) {
    Object.assign(dependencies, m.dependencies);
    if (ts && m.devDependencies) Object.assign(devDependencies, m.devDependencies);
  }

  const sortRecord = (r: Record<string, string>) =>
    Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b)));

  const packageJson = {
    name: slugify(projectName),
    version: "1.0.0",
    private: true,
    type: "module",
    description: `Generated by CitruSaaS — ${describeStack(selection)}`,
    main: ts ? "dist/server.js" : "src/server.js",
    scripts: ts
      ? {
          dev: "tsx watch src/server.ts",
          build: "tsc",
          start: "node dist/server.js",
          typecheck: "tsc --noEmit",
        }
      : {
          dev: "node --watch src/server.js",
          start: "node src/server.js",
        },
    dependencies: sortRecord(dependencies),
    ...(Object.keys(devDependencies).length
      ? { devDependencies: sortRecord(devDependencies) }
      : {}),
  };

  const envVars: EnvVar[] = [
    { name: "PORT", placeholder: "5000", comment: "Port the server listens on" },
    ...manifests.flatMap((m) => m.env),
  ];
  const envExample = envVars
    .map((v) => `# ${v.comment}\n${v.name}=${v.placeholder}`)
    .join("\n\n") + "\n";

  const readme = `# ${projectName}

Generated by **CitruSaaS** — ${describeStack(selection)}.

## Run it

\`\`\`bash
npm install
cp .env.example .env   # fill in your own values
npm run dev
\`\`\`

Server: http://localhost:5000 · Health: \`GET /health\`

${ts ? "TypeScript: `npm run build` compiles to `dist/`, `npm start` runs the build.\n" : ""}
## What's inside

- Express server with CORS, JSON parsing and \`/health\` (\`src/app.${ext}\`, \`src/server.${ext}\`)
${manifests.map((m) => `- **${m.label}** — ${m.readme.join(" ")}`).join("\n") || "- No extra modules selected."}

## Notes

- \`node_modules/\` is never committed or downloaded with the project ZIP — \`npm install\` recreates it from \`package.json\`.
- Secrets live in \`.env\` (git-ignored). \`.env.example\` lists every variable this stack needs.
- Your stack selection is recorded in \`citrusaas.json\`; adding modules from CitruSaaS regenerates the generated files.
`;

  const files: GeneratedFile[] = [
    { path: "package.json", content: JSON.stringify(packageJson, null, 2) + "\n" },
    { path: ".env.example", content: envExample },
    { path: ".gitignore", content: "node_modules/\n.env\ndist/\n*.log\n" },
    { path: "README.md", content: readme },
    {
      path: "citrusaas.json",
      content: JSON.stringify({ generator: "citrusaas-stack", version: 1, selection }, null, 2) + "\n",
    },
    { path: `src/app.${ext}`, content: baseAppCode(ext, manifests) },
    { path: `src/server.${ext}`, content: baseServerCode(ext, manifests) },
    ...manifests.flatMap((m) => m.files(ext, ts)),
  ];

  if (ts) {
    files.push({
      path: "tsconfig.json",
      content:
        JSON.stringify(
          {
            compilerOptions: {
              target: "ES2022",
              module: "NodeNext",
              moduleResolution: "NodeNext",
              outDir: "dist",
              rootDir: "src",
              strict: false,
              esModuleInterop: true,
              skipLibCheck: true,
              forceConsistentCasingInFileNames: true,
            },
            include: ["src"],
          },
          null,
          2
        ) + "\n",
    });
  }

  // Safety: generated projects never carry node_modules or real env files.
  return files.filter(
    (f) => !f.path.split("/").includes("node_modules") && f.path !== ".env"
  );
}

// ---------------------------------------------------------------------------
// Generated module code (starter implementations, wired by the manifests)
// ---------------------------------------------------------------------------

function passwordHelpers(): string {
  return `import crypto from "node:crypto";

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return salt + ":" + hash;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, "hex"));
}
`;
}

function jwtAuthCode(ext: string): string {
  const ts = ext === "ts";
  return `// JWT auth module — generated by CitruSaaS.
// Users are stored in memory in this starter; swap "users" for your
// database model when you are ready.
import { Router } from "express";
import jwt from "jsonwebtoken";
${passwordHelpers()}
const router = Router();
const users = new Map${ts ? "<string, any>" : ""}();
const devSecret = crypto.randomUUID();
if (!process.env.JWT_SECRET && process.env.NODE_ENV !== "production") {
  console.warn("JWT_SECRET not set: using a random dev secret, tokens reset on restart");
}
const secret = () => {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be set in production");
  return devSecret;
};

function publicUser(user${ts ? ": any" : ""}) {
  return { id: user.id, name: user.name, email: user.email };
}

router.post("/register", (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email and password are required" });
  }
  if (users.has(email)) return res.status(409).json({ error: "Email already registered" });
  const user = { id: crypto.randomUUID(), name, email, passwordHash: hashPassword(password) };
  users.set(email, user);
  const token = jwt.sign({ sub: user.id, email }, secret(), { expiresIn: "7d" });
  return res.status(201).json({ token, user: publicUser(user) });
});

router.post("/login", (req, res) => {
  const { email, password } = req.body || {};
  const user = users.get(email);
  if (!user || !verifyPassword(password || "", user.passwordHash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  const token = jwt.sign({ sub: user.id, email }, secret(), { expiresIn: "7d" });
  return res.json({ token, user: publicUser(user) });
});

router.get("/me", (req, res) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    const payload${ts ? ": any" : ""} = jwt.verify(token, secret());
    const user = users.get(payload.email);
    if (!user) return res.status(401).json({ error: "User not found" });
    return res.json({ user: publicUser(user) });
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
});

export default router;
`;
}

function oauthCode(ext: string): string {
  const ts = ext === "ts";
  return `// Google OAuth module — generated by CitruSaaS.
// Flow: GET /api/auth/google -> Google consent -> callback returns a JWT.
import { Router } from "express";
import jwt from "jsonwebtoken";

const router = Router();
const devSecret = crypto.randomUUID();
if (!process.env.JWT_SECRET && process.env.NODE_ENV !== "production") {
  console.warn("JWT_SECRET not set: using a random dev secret, tokens reset on restart");
}
const secret = () => {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be set in production");
  return devSecret;
};

router.get("/google", (_req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return res.status(503).json({ error: "GOOGLE_CLIENT_ID is not set in .env" });
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI || "http://localhost:5000/api/auth/google/callback",
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    prompt: "consent",
  });
  return res.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params.toString());
});

router.get("/google/callback", async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).json({ error: "Missing ?code from Google" });
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: process.env.GOOGLE_CLIENT_ID || "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
        redirect_uri: process.env.GOOGLE_REDIRECT_URI || "http://localhost:5000/api/auth/google/callback",
        grant_type: "authorization_code",
      }),
    });
    const tokens${ts ? ": any" : ""} = await tokenRes.json();
    if (!tokens.access_token) return res.status(502).json({ error: "Google token exchange failed", details: tokens });
    const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: "Bearer " + tokens.access_token },
    });
    const profile${ts ? ": any" : ""} = await profileRes.json();
    const user = { id: profile.sub, name: profile.name, email: profile.email, picture: profile.picture };
    const token = jwt.sign({ sub: user.id, email: user.email, name: user.name }, secret(), { expiresIn: "7d" });
    return res.json({ token, user });
  } catch (err${ts ? ": any" : ""}) {
    return res.status(502).json({ error: "OAuth callback failed", details: err.message });
  }
});

router.get("/me", (req, res) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    const payload${ts ? ": any" : ""} = jwt.verify(token, secret());
    return res.json({ user: { id: payload.sub, email: payload.email, name: payload.name } });
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
});

export default router;
`;
}

function sessionsCode(ext: string): string {
  const ts = ext === "ts";
  return `// Sessions & cookies auth module — generated by CitruSaaS.
// Session middleware is mounted in src/app; users are in memory in this starter.
import { Router } from "express";
${passwordHelpers()}
const router = Router();
const users = new Map${ts ? "<string, any>" : ""}();

function publicUser(user${ts ? ": any" : ""}) {
  return { id: user.id, name: user.name, email: user.email };
}

router.post("/register", (req${ts ? ": any" : ""}, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email and password are required" });
  }
  if (users.has(email)) return res.status(409).json({ error: "Email already registered" });
  const user = { id: crypto.randomUUID(), name, email, passwordHash: hashPassword(password) };
  users.set(email, user);
  req.session.userId = user.id;
  req.session.email = email;
  return res.status(201).json({ user: publicUser(user) });
});

router.post("/login", (req${ts ? ": any" : ""}, res) => {
  const { email, password } = req.body || {};
  const user = users.get(email);
  if (!user || !verifyPassword(password || "", user.passwordHash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  req.session.userId = user.id;
  req.session.email = email;
  return res.json({ user: publicUser(user) });
});

router.get("/me", (req${ts ? ": any" : ""}, res) => {
  const user = req.session?.email ? users.get(req.session.email) : null;
  if (!user) return res.status(401).json({ error: "Not signed in" });
  return res.json({ user: publicUser(user) });
});

router.post("/logout", (req${ts ? ": any" : ""}, res) => {
  req.session?.destroy(() => res.json({ ok: true }));
});

export default router;
`;
}

function mongoDbCode(ext: string): string {
  const ts = ext === "ts";
  return `// MongoDB connection — generated by CitruSaaS.
import mongoose from "mongoose";

let state = "disconnected";

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    state = "not-configured";
    console.warn("MONGODB_URI is not set — database routes will return 503");
    return;
  }
  try {
    state = "connecting";
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    state = "connected";
    console.log("MongoDB connected");
  } catch (err) {
    state = "error";
    console.error("MongoDB connection failed:", err.message);
  }
}

export function databaseStatus() {
  return { engine: "mongodb", state, readyState: mongoose.connection.readyState };
}

export const Item${ts ? ": any" : ""} =
  mongoose.models.Item ||
  mongoose.model(
    "Item",
    new mongoose.Schema(
      { name: { type: String, required: true }, note: String },
      { timestamps: true }
    )
  );
`;
}

function mongoItemsCode(_ext: string): string {
  return `// Example MongoDB CRUD — generated by CitruSaaS.
import { Router } from "express";
import mongoose from "mongoose";
import { Item } from "./database.js";

const router = Router();

router.use((_req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "MongoDB is not connected. Set MONGODB_URI in .env" });
  }
  return next();
});

router.get("/", async (_req, res) => {
  res.json({ items: await Item.find().sort({ createdAt: -1 }).lean() });
});

router.post("/", async (req, res) => {
  const { name, note } = req.body || {};
  if (!name) return res.status(400).json({ error: "name is required" });
  const item = await Item.create({ name, note });
  return res.status(201).json({ item });
});

router.delete("/:id", async (req, res) => {
  await Item.findByIdAndDelete(req.params.id);
  return res.json({ ok: true });
});

export default router;
`;
}

function postgresDbCode(_ext: string): string {
  return `// PostgreSQL connection — generated by CitruSaaS.
import pg from "pg";

const { Pool } = pg;

export const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : null;

let tableReady = false;

export async function ensureItemsTable() {
  if (!pool) throw new Error("DATABASE_URL is not set in .env");
  if (!tableReady) {
    await pool.query(
      "CREATE TABLE IF NOT EXISTS items (id SERIAL PRIMARY KEY, name TEXT NOT NULL, note TEXT, created_at TIMESTAMPTZ DEFAULT now())"
    );
    tableReady = true;
  }
  return pool;
}

export async function databaseStatus() {
  if (!pool) return { engine: "postgresql", state: "not-configured" };
  try {
    await pool.query("SELECT 1");
    return { engine: "postgresql", state: "connected" };
  } catch (err) {
    return { engine: "postgresql", state: "error", error: err.message };
  }
}
`;
}

function postgresItemsCode(_ext: string): string {
  return `// Example PostgreSQL CRUD — generated by CitruSaaS.
import { Router } from "express";
import { ensureItemsTable } from "./database.js";

const router = Router();

router.get("/", async (_req, res) => {
  try {
    const pool = await ensureItemsTable();
    const { rows } = await pool.query("SELECT * FROM items ORDER BY id DESC");
    return res.json({ items: rows });
  } catch (err) {
    return res.status(503).json({ error: err.message });
  }
});

router.post("/", async (req, res) => {
  const { name, note } = req.body || {};
  if (!name) return res.status(400).json({ error: "name is required" });
  try {
    const pool = await ensureItemsTable();
    const { rows } = await pool.query(
      "INSERT INTO items (name, note) VALUES ($1, $2) RETURNING *",
      [name, note || null]
    );
    return res.status(201).json({ item: rows[0] });
  } catch (err) {
    return res.status(503).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const pool = await ensureItemsTable();
    await pool.query("DELETE FROM items WHERE id = $1", [req.params.id]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(503).json({ error: err.message });
  }
});

export default router;
`;
}

function zodCode(ext: string): string {
  const ts = ext === "ts";
  return `// Zod validation module — generated by CitruSaaS.
import { Router } from "express";
import { z } from "zod";

/** Express middleware: validate req.body against a Zod schema. */
export function validate(schema${ts ? ": any" : ""}) {
  return (req${ts ? ": any" : ""}, res${ts ? ": any" : ""}, next${ts ? ": any" : ""}) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: "Validation failed",
        fields: result.error.issues.map((i${ts ? ": any" : ""}) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      });
    }
    req.body = result.data;
    return next();
  };
}

const echoSchema = z.object({
  name: z.string().min(1, "name is required"),
  age: z.number().int().min(0).max(150).optional(),
});

const router = Router();
router.post("/echo", validate(echoSchema), (req, res) => {
  res.json({ ok: true, received: req.body });
});

export default router;
`;
}

function websocketCode(ext: string): string {
  const ts = ext === "ts";
  return `// WebSocket module — generated by CitruSaaS.
import { WebSocketServer, WebSocket } from "ws";

export function attachWebSocket(server${ts ? ": any" : ""}) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (socket) => {
    socket.send(JSON.stringify({ type: "welcome", message: "Connected to CitruSaaS WebSocket" }));
    for (const client of wss.clients) {
      if (client !== socket && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type: "join", message: "A client joined" }));
      }
    }
    socket.on("message", (data) => {
      socket.send(JSON.stringify({ type: "echo", message: data.toString() }));
    });
  });

  return wss;
}
`;
}

function stripeCode(ext: string): string {
  const ts = ext === "ts";
  return `// Stripe payments module — generated by CitruSaaS.
import { Router } from "express";
import Stripe from "stripe";

const router = Router();

function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || key.includes("replace_me")) return null;
  return new Stripe(key);
}

router.post("/checkout-session", async (req, res) => {
  const stripe = stripeClient();
  if (!stripe) return res.status(503).json({ error: "STRIPE_SECRET_KEY is not set in .env" });
  const { amount, currency = "inr", name = "CitruSaaS purchase" } = req.body || {};
  if (!amount || Number(amount) <= 0) {
    return res.status(400).json({ error: "amount (in smallest currency unit, e.g. paise) is required" });
  }
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency,
            unit_amount: Number(amount),
            product_data: { name },
          },
        },
      ],
      success_url: (process.env.CLIENT_URL || "http://localhost:5173") + "/payment/success",
      cancel_url: (process.env.CLIENT_URL || "http://localhost:5173") + "/payment/cancelled",
    });
    return res.json({ url: session.url, id: session.id });
  } catch (err${ts ? ": any" : ""}) {
    return res.status(502).json({ error: err.message });
  }
});

/** Mounted with express.raw() before JSON parsing — see src/app. */
export async function stripeWebhook(req${ts ? ": any" : ""}, res${ts ? ": any" : ""}) {
  const stripe = stripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !webhookSecret || webhookSecret.includes("replace_me")) {
    return res.status(503).json({ error: "Stripe webhook is not configured" });
  }
  try {
    const event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      webhookSecret
    );
    console.log("Stripe webhook:", event.type);
    return res.json({ received: true });
  } catch (err${ts ? ": any" : ""}) {
    return res.status(400).json({ error: "Webhook signature verification failed: " + err.message });
  }
}

export default router;
`;
}
