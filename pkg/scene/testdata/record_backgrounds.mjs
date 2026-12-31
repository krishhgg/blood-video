// Records how Chromium draws a picture as a background with `background-size: cover`.
// Run it from the root of the repository, after `npm --prefix tools/reference ci`:
//   node pkg/scene/testdata/record_backgrounds.mjs FOLDER SEED PAGES [EXTRA] [tints]
// EXTRA pages have pictures whose part in the box ends close to whole pixels of the picture, on both sides of 1/64 px.
// With `tints` half of the boxes with a colour behind the picture have a clear or a partly transparent one.
// It writes the pages, their screenshots and the pictures. The pictures are made here.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(pathToFileURL(`${process.cwd()}/tools/reference/package.json`));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const [folder, seed, count, extra = 0, tints] = process.argv.slice(2);
const out = `${process.cwd()}/${folder}`;
mkdirSync(out, { recursive: true });
let state = Number(seed);
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(random() * list.length)];
const int = (a, b) => a + Math.floor(random() * (b - a + 1));

// Two ramps with squares and thin lines in them. `glass.png` is translucent.
const PICTURES = { wide: [320, 200], tall: [150, 260], small: [48, 30], odd: [161, 119], glass: [160, 120] };
for (const [name, [width, height]] of Object.entries(PICTURES)) {
  const p = new PNG({ width, height });
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const line = x % 23 === 0 || y % 17 === 0;
      p.data.set([line ? 250 : (x * 255) / width, line ? 240 : (y * 255) / height, ((x >> 3) ^ (y >> 3)) & 1 ? 220 : 40, name === "glass" ? 60 + ((x + 2 * y) % 190) : 255], (y * width + x) * 4);
    }
  writeFileSync(`${out}/${name}.png`, PNG.sync.write(p, name === "glass" ? {} : { colorType: 2 }));
}

