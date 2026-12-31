// Records where Chromium puts the sides of clips that lie half way between two quarters of a pixel, or very near to that.
//
//   node pkg/draw/testdata/capture_clip_ties.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes clip-ties.tsv. Each line has:
// - `down` if the upper and the lower side were looked at, `across` for the left and the right one,
// - the transforms from the outer to the inner one, each as its scale and its move, with the numbers of a display list,
// - the start and the size of the clip in the space of the inner one, and its radius,
// - the first pixel at each side, and how much three pixels from there on are covered, in steps of 255.
//
// SEED=n records other cases, and N=n that many of each kind. The stored file is from Linux x86-64.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const N = Number(process.env.N ?? 90);
const [LONG, SLOT, PER] = [240, 30, 8];

let seed = Number(process.env.SEED ?? 7);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const below = (n) => Math.floor(random() * n);
const pick = (list) => list[below(list.length)];

// Scales in thousandths, so that places are exact fractions. One scale of two decimals never gives an eighth.
const ONE = [625, 875, 1125, 1375, 1625, 1875];
const MORE = [500, 600, 750, 800, 900, 1050, 1100, 1150, 1200, 1250, 1300, 1350, 1400, 1450, 1500, 1600, 1750, 1800];

// The place of `v` on the page, as a fraction of two whole numbers.
function exact(levels, v) {
  let [n, d] = [BigInt(v), 1n];
  for (const l of [...levels].reverse()) {
    n = (n - BigInt(l.origin) * d) * BigInt(l.scale) + BigInt(l.origin + l.from + l.move) * d * 1000n;
    d *= 1000n;
  }
  return [n, d];
}
const place = (levels, v) => [...levels].reverse().reduce((at, l) => (at - l.origin) * (l.scale / 1000) + l.origin + l.from + l.move, v);
const isTie = ([n, d]) => (n * 8n) % d === 0n && ((n * 8n) / d) % 2n !== 0n;

// `near` moves one side by 1/2 to 64 steps of an f32 away from its tie.
function cases(count, across, near, radius = 0) {
  const out = [];
  while (out.length < count) {
    const depth = (out.length % 3) + 1;
    const levels = Array.from({ length: depth }, () => {
      const size = 20 + 2 * below(20);
      return { from: below(20), size, scale: pick(depth === 1 || random() < 0.1 ? ONE : MORE), origin: pick([0, size / 2]), move: random() < 0.15 ? 1 + below(3) : 0 };
    });
    const [from, size] = [below(12), 6 + below(24)];
    const ends = [from, from + size];
    const ties = ends.map((v) => isTie(exact(levels, v)));
    let at = ends.map((v) => place(levels, v));
    if (!ties.includes(true) || at[0] < 2 || at[1] > LONG - 4 || at[1] - at[0] < 3) continue;
    // Left and right only matter where they decide whether all sides are on whole pixels.
    if (across && at.some((v) => Math.abs(v - Math.round(v)) > 0.1251)) continue;
    if (near) {
      const side = ties.indexOf(true);
      const level = below(depth);
      const by = (random() < 0.5 ? -1 : 1) * 2 ** (random() * 7 - 1) * 2 ** (Math.floor(Math.log2(at[side])) - 23);
      const changed = (d) => levels.map((l, i) => (i === level ? { ...l, scale: l.scale + d } : l));
      const slope = place(changed(1), ends[side]) - at[side];
      if (Math.abs(slope) < 0.001) continue;
      levels[level].scale = Number((levels[level].scale + by / slope).toPrecision(14));
      at = ends.map((v) => place(levels, v));
    }
    out.push({ across, radius, levels, from, size, at });
  }
  return out;
}

const f32 = Math.fround;
// As the numbers of a display list: the scale, and the move with the origin in it.
const inList = (l) => `${f32(l.scale / 1000)},${f32(l.from + f32(f32(l.origin + l.move) - f32(f32(l.scale / 1000) * l.origin)))}`;

function html(c, slot) {
  const box = (from, size, more) => `<div style="${c.across ? `left:${from}px;width:${size}px;top:0;height:20px` : `top:${from}px;height:${size}px;left:0;width:20px`};${more}">`;
  let out = `<div style="${c.across ? `top:${slot * SLOT}px;left:0;height:28px;width:${LONG}px` : `left:${slot * SLOT}px;top:0;width:28px;height:${LONG}px`};overflow:hidden">`;
  for (const l of c.levels) {
    const scale = Number((l.scale / 1000).toPrecision(16));
    const [move, by, origin] = c.across ? [`translateX(${l.move}px)`, `${scale},1`, `${l.origin}px 0`] : [`translateY(${l.move}px)`, `${scale}`, `0 ${l.origin}px`];
    out += box(l.from, l.size, `transform-origin:${origin};transform:${l.move ? move : ""} scale(${by})`);
  }
  // Across, the upper and the lower side are on whole pixels. Down, the left and the right one are outside.
  const more = c.across ? "" : "left:-20px;width:90px;";
  return `${out + box(c.from, c.size, `${more}border-radius:${c.radius}px;overflow:hidden`)}<div style="left:-9px;top:-9px;width:200px;height:200px;background:#000"></div></div>${"</div>".repeat(c.levels.length + 1)}`;
}

// Each kind has pages of its own, so that no strip across the page meets one down the page, for every N and seed.
const kinds = [cases(N, false, false), cases(N, false, true), cases(N, true, false), cases(N, false, false, 2)];
const pages = kinds.flatMap((all) => Array.from({ length: Math.ceil(all.length / PER) }, (_, i) => all.slice(i * PER, (i + 1) * PER)));
const browser = await chromium.launch({ args: FLAGS });
const page = await browser.newPage({ viewport: { width: LONG, height: LONG }, deviceScaleFactor: 1 });
const lines = [];
for (const some of pages) {
  await page.setContent(`<!doctype html><style>body{margin:0;background:#fff}div{position:absolute}</style>${some.map(html).join("")}`);
  const { data } = PNG.sync.read(await page.screenshot());
  some.forEach((c, slot) => {
    const covered = (v) => 255 - data[(c.across ? (slot * SLOT + 6) * LONG + v : v * LONG + slot * SLOT + 6) * 4];
    const seen = c.at.map((v) => Math.floor(v) - 1).map((v) => `${v},${covered(v)},${covered(v + 1)},${covered(v + 2)}`);
    lines.push([c.across ? "across" : "down", c.levels.map(inList).join(";"), `${c.from},${c.size},${c.radius}`, ...seen].join("\t"));
  });
}
writeFileSync("pkg/draw/testdata/clip-ties.tsv", `${lines.join("\n")}\n`);
console.log(browser.version(), process.platform, process.arch, lines.length, "cases");
await browser.close();
