// Shadows in an element that is only scaled, or has an opacity: where does Chromium cut them off?
//
//   node pkg/draw/testdata/capture_shadow_cuts.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Writes shadow-cuts.png, with one page
// of 1280 by 960 px below the other. Each has 16 by 12 cells of 80 by 80 px. shadow-cuts.tsv has one line for each cell:
//   kind, opacity, the transforms from outside to inside, each as scale,x,y, or - for none, then x, y, width and height
//   of the box on whole pixels, the same four before they were rounded, offset x and y, blur, spread, and 1 if the box
//   is filled with an opaque white.
// "child": a box in a scaled element. "self": the scaled element is the box. "child in" and "self in": the same inside
// of another scale. "fade": a box in an element with an opacity of 0.5. "blurred": one of these with a blur. "alone": a
// box without any of this.
//
// The stored files are from Linux x86-64.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const [CELL, ACROSS, DOWN] = [80, 16, 12], EACH = ACROSS * DOWN, OUTER = [0.1, 0.2];

let seed = +(process.env.SEED ?? 41);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const whole = (a, b) => a + Math.floor(random() * (b - a + 1));
const pick = (list) => list[whole(0, list.length - 1)];
const part = () => pick([0, 0.5, 0.5, 0.25, 0.75]);
const near = (v) => Math.floor(v + 0.5);

const cases = [];
for (const kind of ["child", "self", "child in", "self in", "fade", "blurred", "alone"]) {
  for (let i = 0; i < EACH; i++) {
    const form = kind === "blurred" ? pick(["child", "self", "child in", "fade"]) : kind;
    const scaled = form !== "fade" && form !== "alone", scale = scaled ? pick([0.6, 0.75, 0.9, 1.1, 1.25, 1.3, 1.5, 1.7, 2]) : 1;
    const outer = form.endsWith("in") ? pick([0.8, 1.2, 1.4]) : 1, self = form.startsWith("self");
    const cell = [(i % ACROSS) * CELL, Math.floor(i / ACROSS) * CELL];
    const size = [0, 1].map(() => whole(6, Math.floor(38 / (scale * outer))) + part()), place = [0, 1].map(() => (self ? 0 : whole(0, 4) + part()));
    const offset = [pick([0, 1, 0.5, 1.5, -0.25, -0.5, 0.75, -1.5]), pick([0, 2, 1.5, 0.5, -0.5, 0.25, -0.75])], spread = pick([0, 0, 1, 2, -1, 0.5, 1.5, -0.5, 0.25]);
    const blur = kind === "blurred" ? pick([1, 2, 3, 5]) : 0;
    // The place of the element around the box, in fourths of a pixel.
    const at = cell.map((v) => Math.round((v + whole(18, 22) + part()) / outer * 4) / 4);
    // A scaled element goes to whole pixels of the space around it, and its box begins at 0. Others keep their place.
    const from = scaled ? place : place.map((v, d) => at[d] + v);
    const transforms = [...(outer === 1 ? [] : [[outer, ...OUTER]]), ...(scaled ? [[scale, ...at.map(near)]] : [])];
    const start = from.map(near), end = from.map((v, d) => near(v + size[d]));
    cases.push({ kind, form, outer, scale, scaled, self, at, place, size, offset, blur, spread, opaque: whole(0, 1), opacity: form === "fade" ? 0.5 : 1, transforms, shape: [...start, end[0] - start[0], end[1] - start[1]], unrounded: [...from, ...size] });
  }
}

const out = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: ACROSS * CELL, height: DOWN * CELL }, deviceScaleFactor: 1 });
const pages = [];
for (let p = 0; p * EACH < cases.length; p++) {
  const html = cases.slice(p * EACH, p * EACH + EACH).map((c) => {
    const box = `width:${c.size[0]}px;height:${c.size[1]}px;box-shadow:${c.offset[0]}px ${c.offset[1]}px ${c.blur}px ${c.spread}px #000${c.opaque ? ";background:#fff" : ""}`;
    const around = `position:absolute;left:${c.at[0]}px;top:${c.at[1]}px${c.scaled ? `;transform-origin:0 0;transform:scale(${c.scale})` : c.opacity < 1 ? `;opacity:${c.opacity}` : ""}`;
    const inside = c.self ? `<div style="${around};${box}"></div>` : `<div style="${around}"><div style="position:absolute;left:${c.place[0]}px;top:${c.place[1]}px;${box}"></div></div>`;
    return c.outer === 1 ? inside : `<div style="position:absolute;left:0;top:0;transform-origin:0 0;transform:translate(${OUTER[0]}px,${OUTER[1]}px) scale(${c.outer})">${inside}</div>`;
  });
  await page.setContent(`<style>body{margin:0;background:#fff}</style>${html.join("")}`);
  pages.push(PNG.sync.read(await page.screenshot()));
}
const all = new PNG({ width: ACROSS * CELL, height: DOWN * CELL * pages.length });
pages.forEach((one, i) => PNG.bitblt(one, all, 0, 0, one.width, one.height, 0, i * one.height));
writeFileSync(`${out}/shadow-cuts.png`, PNG.sync.write(all, { colorType: 0 }));
writeFileSync(`${out}/shadow-cuts.tsv`, cases.map((c) => [c.kind, c.opacity, c.transforms.map((t) => t.join(",")).join(" ") || "-", ...c.shape, ...c.unrounded, ...c.offset, c.blur, c.spread, c.opaque].join("\t")).join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, cases.length);
await browser.close();
