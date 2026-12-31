// Records wide lines whose sides are shorter than the line is wide, by chance. Nothing of it is stored.
//
//   OUT=/some/folder node pkg/draw/testdata/capture_short_sides.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes short.png with one case in each cell
// of 64 by 64 px, and short.tsv with what is drawn, in the words of capture_paths.mjs. SEED gives other lines. With
// TINY=1 most sides have only 0.2% to 10% of the width.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT;
if (!OUT) throw new Error("OUT has to name a folder");
mkdirSync(OUT, { recursive: true });
const [SIZE, COLUMNS, COUNT, TINY] = [64, 20, 1200, process.env.TINY === "1"];

let seed = Number(process.env.SEED ?? 7001);
const random = (from = 0, to = 1) => from + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (to - from);
const [cos, sin] = [Math.cos, Math.sin];

const cases = [];
for (let i = 0; i < COUNT; i++) {
  const join = ["miter", "round", "bevel"][i % 3], cap = ["butt", "round", "square"][Math.floor(i / 15) % 3];
  const kind = ["pieces", "zigzag", "triangle", "star", "one short"][Math.floor(i / 3) % 5];
  const width = +random(3, 14).toFixed(2), points = [];
  const side = () => (TINY && random() < 0.6 ? 0.1 * 50 ** -random() : random(0.1, 1)) * width;
  if (kind === "pieces") {
    let a = random(0, 6.28), x = random(18, 46), y = random(18, 46);
    points.push([x, y]);
    const n = 3 + Math.floor(random(0, 8));
    for (let k = 0; k < n; k++) {
      a += random(-1.2, 1.2);
      const s = side();
      points.push([(x += s * cos(a)), (y += s * sin(a))]);
    }
  } else if (kind === "zigzag") {
    const a = random(0, 6.28), open = random(0.3, 1.4), s = side(), n = 3 + Math.floor(random(0, 6));
    let x = 32 - ((n * s * sin(open)) / 2) * cos(a), y = 32 - ((n * s * sin(open)) / 2) * sin(a);
    points.push([x, y]);
    for (let k = 0; k < n; k++) {
      const b = a + (k % 2 ? 1 : -1) * (Math.PI / 2 - open);
      points.push([(x += s * cos(b)), (y += s * sin(b))]);
    }
  } else if (kind === "triangle" && TINY) {
    const a = random(0, 6.28), s = side(), b = a + random(-3.1, 3.1), l = random(0.05, 3) * width;
    points.push([32, 32], [32 + s * cos(a), 32 + s * sin(a)], [32 + l * cos(b), 32 + l * sin(b)]);
  } else if (kind === "triangle") {
    const s = width * 0.6;
    for (let k = 0; k < 3; k++) points.push([32 + random(-s, s), 32 + random(-s, s)]);
  } else if (kind === "star") {
    const outer = side() * 1.2, inner = outer * random(0.3, 0.7), turn = random(0, 6.28);
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? inner : outer, a = turn + (k * Math.PI) / 5;
      points.push([32 + r * cos(a), 32 + r * sin(a)]);
    }
  } else {
    // One short side between two long ones.
    const a = random(0, 6.28), s = side(), b = random(0, 6.28), c = random(0, 6.28), x = random(26, 38), y = random(26, 38);
    const [u, v] = [x + s * cos(b), y + s * sin(b)];
    points.push([x + 16 * cos(a), y + 16 * sin(a)], [x, y], [u, v], [u + 16 * cos(c), v + 16 * sin(c)]);
  }
  const d = `M${points.map((p) => p.map((v) => v.toFixed(3)).join(",")).join(" L")}${kind === "triangle" || kind === "star" ? " Z" : ""}`;
  cases.push({ name: `${kind}, ${join}, ${i}`, d, width, cap, join });
}

const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const sheet = new PNG({ width: SIZE * COLUMNS, height: SIZE * Math.ceil(cases.length / COLUMNS) });
await Promise.all([0, 1, 2, 3].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  for (let i = k; i < cases.length; i += 4) {
    const c = cases[i];
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}svg{position:absolute;left:0;top:0;overflow:visible}</style><svg width="64" height="64"><path d="${c.d}" fill="none" stroke="#000" stroke-width="${c.width}" stroke-linecap="${c.cap}" stroke-linejoin="${c.join}"/></svg>`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, SIZE, SIZE, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE);
  }
}));
console.log(browser.version(), process.platform, process.arch, cases.length, "cases");
await browser.close();
writeFileSync(`${OUT}/short.png`, PNG.sync.write(sheet, { colorType: 0 }));
writeFileSync(`${OUT}/short.tsv`, cases.map((c) => `${c.name}\tstroke 0,0,0,1 ${c.width} ${c.cap} ${c.join} 4 ${c.d}\n`).join(""));
