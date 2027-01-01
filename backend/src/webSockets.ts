import type { Server } from "node:http";
import { handlePreviewUpgrade } from "./routes/runRoutes.js";
import { createTerminalServer } from "./services/terminalService.js";

export function attachWebSockets(server: Server) {
  const terminal = createTerminalServer();
  server.on("upgrade", (req, socket, head) => {
    if (terminal && req.url?.split("?")[0] === "/ws/terminal") {
      terminal.handleUpgrade(req, socket, head, (ws) => {
        terminal.emit("connection", ws, req);
      });
    } else if (!handlePreviewUpgrade(req, socket, head)) {
      socket.destroy();
    }
  });
  server.once("close", () => terminal?.close());
}
