// Records how Chromium scales, turns and cuts pictures.
//
//   node pkg/draw/testdata/capture_images.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes five pictures of
// noise, images.png with one case in each cell of 72 by 60 px, and images.tsv: a name, the picture,
// the matrix within the cell, the part of the picture, the box it goes to, and the radius of a clip
// around the box.
//
// image-edges.tsv has 600 pictures of one colour, 3 by 4 px large and moved to the right by a part of a
// pixel: the colour, its alpha from 0 to 255, the backdrop, that part, and the pixels at the left end,
// in the middle and at the right end.
//
// image-turned.tsv has 300 of them, 7 by 7 px large and turned: the colour, its alpha, the backdrop, the
// angle in degrees, and up to 8 different pixels, each as its coverage and its colour. The coverage is
// what a white picture shows on black.
//
// The stored files are from Linux x86-64. On Linux arm64 Chromium draws turned, skewed and translucent
// pictures a little differently.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata";
const [WIDE, HIGH, COLUMNS] = [72, 60, 9];

// Noise shows every wrong weight.
let seed = 7;
const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >> 16) & 255;
const pictures = { even: [48, 36, false], odd: [37, 23, false], alpha: [37, 24, true], wide: [101, 1, false], tall: [1, 101, false] };
let before = seed;
for (const [name, [width, height, alpha]] of Object.entries(pictures)) {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height * 4; i++) png.data[i] = i % 4 === 3 && !alpha ? 255 : random();
  writeFileSync(`${FOLDER}/noise-${name}.png`, PNG.sync.write(png, { colorType: alpha ? 6 : 2 }));
  // The colours further down do not depend on the last two pictures.
  if (name === "alpha") before = seed;
}
seed = before;
const source = (name) => `data:image/png;base64,${readFileSync(`${FOLDER}/noise-${name}.png`).toString("base64")}`;

const cases = [];
const add = (name, picture, matrix, css = "", part, box, radius = 0) => {
  const [w, h] = pictures[picture];
  cases.push({ name, picture, matrix: matrix.map(Math.fround), css, part: part ?? [0, 0, w, h], box: box ?? [0, 0, w, h], radius });
};
const scale = (x, y = x, e = 4, f = 4) => [x, 0, 0, y, e, f];
const turn = (degrees, x, y, e, f) => {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return [x * c, x * s, -y * s, y * c, e, f];
};
for (const z of [1.3, 1.14, 1, 0.95, 0.8, 0.6, 0.5, 0.45, 0.3, 0.25, 0.2, 0.1]) add(`scale ${z}`, "even", scale(z));
for (const z of [1.5, 0.7, 0.5, 0.45, 0.3, 0.2, 0.1]) add(`scale ${z}`, "odd", scale(z));
for (const z of [1.5, 0.7, 0.45, 0.3, 0.2]) add(`scale ${z}`, "alpha", scale(z));
// The jump from one smaller copy to the next: its size against the rounded size on the surface.
for (const w of [24.45, 24.55, 12.45, 12.55]) add(`width ${w}`, "even", scale(w / 48));
for (const h of [12.45, 12.55]) add(`height ${h}`, "odd", scale(h / 23));
for (const [x, y] of [[0.3, 0.9], [0.9, 0.3], [0.45, 0.2], [1, 0.4]]) add(`scale ${x} ${y}`, "even", scale(x, y));
add("moved", "even", scale(1, 1, 4.3, 4.6));
add("mirrored", "even", scale(-0.7, 0.7, 50, 4));
add("turned 4", "even", turn(4, 1, 1, 8, 4));
add("turned 4, larger", "even", turn(4, 1.14, 1.14, 8, 4));
add("turned 30, smaller", "even", turn(30, 0.45, 0.45, 30, 4));
add("turned 45", "odd", turn(45, 0.6, 0.6, 30, 4));
add("turned 90", "odd", turn(90, 1, 1, 40, 4));
add("turned 60, two scales", "even", turn(60, 0.2, 0.48, 40, 4));
add("skewed", "even", [0.35, 0, 0.35, 0.35, 4, 4]);
// `object-fit: cover`. The edges of the whole scaled picture go to whole pixels before it is cut.
for (const [picture, w, h, radius] of [["even", 30, 30, 0], ["even", 60, 30, 0], ["even", 12, 12, 0], ["odd", 15, 20, 0], ["odd", 60, 20, 0], ["odd", 9, 9, 0], ["even", 40, 40, 12], ["odd", 50, 40, 20]]) {
  const [iw, ih] = pictures[picture];
  const z = Math.max(w / iw, h / ih);
  const side = (box, size) => {
    const [from, to] = [Math.round((box - size * z) / 2), Math.round((box + size * z) / 2)];
    return [(-from * size) / (to - from), (box * size) / (to - from)];
  };
  const [[x, width], [y, height]] = [side(w, iw), side(h, ih)];
  add(`cover ${w} ${h}${radius ? ", round" : ""}`, picture, scale(1), `width:${w}px;height:${h}px;object-fit:cover;border-radius:${radius}px`, [x, y, width, height], [0, 0, w, h], radius);
}

