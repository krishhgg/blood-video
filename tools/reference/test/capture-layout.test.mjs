// Starts Chrome.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { hashListProblems } from "../lib/files.mjs";
import { temporaryFolder } from "./folder.mjs";

test("of two captures into one empty folder one works and the other stops", async (t) => {
  const dir = temporaryFolder(t);
  const capture = () => new Promise((done) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, "../capture-layout.mjs"), "--only", "fractions", "--out", dir], { stdio: ["ignore", "ignore", "pipe"] });
    let problem = "";
    child.stderr.on("data", (bytes) => (problem += bytes));
    child.on("close", (status) => done({ status, problem }));
  });
  const results = await Promise.all([capture(), capture()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [0, 1], results.map((r) => r.problem).join());
  assert.match(results.find((r) => r.status === 1).problem, /another script is using it/);
  assert.deepEqual(readdirSync(dir).sort(), ["SHA256SUMS", "environment.json", "fractions.json", "fractions.png"]);
  assert.deepEqual(hashListProblems(dir), []);
});
