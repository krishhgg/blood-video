import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hashList, listFiles, save } from "../lib/files.mjs";
import { tree, watchMemory } from "../lib/processes.mjs";
import { choose, summarise } from "../lib/statistics.mjs";
import { hashDifferences } from "../lib/verify.mjs";

test("summarise gives the median, range and sample deviation", () => {
  assert.deepEqual(summarise([4, 1, 3, 2]), { runs: 4, median: 2.5, min: 1, max: 4, mean: 2.5, deviation: Math.sqrt(5 / 3) });
  assert.equal(summarise([7]).deviation, null);
  assert.throws(() => summarise([]));
});

test("choose takes the lowest median and names overlapping rows", () => {
  const row = (concurrency, ...values) => ({ concurrency, totalMs: summarise(values) });
  assert.deepEqual(choose([row(1, 10, 11, 12), row(2, 5, 6, 7), row(4, 6.5, 8, 9)]), { concurrency: 2, tiedWith: [4] });
  assert.deepEqual(choose([row(1, 10, 11), row(2, 5, 6)]), { concurrency: 2, tiedWith: [] });
});

test("tree finds descendants only, at any depth and in any order", () => {
  const all = [[5, 4], [4, 2], [2, 1], [3, 1], [9, 8]].map(([pid, parent]) => ({ pid, parent }));
  assert.deepEqual(tree(2, all).map((p) => p.pid), [2, 4, 5]);
});

test("watchMemory counts memory held by a grandchild", async () => {
  // The grandchild fills 200 MB. The child between them only starts it.
  const hold = "const b = Buffer.alloc(2e8, 1); console.log('ready'); setInterval(() => b[0], 1e3)";
  const start = `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(hold)}], { stdio: ['ignore', 'inherit', 'inherit'] }); process.on('SIGTERM', () => { c.kill(); process.exit() })`;
  const child = spawn(process.execPath, ["-e", start], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    await new Promise((done) => child.stdout.once("data", done));
    const peak = watchMemory(child.pid)();
    assert.ok(peak.rss > 2e8 && peak.rss < 6e8, `${peak.rss}`);
    assert.equal(peak.processes, 2);
    if (process.platform === "linux") {
      assert.ok(peak.pss > 2e8 && peak.pss <= peak.rss, `${peak.pss}`);
      assert.equal(peak.pssUnreadable, 0);
    }
  } finally {
    child.kill();
  }
});

test("hashDifferences ignores the environment and reports everything else", () => {
  const folder = (files) => {
    const dir = mkdtempSync(join(tmpdir(), "hashes-"));
    for (const [name, text] of Object.entries(files)) save(join(dir, name), text);
    save(join(dir, "SHA256SUMS"), hashList(dir, listFiles(dir)));
    return dir;
  };
  const left = folder({ "environment.json": "a", "frames/1": "1", "frames/2": "2", "values/a": "1" });
  const right = folder({ "environment.json": "b", "frames/1": "1", "frames/2": "x", "values/b": "1" });
  assert.deepEqual(hashDifferences(left, left), []);
  assert.deepEqual(hashDifferences(left, right), ["frames/2: different hash", "values/a: not in the references", "values/b: missing from this run"]);
  assert.deepEqual(hashDifferences(left, right, (f) => f.startsWith("frames/")), ["frames/2: different hash"]);
  assert.throws(() => hashDifferences(left, right, () => false), /No files/);
});