// A picture that shrinks slowly on one page. The copy with half its size is used from a width of 24.5 px.
const alone = cases.length;
for (const z of [0.56, 0.54, 0.52, 0.511, 0.51, 0.5, 0.49, 0.47, 0.45]) add(`shrinking, ${z}`, "even", scale(z));
const shrunk = cases.length;
// A turn that is far too small to see, a quarter turn, and a translucent picture.
add("turned 0.000001", "even", turn(0.000001, 1.14, 1.14, 4.3, 4.6));
add("turned 90, larger", "odd", turn(90, 1.3, 1.3, 40, 4));
add("turned 20, translucent", "alpha", turn(20, 1.14, 1.14, 20, 4));
// One pixel high or wide.
for (const x of [0.25, 0.0625]) add(`scale ${x} 1`, "wide", scale(x, 1));
for (const y of [0.125, 0.0625]) add(`scale 1 ${y}`, "tall", scale(1, y));
// Less than half a pixel is not drawn.
add("scale 0.25, too low", "wide", scale(0.25));
add("scale 0.9 0.013, too low", "even", scale(0.9, 0.013));
add("scale 0.9 0.014", "even", scale(0.9, 0.014));
// Places between the weights, away from the corner of the page.
add("scale 0.75, moved", "odd", scale(0.75, 0.75, 21.3, 17.6));
add("scale 1.5, upside down", "odd", scale(1.5, -1.5, 9, 50));

// Each other case has a page of its own. On a shared one Chromium would make a smaller copy from a copy that
// another case needed, and the result would depend on the order.
const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: FLAGS });
const newPage = () => browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
const draw = async (page, c, i) => {
  await page.setContent(`<body style="margin:0;background:#0b1f24"><img src="${source(c.picture)}" style="position:absolute;left:0;top:0;transform-origin:0 0;transform:matrix(${c.matrix});${c.css}">`);
  await page.evaluate(() => document.images[0].decode());
  const cell = PNG.sync.read(await page.screenshot({ animations: "disabled" }));
  PNG.bitblt(cell, sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
};
const slow = await newPage();
for (let i = 0; i < cases.length; i++) {
  const page = i < alone || i >= shrunk ? await newPage() : slow;
  if (page !== slow || i === alone) await draw(page, cases[i], i);
  else {
    await page.evaluate((m) => { document.images[0].style.transform = `matrix(${m})`; }, cases[i].matrix);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  }
  if (page !== slow) await page.close();
}
writeFileSync(`${FOLDER}/images.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${FOLDER}/images.tsv`, cases.map((c) => `${[c.name, c.picture, c.matrix.join(" "), c.part.join(" "), c.box.join(" "), c.radius].join("\t")}\n`).join(""));

const color = () => [random(), random(), random()];
const edges = Array.from({ length: 600 }, (_, i) => ({ over: color(), under: color(), alpha: i % 3 ? random() : 255, part: (1 + (random() % 255)) / 256 }));
const at = (i) => [(i % 30) * 8, Math.floor(i / 30) * 8];
const one = (rgba) => {
  const png = new PNG({ width: 1, height: 1 });
  png.data.set(rgba);
  return `data:image/png;base64,${PNG.sync.write(png).toString("base64")}`;
};
const page = await browser.newPage({ viewport: { width: 240, height: 160 }, deviceScaleFactor: 1 });
await page.setContent(`<body style="margin:0"><style>i,img{position:absolute}</style>${edges.map(({ over, under, alpha, part }, i) => {
  const [x, y] = at(i);
  return `<i style="left:${x}px;top:${y}px;width:8px;height:8px;background:rgb(${under})"></i><img src="${one([...over, alpha])}" style="left:${x + 2}px;top:${y + 2}px;width:3px;height:4px;transform:translateX(${part}px)">`;
}).join("")}`);
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
const png = PNG.sync.read(await page.screenshot({ animations: "disabled" }));
const pixel = (x, y) => png.data.subarray((y * 240 + x) * 4, (y * 240 + x) * 4 + 3).toString("hex");
writeFileSync(`${FOLDER}/image-edges.tsv`, edges.map(({ over, under, alpha, part }, i) => {
  const [x, y] = at(i);
  return `${[over, alpha, under, part, [2, 3, 5].map((dx) => pixel(x + dx, y + 4)).join(" ")].join("\t")}\n`;
}).join(""));

const turned = Array.from({ length: 300 }, (_, i) => ({ over: color(), under: color(), alpha: i % 3 ? random() : 255, angle: i % 4 ? 1 + random() : 90, dx: random() / 256, dy: random() / 256 }));
const shots = [];
for (const plain of [true, false]) {
  const page = await browser.newPage({ viewport: { width: 480, height: 160 }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0"><style>i,img{position:absolute}</style>${turned.map(({ over, under, alpha, angle, dx, dy }, i) => {
    const [x, y] = [(i % 30) * 16, Math.floor(i / 30) * 16];
    return `<i style="left:${x}px;top:${y}px;width:16px;height:16px;background:rgb(${plain ? [0, 0, 0] : under})"></i><img src="${one(plain ? [255, 255, 255, 255] : [...over, alpha])}" style="left:${x + 4}px;top:${y + 4}px;width:7px;height:7px;transform:translate(${dx}px,${dy}px) rotate(${angle}deg)">`;
  }).join("")}`);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  shots.push(PNG.sync.read(await page.screenshot({ animations: "disabled" })));
}
writeFileSync(`${FOLDER}/image-turned.tsv`, turned.map(({ over, under, alpha, angle }, i) => {
  const found = new Set();
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const k = ((Math.floor(i / 30) * 16 + y) * 480 + (i % 30) * 16 + x) * 4;
    if (shots[0].data[k] > 0) found.add(`${shots[0].data[k]}:${shots[1].data.subarray(k, k + 3).toString("hex")}`);
  }
  return `${[over, alpha, under, angle, [...found].slice(0, 8).join(" ")].join("\t")}\n`;
}).join(""));
process.exit();
