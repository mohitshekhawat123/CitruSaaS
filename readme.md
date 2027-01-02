# CitruSaaS

Welcome to **CitruSaaS**, a dynamic web application designed to help developers create, manage, and explore project workspaces effortlessly. CitruSaaS provides a user-friendly interface to manage multiple software projects, execute code, navigate through a built-in file explorer, and quickly inject full-featured modules (like JWT authentication) straight into your source code.

## 🚀 Features

- **Project Management**: Create, load, edit, and delete projects seamlessly. Projects are persisted in an online database, allowing you to access them anytime.
- **Dynamic File Explorer**: Navigate your project's directory structure intuitively. Create and manage files and folders with ease.
- **Code Editor Integration**: Write and manage your code directly in the browser.
- **Module Generator**: Instantly add boilerplate frameworks and modules (like JWT authentication) into your standard `src` directory to kickstart your development.
- **Automated Templates**: Ensure templates are cleanly copied with their respective names and complete code blocks.
- **Database Persistence**: Your project state, files, and folders are safely stored and synced with a PostgreSQL-backed database.

## 🛠️ Tech Stack

### Frontend
- **React 19** with **Vite** for lightning-fast module replacement and building.
- **TypeScript** for robust typing.
- **TailwindCSS** + **Shadcn UI** for beautiful, responsive, and dynamic user interfaces.
- **Axios** for API requests.

### Backend
- **Node.js** with **Express** as the primary web framework.
- **TypeScript** + **tsx** for modern backend execution.
- **Prisma ORM** for elegant database interactions.
- **PostgreSQL** database (integrated with **Supabase**).
- **Zod** for schema validation.
- **Bcrypt** and **JsonWebToken** for security and authentication.
- **Archiver** and **fs-extra** for robust file and compression handling.

## 📦 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- A running instance of PostgreSQL (or a Supabase project)

### Installation

1. **Clone the repository** (if applicable):
   ```bash
   git clone https://github.com/mohitshekhawat123/CitruSaaS.git
   cd CitruSaaS
   ```

2. **Install Backend Dependencies**:
   ```bash
   cd backend
   npm install
   ```

3. **Install Frontend Dependencies**:
   ```bash
   cd ../frontend
   npm install
   ```

4. **Environment Variables**:
   Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`, then fill in your own values (database, Supabase, JWT secret, GitHub OAuth and Dodo Payments keys). Never commit the real `.env` files.

5. **Run Database Migrations**:
   ```bash
   cd backend
   npx prisma migrate dev
   ```

### Running the Application Local Delivery

1. **Start the Backend**:
   ```bash
   cd backend
   npm run dev
   ```

2. **Start the Frontend**:
   ```bash
   cd frontend
   npm run dev
   ```

3. Navigate to `http://localhost:5173` in your browser.

## 🖥️ Integrated Terminal

The IDE has a built-in terminal (the **Terminal** tab in the top bar). It opens a real shell (PowerShell on Windows, your `$SHELL`/bash elsewhere) in a workspace folder materialized from the project's files, streamed over a WebSocket at `/ws/terminal` on the same port as the API.

How it behaves:

- Project files are written to `backend/workspaces/<projectId>/` when the terminal opens. Changed and new text files sync back to the database when the terminal closes (files over 256 KB, binary files, `node_modules/` and `.git/` are skipped; deletions in the terminal are **not** synced — delete files from the file explorer).
- You must be logged in, and the terminal only opens for projects you own.
- Backend secrets (`DATABASE_URL`, `SUPABASE_SECRET_KEY`, `jwt_secret`, `CLIENT_SECRET`, `GEMINI_API_KEY`, …) are **not** passed to the shell environment.
- Sessions are limited (max 3 per user, 1 per project), time out after 15 minutes idle, and are killed on disconnect.

Enabling/disabling (`backend/.env`):

- Local development: enabled by default, nothing to configure.
- `ENABLE_TERMINAL=false` always disables it.
- In production (`NODE_ENV=production`) it is disabled unless you explicitly set `ENABLE_TERMINAL=true`.

> ⚠️ **Security:** the terminal is a real shell on the host machine. It is intended for local development. Do **not** enable it on a public deployment until each session runs inside a sandbox (for example a Docker container per session with CPU/memory/time limits and no access to host files or secrets).

