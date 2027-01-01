import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma.js";
import envRoutes from "../src/routes/envRoutes.js";
import { decryptEnvValue } from "../src/services/envService.js";

test("env batches validate before writing and commit together", async (t) => {
  const userId = randomUUID();
  process.env.jwt_secret = randomUUID();
  process.env.ENV_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  prisma.project.findUnique = async () => ({ id: "sample", userId });
  const writes = [];
  const batches = [];
  prisma.projectEnvVar.upsert = ({ create }) => {
    writes.push(create);
    return create;
  };
  prisma.$transaction = async (ops) => batches.push(ops);
  prisma.projectEnvVar.findMany = async () => writes;

  const app = express();
  app.use(express.json(), envRoutes);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = "http://127.0.0.1:" + server.address().port + "/projects/sample/env";
  const put = vars => fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + jwt.sign({ userId }, process.env.jwt_secret),
    },
    body: JSON.stringify({ vars }),
  });

  for (const invalid of [{ PORT: "4000" }, { B: "" }, { B: process.env.jwt_secret }]) {
    const response = await put({ A: "first", ...invalid });
    assert.equal(response.status, 400);
    assert.equal(writes.length, 0);
    assert.equal(batches.length, 0);
  }
  const response = await put({ A: "first", B: "second" });
  assert.equal(response.status, 200);
  assert.equal(writes.length, 2);
  assert.deepEqual(batches, [writes]);
  assert.deepEqual(writes.map(row => decryptEnvValue(row.encryptedValue)), ["first", "second"]);
});
