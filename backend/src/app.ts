import express, {
  type Application,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import generateRoutes from "./routes/generator_route.js";
import fileRoutes from "./routes/fileRoutes.js";
import oauthRoutes from "./oauth.js";
import userRoutes from "./routes/userRoutes.js";
import projectRoutes from "./routes/projectRoutes.js";
import dodoRoutes from "./routes/dodoRoutes.js";
import runRoutes, { previewProxyHandler } from "./routes/runRoutes.js";
import envRoutes from "./routes/envRoutes.js";
import gitRoutes from "./routes/gitRoutes.js";
import deployRoutes, { appsProxyHandler } from "./routes/deployRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";

const app: Application = express();

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  process.env.FRONTEND_URL
].filter(Boolean) as string[];

// Only the frontend (FRONTEND_URL) and local dev origins may call the API
// from a browser. No wildcard origin, especially with credentials.
app.use(cors({
  origin: allowedOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
// Dodo webhook signature verification needs the exact raw body, so capture
// it before the JSON parser runs.
app.use("/api/dodo/webhook", express.raw({ type: "application/json" }));
// Preview proxy BEFORE the JSON parser: it streams the raw request body
// to the running app (token-authenticated; iframe cannot send JWT headers).
app.use("/preview", previewProxyHandler);
// Public deployed apps, before JSON parser so bodies stream through.
app.use("/apps", appsProxyHandler);
app.use(express.json());

app.get("/", (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
      <head><title>CitruSaaS</title></head>
      <body>
        <h1>CitruSaaS API</h1>
      </body>
    </html>
  `);
});

app.get("/health", (req: Request, res: Response) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api", generateRoutes);
app.use("/api", fileRoutes);
app.use("/api/users", userRoutes);
app.use("/api", projectRoutes);
app.use("/api", runRoutes);
app.use("/api", envRoutes);
app.use("/api", gitRoutes);
app.use("/api", deployRoutes);
app.use("/api", aiRoutes);
app.use("/api/dodo", dodoRoutes);
app.use("/auth", oauthRoutes);

app.use((req: Request, res: Response) => {
  res.status(404).json({ error: "Route not found" });
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

export default app;