## ▶️ Run + Preview

Press **Run** in the IDE top bar and CitruSaaS installs your project's dependencies, starts it, and loads it in the Preview panel — no manual terminal commands needed. Install/start logs stream into the **Output** tab; **Stop** kills the process.

How it behaves:

- Project files are materialized to `backend/run-workspaces/<projectId>/` (separate from the terminal workspace). `npm install` uses a shared cache (`backend/.npm-cache/`) and is skipped when `package.json` is unchanged. `node_modules` is never synced back to the database or included in the ZIP download.
- The `dev` script runs if present, otherwise `start`. The app must listen on `process.env.PORT` (generated stack projects already do). One running process per project, max 2 per user, auto-stopped after 30 minutes idle.
- The preview is served through a proxy at `/preview/<projectId>/` on the API port, protected by a short-lived per-run token issued only to the project owner (kept in an HttpOnly cookie after first load). WebSocket apps are proxied too.
- The app receives an allowlisted environment plus `PORT`, your project's own `.env` file values, and your **Env Manager** values. Backend secret names (`DATABASE_URL`, `jwt_secret`, `SUPABASE_*`, `DODO_*`, `CLIENT_SECRET`, `GEMINI_API_KEY`, …) are stripped from the project `.env` *file* so CitruSaaS credentials can never leak into user code — set your app's own `DATABASE_URL`/`MONGODB_URI`/API keys in the Env Manager instead (see below).
- You must be logged in, and you can only run/stop/preview projects you own.

Enabling/disabling (`backend/.env`): same rule as the terminal — enabled by default in local development, `ENABLE_RUN=false` always disables it, and in production it stays off unless `ENABLE_RUN=true`.

> ⚠️ **Security:** Run executes project code on the host machine. It is intended for local development. Do **not** enable it on a public deployment until each project runs inside a sandbox (for example a Docker container per project with CPU/memory/time limits).

## 🔐 Env Manager

The **Env** panel in the IDE (key icon) stores per-project environment variables — your generated app's own `DATABASE_URL`, `MONGODB_URI`, Stripe/Razorpay keys and so on. The panel lists the variables your stack needs and which are still missing; pressing Run with missing required variables warns you first (you can still run).

How it behaves:

- Values are **AES-256-GCM encrypted at rest** in the `project_env_vars` table. Set `ENV_ENCRYPTION_KEY` in `backend/.env` (generate with `openssl rand -hex 32`); it is required in production, and in development a dev-only fallback key is used with a warning. Losing or changing the key makes stored values unreadable.
- After saving, a value is **never returned to the browser** — the API only shows the key name and a masked preview (last 4 characters). To change a value, type a new one.
- Values are injected **only into the Run child process**. They are not injected into the terminal shell, never written into project files, and never included in the ZIP download.
- A value that exactly matches one of CitruSaaS's own backend secrets is refused, and CitruSaaS-reserved names (`SUPABASE_*`, `DODO_*`, `jwt_secret`, …) cannot be set per-project.
- One-time setup: run `backend/supabase/migrations/20270101180000_project_env_vars.sql` in the Supabase SQL Editor, then set `ENV_ENCRYPTION_KEY` in `backend/.env`.

## 🧩 Stack extras

On top of language (JavaScript/TypeScript), one auth method and one database, projects can add any of these extras — each generates linked files, dependencies, env vars and routes: Zod validation, WebSocket, Stripe, **Redis cache** (`/api/cache`), **Razorpay** (orders/verify/webhook), **Resend email** (`/api/email/send`), **Cloudinary uploads** (`/api/upload`), **Swagger/OpenAPI docs** (`/api/docs`) and **Docker** (`Dockerfile` + `docker-compose.yml`). Modules that need credentials return a clear 503 until their env vars are set in the Env Manager.

## 🌿 Git integration

The **Source Control** panel in the IDE (branch icon) connects a project to a GitHub repository: changed files, commit, push, pull, branch create/switch and recent commits, without leaving the editor. You can connect an existing repository or create a new one on GitHub from the panel.

How it behaves:

