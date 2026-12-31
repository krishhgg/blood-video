// Shadows of small upright boxes with one edge half way between two pixels: to which side does Chromium round it?
// For all four edges, scaled and turned by 180 degrees. Writes shadow-ties.tsv, one line for each case:
//   axis, edge that is on the tie (first or last in the direction of the axis), scale, start of the shadow in the box,
//   its length, how far the transform moves a box at 0, where the edge is then,
//   and for boxes at 0, 3, 6 and so on px: 1 if the edge went up to the next pixel, 0 if down, ? if it is neither.
import { createRequire } from "node:module"; import { writeFileSync } from "node:fs"; import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const LONG = 1080, WIDE = 720, SCALES = [0.3, 0.45, 0.6, 0.35, 0.7, 0.85, 1.1, 1.3, 1, 0.5];
const browser = await chromium.launch({ headless: true, args: FLAGS });
const sets = [];
for (const axis of ["y", "x"]) for (const flip of [1, -1]) for (const edge of ["first", "last"]) sets.push({ axis, flip, edge });
const run = async (set) => {
  const { axis, flip, edge } = set, y = axis === "y";
  let seed = 11 + sets.indexOf(set); const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const page = await browser.newPage({ viewport: y ? { width: WIDE, height: LONG } : { width: LONG, height: WIDE }, deviceScaleFactor: 1 });
  const cases = [];
  while (cases.length < 18) {
    const s = SCALES[Math.floor(r() * SCALES.length)], h = 14 + Math.floor(r() * 26), o = flip * (h + 45 + Math.floor(r() * 20)), d = flip * s;
    // The shadow goes from o to o + h before the scale. The tie is at its first or last edge on the screen.
    const at = (edge === "last") === d > 0 ? o + h : o, want = h / 2 - (d * h) / 2 + d * at;
    const t = Math.round((Math.floor(want) + 1.5 - want) * 1e6) / 1e6;
    cases.push({ s, h, o, d, at, t, tie: want + t });
  }
  const places = [], clear = cases.map(() => [new Set(), new Set()]);
  for (const dt of [0.02, -0.02, 0]) for (let from = 0; from < (dt ? 3 : 150); from += 3) {
    let html = "";
    const spots = [];
    cases.forEach((c, i) => { for (let p = from; p + c.tie + 60 < LONG; p += 150) {
      spots.push([i, p]);
      const [a, b] = [`${i * 40}px`, `${p}px`], [mx, my] = y ? ["0px", `${c.t + dt}px`] : [`${c.t + dt}px`, "0px"];
      html += `<div style="position:absolute;left:${y ? a : b};top:${y ? b : a};width:${y ? 30 : c.h}px;height:${y ? c.h : 30}px;box-shadow:${y ? `0 ${c.o}px` : `${c.o}px 0`} 4px 0 #000;transform:translate(${mx},${my}) ${flip < 0 ? "rotate(180deg) " : ""}scale(${y ? `.45,${c.s}` : `${c.s},.45`})"></div>`;
    } });
    await page.setContent(`<style>body{margin:0;background:#fff}</style>${html}`);
    const q = PNG.sync.read(await page.screenshot());
    for (const [i, p] of spots) {
      const c = cases[i], m = p + Math.round(c.tie - 0.5), row = [];
      for (let j = -6; j < 7; j++) { const [px, py] = y ? [i * 40 + 15, m + j] : [m + j, i * 40 + 15]; row.push(255 - q.data[(py * q.width + px) * 4]); }
      if (dt) clear[i][dt > 0 ? 1 : 0].add(row.join(" ")); else places.push([i, p, row.join(" ")]);
    }
  }
  await page.close();
  // 1 if it went to the higher side, 0 if to the lower one, else the pixels.
  return { ...set, cases, places: places.map(([i, p, k]) => { const [L, H] = clear[i].map((c) => c.has(k)); return [i, p, H !== L ? +H : k]; }) };
};
const out = [], queue = [...sets];
await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) { const s = queue.shift(); out[sets.indexOf(s)] = await run(s); } }));
const f = Math.fround, lines = [];
for (const { axis, edge, cases, places } of out) cases.forEach((c, i) => {
  const seen = new Map(places.filter((p) => p[0] === i).map((p) => [p[1], typeof p[2] === "number" ? p[2] : "?"])), count = Math.max(...seen.keys()) / 3 + 1;
  // As the painter sends it: 32 bits for each step, around the middle of the box.
  const move = f(f(c.h / 2 + c.t) - f(f(c.d) * (c.h / 2)));
  lines.push([axis, edge, f(c.d), c.o, c.h, move, Math.round(c.tie * 2) / 2, Array.from({ length: count }, (_, k) => seen.get(k * 3) ?? "?").join("")].join("\t"));
});
writeFileSync("shadow-ties.tsv", lines.join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, lines.length);
await browser.close();
