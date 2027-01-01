import 'dotenv/config';
import { createServer } from "node:http";
import app from "./app.js";
import { attachWebSockets } from "./webSockets.js";
import { stopAllRuns } from "./services/runService.js";

const PORT = process.env.PORT || 5000;

// One HTTP server serves both the REST API and the terminal WebSocket
// (/ws/terminal), so no extra port is needed.
const server = createServer(app);
attachWebSockets(server);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => { stopAllRuns(); process.exit(0); });
}

server.listen(PORT, () => {
  console.log(`Server running on port: http://localhost:${PORT}`);
});
