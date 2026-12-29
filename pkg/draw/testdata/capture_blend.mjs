// Records how Chromium blends colours, and which pixels small shapes cover.
//
//   node pkg/draw/testdata/capture_blend.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes three files.
//
// blend.tsv has two kinds of lines. "stack": a colour, its opacity and the backdrop, then what 1 to 25
// layers of it give. "edge": the same for a box of 3 by 4 px that is moved to the right by a part of a
// pixel, then that part, and the pixels at its left end, in its middle and at its right end.
//
// shapes.png has white shapes on black, one in each cell of 40 by 40 px. shapes.tsv lists them: the
// kind, width, height, radius and transform. A page is 240 px square, less than a tile of Chromium.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata";

let seed = 23;
const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 8) / 8388608;
const below = (n) => Math.floor(random() * n);
const color = () => [below(256), below(256), below(256)];
const browser = await chromium.launch({ headless: true, args: FLAGS });
const draw = async (width, height, background, boxes) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:${background}"><style>i{position:absolute;transform-origin:0 0}</style>${boxes.join("")}`);
  const png = PNG.sync.read(await page.screenshot({ animations: "disabled" }));
  await page.close();
  return png;
};
const box = (x, y, w, h, css) => `<i style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}"></i>`;
const pixel = (png, x, y) => png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 3).toString("hex");

const lines = [];
const pairs = [["0,0,0", "255,255,255"], ["255,255,255", "0,0,0"], ["47,111,122", "246,241,231"], ["240,120,30", "16,32,48"], ["145,145,145", "2,2,2"], ["15,15,15", "0,0,0"], ["128,128,128", "128,128,128"], ["200,30,90", "30,200,120"]];
const counts = Array.from({ length: 25 }, (_, i) => i + 1);
for (const opacity of [0.05, 0.1, 0.2, 0.5, 0.8]) {
  const boxes = pairs.flatMap(([over, under], y) => counts.flatMap((n) => [box(n * 4, y * 4, 4, 4, `background:rgb(${under})`), ...Array(n).fill(box(n * 4, y * 4, 4, 4, `background:rgba(${over},${opacity})`))]));
  const png = await draw(120, 40, "#fff", boxes);
  pairs.forEach(([over, under], y) => lines.push(["stack", over, opacity, under, counts.map((n) => pixel(png, n * 4 + 1, y * 4 + 1)).join(" ")]));
}
const edges = Array.from({ length: 600 }, (_, i) => ({ over: color(), under: color(), alpha: i % 3 ? below(256) / 255 : 1, part: (1 + below(255)) / 256 }));
const at = (i) => [(i % 30) * 8, Math.floor(i / 30) * 8];
const png = await draw(240, 160, "#fff", edges.flatMap(({ over, under, alpha, part }, i) => {
  const [x, y] = at(i);
  return [box(x, y, 8, 8, `background:rgb(${under})`), box(x + 2, y + 2, 3, 4, `transform:translateX(${part}px);background:rgba(${over},${alpha})`)];
}));
edges.forEach(({ over, under, alpha, part }, i) => {
  const [x, y] = at(i);
  lines.push(["edge", over, alpha, under, part, [2, 3, 5].map((dx) => pixel(png, x + dx, y + 4)).join(" ")]);
});
writeFileSync(`${FOLDER}/blend.tsv`, lines.map((l) => `${l.join("\t")}\n`).join(""));

const kinds = ["round", "turned", "turned round", "almost level"];
const PAGES = 8;
const sheet = new PNG({ width: 240, height: 240 * PAGES });
const shapes = [];
for (let n = 0; n < PAGES; n++) {
  const kind = kinds[n % 4];
  const boxes = Array.from({ length: 36 }, (_, i) => {
    const [w, h] = [6 + below(20), 6 + below(20)];
    const radius = kind.endsWith("round") ? Math.min(1 + below(Math.min(w, h) / 2), Math.min(w, h) / 2) : 0;
    const angle = kind === "round" ? 0 : kind === "almost level" ? (random() - 0.5) * 0.06 : random() * 6.283;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const x = (i % 6) * 40 + 20 - (c * w - s * h) / 2 + random() - 0.5;
    const y = Math.floor(i / 6) * 40 + 20 - (s * w + c * h) / 2 + random() - 0.5;
    const m = [c, s, -s, c, x, y].map(Math.fround);
    shapes.push([kind, w, h, radius, m.join(" ")]);
    return box(0, 0, w, h, `border-radius:${radius}px;background:#fff;transform:matrix(${m})`);
  });
  PNG.bitblt(await draw(240, 240, "#000", boxes), sheet, 0, 0, 240, 240, 0, 240 * n);
}
writeFileSync(`${FOLDER}/shapes.png`, PNG.sync.write(sheet, { colorType: 0 }));
writeFileSync(`${FOLDER}/shapes.tsv`, shapes.map((l) => `${l.join("\t")}\n`).join(""));
await browser.close();
process.exit();