- Connect with a **GitHub Personal Access Token** (GitHub → Settings → Developer settings → Personal access tokens). A fine-grained token needs **Contents: read & write** on the repository, plus **Administration: read & write** if you want CitruSaaS to create the repository for you. The token is **AES-256-GCM encrypted at rest** (same `ENV_ENCRYPTION_KEY` as the Env Manager), shown only masked, and never logged or embedded in the remote URL.
- **DB files are the source of truth**: status/commit write the editor files into `backend/git-workspaces/<projectId>/` first; pull/branch-switch sync the result back into the editor. `.env` files and `node_modules` are never committed (`.gitignore` is enforced), so Env Manager values cannot leak into Git.
- **Pull is fast-forward only** — if your branch and GitHub have diverged you get a clear error instead of conflict markers. Push is likewise rejected with a "pull first" message when the remote is ahead.
- Connecting an empty project to a non-empty repository imports its files; otherwise your editor files win and show up as changes.
- Requires the `git` CLI on the backend host. One-time setup: run `backend/supabase/migrations/20270101230000_project_git_connections.sql` in the Supabase SQL Editor.

## 🤝 Contributing

Contributions are welcome! Please read our [Code of Conduct](./code_of_conduct.md) first, and refer to our [Security Policy](./security.md) if you are reporting vulnerabilities.

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](./LICENSE) file for details.

## Docker Sandbox + Deploy

Set `DOCKER_SANDBOX=true` (Docker must be installed on the backend host)
to run project code inside locked-down containers instead of on the host:
non-root `node` user, read-only root filesystem with a `/tmp` tmpfs, only
the project workspace mounted writable, CPU/memory/pids limits
(`SANDBOX_CPUS`, `SANDBOX_MEMORY`, `SANDBOX_PIDS`), all capabilities
dropped, no backend environment, and the app port published on
`127.0.0.1` only so the preview/deploy proxies stay the only way in.

- **Run + Terminal** use the sandbox when it is on. Network defaults to
  `bridge` (apps usually need their database/APIs); set
  `SANDBOX_NETWORK=none` or `TERMINAL_NETWORK=none` to cut egress.
- **Production rule:** `ENABLE_RUN=true` / `ENABLE_TERMINAL=true` only
  take effect in production when `DOCKER_SANDBOX=true`, and if Docker is
  then unavailable execution fails instead of falling back to the host.
  In development a missing Docker falls back to host execution with a
  clear warning in the logs.
- **Deploy** (IDE Deploy panel) builds the project's `Dockerfile` (or a
  synthesized `node:20-alpine` one), runs it with the same limits and
  Env Manager values injected, and serves it publicly at
  `/apps/<slug>/` — unauthenticated by design, like any deployed site;
  management stays JWT + ownership only. Deployments use
  `restart: unless-stopped` and are reconciled by container label on
  backend boot. Run the
  `backend/supabase/migrations/20270102000000_project_deployments.sql`
  migration once in the Supabase SQL Editor.

Honest limit: a container is isolation, not a perfect sandbox. Kernel
escapes exist and env values passed to a container are visible via
`docker inspect` to anyone with daemon access. Public multi-tenant
hosting still needs host hardening, egress controls, and ideally a
microVM/gVisor-class runtime.

## ✨ AI panel (Citru AI)

The IDE's AI tab is a Gemini-backed coding assistant: explain the current
file, fix an error, or generate code, with streaming replies. Code blocks
have **Copy** and **Apply to file** (explicit click + confirm; replaces
the current file through the normal save path).

- Set `GEMINI_API_KEY` in `backend/.env` (key from
  https://aistudio.google.com/apikey). `GEMINI_MODEL` is optional and
  defaults to `gemini-2.5-flash`. Without a key the panel shows a setup
  note and the API returns a clear 503.
- The key stays on the backend and is sent to Google in a header; it
  never reaches the browser.
- Context is built server-side: project file tree, the current file
  (toggleable in the panel), the editor selection, and the last run
  error for "Fix the error". `.env*` files and Env Manager values are
  never included. Requests are rate-limited per user
  (`AI_RATE_LIMIT_PER_MIN`, default 20).
- AI suggestions can be wrong — review code before applying it.
