import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createServer } from "node:http";
import test from "node:test";
import jwt from "jsonwebtoken";
import { WebSocket } from "ws";
import { prisma } from "../src/config/prisma.js";
import { attachWebSockets } from "../src/webSockets.js";

test("leave during startup, reopen, and wait for close sync before reopening again", { timeout: 15000 }, async (t) => {
  const projectId = randomUUID();
  const userId = randomUUID();
  process.env.jwt_secret = randomUUID();
  process.env.ENABLE_TERMINAL = "true";
  const token = jwt.sign({ userId }, process.env.jwt_secret);
  const loading = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const syncing = Promise.withResolvers();
  const saved = Promise.withResolvers();
  const thirdLookup = Promise.withResolvers();
  let lookups = 0;
  let loads = 0;
  let syncs = 0;
  const done = Promise.withResolvers();
  prisma.project.findUnique = async () => {
    if (++lookups === 3) setImmediate(thirdLookup.resolve);
    return { id: projectId, userId };
  };
  prisma.file.findMany = async ({ where }) => {
    if (where.type) {
      if (++syncs === 1) {
        syncing.resolve();
        await saved.promise;
      } else done.resolve();
    } else if (++loads === 1) {
      loading.resolve();
      await resume.promise;
    }
    return [];
  };
  const server = createServer();
  attachWebSockets(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const sockets = new Set();
  t.after(async () => {
    resume.resolve();
    saved.resolve();
    for (const socket of sockets) socket.terminate();
    await new Promise(resolve => server.close(resolve));
    await rm(new URL("../workspaces/" + projectId, import.meta.url), { recursive: true, force: true, maxRetries: 5 });
  });
  const open = () => {
    const socket = new WebSocket("ws://127.0.0.1:" + port + "/ws/terminal");
    sockets.add(socket);
    socket.on("open", () => socket.send(JSON.stringify({ type: "auth", projectId, token })));
    return socket;
  };
  const ready = async (socket) => {
    const [data] = await once(socket, "message");
    const msg = JSON.parse(data.toString());
    assert.equal(msg.type, "ready", msg.message);
  };
  const first = open();
  await loading.promise;
  first.close();
  await once(first, "close");
  const second = open();
  const connected = ready(second);
  resume.resolve();
  await connected;
  second.close();
  await syncing.promise;
  const third = open();
  const reopened = ready(third);
  await thirdLookup.promise;
  assert.equal(loads, 2);
  saved.resolve();
  await reopened;
  third.close();
  await done.promise;
  assert.equal(loads, 3);
  assert.equal(syncs, 2);
});
