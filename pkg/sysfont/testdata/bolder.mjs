// Records when Chromium makes the letters of an installed font bolder: see "Bold letters" in ../README.md. The rule is checked at the end.
//
//   npm --prefix tools/reference ci
//   FONTCONFIG_FILE=... node pkg/sysfont/testdata/bolder.mjs
//
// The settings of fontconfig have to say `hintnone`, or the same file gives two pictures.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { decode } from "../../../tools/reference/lib/compare.mjs";

// fontconfig's names for weights, from its user manual, and those of CSS Fonts 4.
const CSS = { 0: 100, 40: 200, 50: 300, 80: 400, 100: 500, 180: 600, 200: 700, 205: 800, 210: 900 };
const ROW = 30, WIDE = 150, ROWS = 100;
const files = execFileSync("fc-list", ["-f", "%{file}\t%{postscriptname}\t%{weight}\t%{slant}\t%{family[0]}\t%{color}\n"], { encoding: "utf8" })
  .split("\n").filter(Boolean).sort().map((line) => line.split("\t"))
  .map(([file, name, weight, slant, family, color]) => ({ file, name, weight: CSS[weight], slanted: +slant > 0, family, coloured: color === "True" }))
  .filter((f) => f.weight !== undefined && !f.coloured);
const rows = [];
for (const family of new Set(files.map((f) => f.family))) for (const style of ["normal", "italic"]) {
  for (const weight of [400, 500, 550, 599, 600, 650, 700, 750, 800, 828, 850, 900, 901, 925, 950, 1000]) rows.push({ family, style, weight });
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 700, height: 600 }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><html lang="en"><style>body{margin:0;background:#fff}canvas,p{position:absolute}p{margin:0;font-size:20px;line-height:28px;height:28px;width:${WIDE}px;overflow:hidden}</style><body></body></html>`);
// Each file as a web font for all weights and both styles, so that Chromium never changes it.
for (const [i, f] of files.entries()) {
  await page.evaluate(async ([i, data]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    for (const style of ["normal", "italic"]) document.fonts.add(await new FontFace(`file${i}`, bytes, { style, weight: "1 1000" }).load());
  }, [i, readFileSync(f.file, "base64")]);
}
const put = (column, families) => page.evaluate(([rows, column, families, ROW, WIDE]) => rows.forEach((r, i) => {
  const place = { left: `${5 + column * 160}px`, top: `${i * ROW}px` };
  const p = document.createElement("p");
  p.textContent = "Hamburg";
  Object.assign(p.style, place, { fontFamily: families[i], fontStyle: r.style, fontWeight: r.weight });
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDE, height: 28 });
  Object.assign(canvas.style, place, { left: `${5 + (column + 2) * 160}px` });
  const context = canvas.getContext("2d");
  context.font = `${r.style} ${r.weight} 20px ${families[i]}`;
  context.fillText("Hamburg", 0, 20);
  document.body.append(p, canvas);
}), [rows, column, families, ROW, WIDE]);
await put(0, rows.map((r) => `"${r.family}"`));

const session = await page.context().newCDPSession(page);
await session.send("DOM.enable");
await session.send("CSS.enable");
const { root } = await session.send("DOM.getDocument");
const { nodeIds } = await session.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "p" });
for (const [i, r] of rows.entries()) {
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId: nodeIds[i] });
  r.file = files.findIndex((f) => fonts.length === 1 && f.name === fonts[0].postScriptName);
}
await put(1, rows.map((r) => `file${r.file}`));

let right = 0, bolder = 0;
for (let from = 0; from < rows.length; from += ROWS) {
  const part = rows.slice(from, from + ROWS);
  const { data, width } = decode(await page.screenshot({ fullPage: true, clip: { x: 0, y: from * ROW, width: 700, height: part.length * ROW } }));
  for (const [k, r] of part.entries()) {
    const cell = (column) => Buffer.concat(Array.from({ length: 28 }, (_, y) => data.subarray(((k * ROW + y) * width + 5 + column * 160) * 4, ((k * ROW + y) * width + 5 + column * 160 + WIDE) * 4)));
    const file = files[r.file], isPlain = cell(0).equals(cell(1)), isPlainOnCanvas = cell(2).equals(cell(3));
    // A slanted text without a slanted file is slanted by Chromium.
    const isBolder = file !== undefined && r.weight - file.weight > 200, expected = !isBolder && !(r.style === "italic" && !file?.slanted);
    if (file !== undefined && isPlain === expected && isPlainOnCanvas === expected) right++;
    else console.log("not by the rule:", JSON.stringify({ ...r, file: file?.name, isPlain, isPlainOnCanvas }));
    if (isBolder) bolder++;
  }
}
console.log(`${right} of ${rows.length} by the rule, ${bolder} of them bolder, ${files.length} files`);
await browser.close();
