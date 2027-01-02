import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import test from "node:test";
import { waitForPreview } from "../src/services/runService.js";
import { buildContainerArgs } from "../src/services/sandboxService.js";

test("Docker keeps its own executable path and receives project variables", () => {
  const args = buildContainerArgs({
    name: "test", workspaceDir: "/tmp/project", command: ["node", "index.js"],
    env: { PATH: "C:\\Windows", HOME: "C:\\Users", PORT: "4000" },
  });
  assert.equal(args.some(arg => arg.startsWith("PATH=")), false);
  assert.deepEqual(args.filter(arg => arg.startsWith("HOME=")), ["HOME=/tmp"]);
  assert.ok(args.includes("PORT=4000"));
});

test("preview waits past a TCP-only connection and accepts an HTTP 404", async t => {
  let attempts = 0;
  const server = createServer(socket => {
    socket.once("data", () => {
      if (++attempts === 1) socket.destroy();
      else socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const { port } = server.address();
  assert.equal(await waitForPreview(port, 5000, () => true), true);
  assert.equal(attempts, 2);
  assert.equal(await waitForPreview(port, 5000, () => false), false);
});
