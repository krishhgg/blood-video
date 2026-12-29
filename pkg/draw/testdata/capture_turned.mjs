// Records how Chromium draws single glyphs under a transform.
//
//   node pkg/draw/testdata/capture_turned.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes turned.png, with
// one glyph in each cell of 256 px, and turned.tsv: the character, the font size, the matrix, and the
// place of the glyph's origin on the picture. Each cell is one of Chromium's tiles.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const [CELL, COLUMNS] = [256, 6];
// The baseline of Poppins below the top of its line, at any size of a multiple of 20 px.
const baseline = (size) => size * 1.1;

const turned = (degrees) => {
  const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  return [c, s, -s, c];
};
// Two places for each transform, so that a wrong step of the position shows at one of them.
const places = [[0.4, 0.4], [0.7, 0.8]];
const transforms = [
  ...[6, 45, 90, 180, 270].map(turned),
  [-1, 0, 0, 1], [1, 0, 0, -1], [2, 0, 0, 1], [1, 0, 0, 2], [1, 0, 0.3, 1], [1, 0.3, 0, 1],
  // Just level, and just not.
  [1, 0.00048, 0, 1], [1, 0.0005, 0, 1], [0.00048, 1, -1, 0], [0.0005, 1, -1, 0],
];
const cases = [
  ...transforms.flatMap((m) => places.map(([x, y]) => ["R", 40, m, x, y])),
  // One em of just below and just above 256 px, first along the text and then across it.
  ...[250, 262].flatMap((em) => [turned(10), turned(45), [1, 0, 0.5, 0.3], [0.3, 0.5, 0, 1]].map((m) => {
    const scale = em / 40 / Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]));
    return ["r", 40, m.map((v) => v * scale), 0.4, 0.4];
  })),
  // Upright bars keep their height. Others do not.
  ...[turned(0), turned(6), turned(90), turned(180), [1, 0, 0, -1], [2, 0, 0, 1], [1, 0, 0.3, 1], [1, 0.3, 0, 1]].map((m) => ["-", 40, m, 0.4, 0.4]),
];

const font = readFileSync("fixtures/fonts/poppins/Poppins-Regular.ttf").toString("base64");
const lines = [];
let html = `<style>@font-face{font-family:P;src:url(data:font/ttf;base64,${font})}
body{margin:0;background:#0b1f24;color:#f4ead8}div{position:absolute;white-space:pre;transform-origin:0 0}</style>`;
cases.forEach(([char, size, m, fx, fy], i) => {
  const [x, y] = [(i % COLUMNS) * CELL + 100 + fx, Math.floor(i / COLUMNS) * CELL + (char === "r" ? 190 : 120) + fy];
  const [a, b, c, d] = m.map(Math.fround);
  html += `<div style="font:${size}px/${size * 1.5}px P;left:0;top:0;transform:matrix(${[a, b, c, d, x - c * baseline(size), y - d * baseline(size)]})">${char}</div>`;
  lines.push([char, size, [a, b, c, d].join(" "), x, y].join("\t"));
});
const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: CELL * COLUMNS, height: CELL * Math.ceil(cases.length / COLUMNS) }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
writeFileSync("pkg/draw/testdata/turned.png", await page.screenshot({ animations: "disabled" }));
writeFileSync("pkg/draw/testdata/turned.tsv", `${lines.join("\n")}\n`);
await browser.close();