const KINDS = ["square", "padding", "border", "round", "roundborder", "colour", "colourround", "place", "norepeat", "between", "inside", "scaled"];
const PLACES = ["left top", "right bottom", "30% 80%", "0 25%", "100% 0", "73% 11%"];
const FRACTIONS = [0.2, 0.25, 0.4, 0.5, 0.7, 0.9];
const cell = (first, column, row) => {
  const kind = tints && first === "colour" && random() < 0.5 ? "colourtint" : first;
  const between = kind === "between" || (kind === "scaled" && random() < 0.5);
  const scale = kind === "scaled" ? pick([0.4, 0.75, 0.9, 1.1, 1.25, 1.5]) : 1;
  const [w, h] = [Math.floor(int(50, 200) / Math.max(1, scale)), Math.floor(int(40, 140) / Math.max(1, scale))];
  const [x, y] = [240 * column + 20, 180 * row + 20].map((v) => v + (between ? pick(FRACTIONS) : 0));
  const border = kind.endsWith("border") ? int(1, 9) : 0;
  const radius = kind.startsWith("round") || kind.endsWith("round") || kind === "inside" ? pick([6, 14, 20]) : 0;
  const place = kind === "place" || kind === "scaled" ? pick(PLACES) : "center";
  const colour = kind.startsWith("colour") ? `${pick(kind === "colourtint" ? ["rgb(194 16 79 / 0.5)", "rgb(11 122 75 / 0.2)", "transparent"] : ["#c2104f", "#0b7a4b", "#ffffff"])} ` : "";
  const picture = kind.startsWith("colour") && random() < 0.6 ? "glass" : pick(Object.keys(PICTURES));
  const style = [
    `width: ${w}px; height: ${h}px; box-sizing: border-box`,
    kind === "padding" ? `padding: ${int(1, 12)}px ${int(1, 15)}px` : "",
    border ? `border: ${border}px solid #123456` : "",
    radius && kind !== "inside" ? `border-radius: ${radius}px` : "",
    `background: ${colour}url(${picture}.png) ${place} / cover${kind === "norepeat" ? " no-repeat" : ""}`,
  ].filter(Boolean);
  const at = `position: absolute; left: ${x}px; top: ${y}px`;
  const html =
    kind === "inside"
      ? `<div style="${at}; width: ${w}px; height: ${h}px; border-radius: ${radius}px; overflow: hidden; background-color: #c2104f"><div style="${style.join("; ")}"></div></div>`
      : `<div style="${at}; ${style.join("; ")}${scale !== 1 ? `; transform-origin: 0 0; transform: scale(${scale})` : ""}"></div>`;
  // The numbers of the layout, from which background_tests.blood works out where each row and column of the picture comes from.
  const share = { center: [50, 50], "left top": [0, 0], "right bottom": [100, 100] }[place] ?? place.split(" ").map((v) => Number.parseFloat(v));
  const alone = kind === "round" ? 1 : 0;
  const layout = [x, y, w, h, border, ...PICTURES[picture], ...share, scale, alone];
  return { kind, html, box: [Math.round(x), Math.round(y), Math.ceil(w * scale), Math.ceil(h * scale)], radius, layout };
};
/** How far the four edges of what a box shows are from whole pixels of the picture, smallest first. */
const distances = (w, h, [pw, ph], [sx, sy]) => {
  const cut = (v) => Math.trunc(v * 64) / 64;
  const wide = cut((h * pw) / ph);
  const [tw, th] = wide >= w ? [wide, h] : [w, cut((w * ph) / pw)];
  const [left, top] = [cut(((w - tw) * sx) / 100), cut(((h - th) * sy) / 100)];
  const edges = [(-left * pw) / tw, (-top * ph) / th, ((w - left) * pw) / tw, ((h - top) * ph) / th];
  return edges.map((v) => Math.abs(v - Math.round(v))).sort((a, b) => a - b);
};
/** All four edges within 1/64 px, all four within 1/32 px but not 1/64, and only one of them farther away than 1/64 px. */
const EXTRAS = {
  near: (d) => d[3] <= 1 / 64 && d[3] >= 1 / 256,
  past: (d) => d[3] > 1 / 64 && d[3] <= 1 / 32,
  one: (d) => d[2] <= 1 / 64 && d[3] > 1 / 32 && d[3] <= 1 / 4,
};
const extraCell = (kind, column, row) => {
  for (;;) {
    const [picture, w, h] = [pick(Object.keys(PICTURES)), int(50, 200), int(40, 140)];
    const share = [int(0, 1000) / 10, int(0, 1000) / 10];
    if (!EXTRAS[kind](distances(w, h, PICTURES[picture], share))) continue;
    const [x, y] = [240 * column + 20, 180 * row + 20];
    const html = `<div style="position: absolute; left: ${x}px; top: ${y}px; width: ${w}px; height: ${h}px; background: url(${picture}.png) ${share[0]}% ${share[1]}% / cover"></div>`;
    return { kind, html, box: [x, y, w, h], radius: 0, layout: [x, y, w, h, 0, ...PICTURES[picture], ...share, 1, 0] };
  }
};
const EXTRA_KINDS = Object.keys(EXTRAS);
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
const rows = [];
let n = 0;
for (let i = 0; i < Number(count) + Number(extra); i++) {
  const cells = [0, 1, 2, 3].map((k) => (i < Number(count) ? cell(KINDS[n++ % KINDS.length], k % 2, k >> 1) : extraCell(EXTRA_KINDS[n++ % EXTRA_KINDS.length], k % 2, k >> 1)));
  const html = `<div id="root" style="position: relative; width: 480px; height: 360px; background-color: #8a8f98; overflow: hidden">\n${cells.map((c) => c.html).join("\n")}\n</div>`;
  writeFileSync(`${out}/${i}.html`, `<!doctype html>\n<meta charset="utf-8" />\n<style>body { margin: 0 }</style>\n<body>\n${html}\n</body>\n`);
  await page.goto(pathToFileURL(`${out}/${i}.html`).href, { waitUntil: "load" });
  writeFileSync(`${out}/page${i}.png`, await page.screenshot());
  for (const c of cells) rows.push([i, c.kind, ...c.box, c.radius, ...c.layout].join("\t"));
}
writeFileSync(`${out}/cells.tsv`, `${rows.join("\n")}\n`);
console.log(browser.version(), process.arch, rows.length, "cells");
await browser.close();
