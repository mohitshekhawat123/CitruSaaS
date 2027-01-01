import 'dotenv/config';
import { createServer } from "node:http";
import app from "./app.js";
import { attachTerminalServer } from "./services/terminalService.js";
import { handlePreviewUpgrade } from "./routes/runRoutes.js";
import { stopAllRuns } from "./services/runService.js";

const PORT = process.env.PORT || 5000;

// One HTTP server serves both the REST API and the terminal WebSocket
// (/ws/terminal), so no extra port is needed.
const server = createServer(app);
const terminalWss = attachTerminalServer(server);
server.on("upgrade", (req, socket, head) => {
  const pathname = (req.url || "").split("?")[0];
  if (pathname === "/ws/terminal" && terminalWss) {
    terminalWss.handleUpgrade(req, socket, head, (ws) => {
      terminalWss.emit("connection", ws, req);
    });
  } else if (req.url?.startsWith("/preview/")) {
    handlePreviewUpgrade(req, socket, head);
  } else {
    socket.destroy();
  }
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => { stopAllRuns(); process.exit(0); });
}

server.listen(PORT, () => {
  console.log(`Server running on port: http://localhost:${PORT}`);
});
