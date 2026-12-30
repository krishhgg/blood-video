// Starts Chrome.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { launch } from "../lib/browser.mjs";
import { hashListProblems } from "../lib/files.mjs";
import { measure } from "../lib/measure.mjs";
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

test("a box with position: fixed stays with the element that holds it by a transform, and that is measured before its transform", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 200, height: 100 } });
    const held = (style) => `<div style="${style}; margin-left: 30px; width: 50px; height: 40px"><div style="position: fixed; left: 7px; top: 5px; width: 50%; height: 9px"></div></div>`;
    await page.setContent(`<!doctype html><body style="margin: 0"><div id="root">${held("transform: translate(3px, 4px) scale(2)")}${held("")}</div>`);
    const [, holder, inside, plain, free] = await page.evaluate(measure);
    assert.deepEqual([holder.box, inside.box], [{ x: 30, y: 0, width: 50, height: 40 }, { x: 37, y: 5, width: 25, height: 9 }]);
    // Without a transform it refers to the page.
    assert.deepEqual([plain.box, free.box], [{ x: 30, y: 40, width: 50, height: 40 }, { x: 7, y: 5, width: 100, height: 9 }]);
    // The page is left as it was.
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#root > div")].map((e) => e.style.transform)), ["translate(3px, 4px) scale(2)", ""]);
  } finally {
    await browser.close();
  }
});
