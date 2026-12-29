// Records how Chromium draws rounded borders.
//
//   node pkg/draw/testdata/capture_rings.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes rings.png, with
// one box in each cell of 128 px, and rings.tsv: x, y, width and height, the widths of the border
// from the top clockwise, the radius, the opacity of the border, the matrix, and the opacity of the
// background.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const [CELL, COLUMNS] = [128, 8];

const upright = [1, 0, 0, 1];
const turned = [Math.cos(0.2), Math.sin(0.2), -Math.sin(0.2), Math.cos(0.2)].map(Math.fround);
const all = (w) => [w, w, w, w];
const cases = [
  ...[1, 2, 3, 6].flatMap((w) => [4, 8, 12, 16, 24, 40].map((r) => [all(w), r, 1, upright, 0])),
  // The same with a background, which Chromium leaves out below an opaque border.
  ...[1, 2, 6].flatMap((w) => [8, 12, 24].map((r) => [all(w), r, 1, upright, 1])),
  ...[1, 2, 6].flatMap((w) => [12, 24].map((r) => [all(w), r, 1, upright, 0.5])),
  ...[1, 6].flatMap((w) => [12, 24].map((r) => [all(w), r, 0.5, upright, 1])),
  [[1, 2, 3, 4], 16, 1, upright, 1], [[0, 6, 6, 6], 24, 1, upright, 1],
  // Sides of different widths, or without a border.
  [[1, 2, 3, 4], 16, 1, upright, 0], [[0, 6, 6, 6], 24, 1, upright, 0], [[2, 0, 0, 0], 12, 1, upright, 0], [[8, 2, 8, 2], 30, 0.5, upright, 0],
  // As thick as the radius, and more.
  [all(12), 12, 1, upright, 0], [all(20), 12, 1, upright, 0],
  ...[1, 4].flatMap((w) => [0, 1, 0.5].map((back) => [all(w), 16, 1, turned, back])),
  [all(4), 16, 0.5, turned, 1],
];

const lines = [];
let html = `<style>body{margin:0;background:#0b1f24}div{position:absolute;box-sizing:border-box;border:0 solid}</style>`;
cases.forEach(([widths, r, alpha, m, back], i) => {
  const [x, y, w, h] = [(i % COLUMNS) * CELL + 18, Math.floor(i / COLUMNS) * CELL + 20, 90, 86];
  html += `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-width:${widths.map((v) => `${v}px`).join(" ")};border-radius:${r}px;border-color:rgba(244,234,216,${alpha});background:rgba(192,86,106,${back});transform:matrix(${m},0,0)"></div>`;
  lines.push([[x, y, w, h].join(" "), widths.join(" "), r, alpha, m.join(" "), back].join("\t"));
});
const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: CELL * COLUMNS, height: CELL * Math.ceil(cases.length / COLUMNS) }, deviceScaleFactor: 1 });
await page.setContent(html);
writeFileSync("pkg/draw/testdata/rings.png", await page.screenshot({ animations: "disabled" }));
writeFileSync("pkg/draw/testdata/rings.tsv", `${lines.join("\n")}\n`);
await browser.close();
