// Records how Chromium draws the CSS property `backdrop-filter` inside of an element with `filter: blur()` or `filter: drop-shadow()`.
//
//   OUT=folder node pkg/draw/testdata/capture_backdrops_in_filters.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes backdrops-in-filters.png with one case in each cell of
// 56 by 44 px, and backdrops-in-filters.tsv with a name and what is drawn. The parts are written as in capture_filters.mjs.
//
// `node capture_backdrops_in_filters.mjs SEED` records 400 random cases in place of the list. With CONTROL=1 there is no `backdrop-filter`:
// what differs then does not come from it. The stored files are from Linux x86-64.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata", OUT = process.env.OUT ?? FOLDER;
const [WIDE, HIGH, COLUMNS] = [56, 44, 10];

const A = "fill 6 6 20 30 200,40,90,0.7 0", B = "fill 14 10 26 20 250,240,60,1 0", NOISE = "image 8 8 37 24 alpha", GROUND = "fill 4 4 48 36 20,60,120,1 0";
const FILTERS = { blur: "blur 2", shadow: "drop-shadow 3,4,3,0,0,0,0.6" };
const list = () => Object.entries(FILTERS).flatMap(([f, value]) => Object.entries({
  "over nothing": "backdrop 10 8 34 26 0 1 blur 2;end", "over nothing, with contents": `backdrop 10 8 34 26 0 1 blur 2;${A};end`, "over a part": `${B};backdrop 10 8 34 26 0 1 blur 2;end`, "over a picture": `${NOISE};backdrop 12 10 30 20 0 1 blur 3;end`,
  "over an opaque ground": `${GROUND};${B};backdrop 10 8 34 26 0 1 blur 4;end`, "round": `${GROUND};${B};backdrop 10 8 34 26 7 1 blur 4;fill 10 8 34 26 255,255,255,0.2 7;end`, "round over a part": `${B};backdrop 10 8 34 26 7 1 blur 4;end`,
  "opacity": `${NOISE};backdrop 12 10 30 20 0 0.5 blur 3;${A};end`, "colours": `${NOISE};backdrop 12 10 30 20 0 1 saturate 2 brightness 1.2;end`, "large blur": `${GROUND};${NOISE};backdrop 10 8 34 26 0 1 blur 24;end`,
  "in a clip": `clip 10 9 30 22 0;${B};backdrop 6 6 40 30 0 1 blur 3;end;end`, "in a round clip": `clip 10 9 30 22 7;${GROUND};${B};backdrop 6 6 40 30 0 1 blur 3;end;end`, "in a group": `group 0.6;${B};backdrop 10 8 34 26 0 1 blur 3;${A};end;end`,
  "left of the page": `${B};${A};backdrop -12 6 40 30 0 1 blur 3;end`, "right of the page": `image 20 14 45 40 even;backdrop 30 20 40 40 0 1 blur 3;end`, "around the page": `${NOISE};backdrop -10 -10 80 70 0 1 blur 4;end`,
  "moved": `move 1 0 0 1 3.4 2.3;${B};backdrop 10 8 30 24 0 1 blur 3;${A};end;end`, "smaller": `move 0.65 0 0 0.65 5 4;fill 0 0 60 52 20,60,120,1 0;${B};backdrop 8 6 44 34 9 1 blur 12;fill 8 6 44 34 255,255,255,0.2 9;end;end`, "larger": `move 1.5 0 0 1.5 -8 -6;${B};backdrop 12 10 24 18 0 1 blur 2;end;end`,
  "one in another": `${NOISE};backdrop 6 6 42 30 0 1 blur 2;${A};backdrop 12 10 24 18 0 1 blur 2;end;end`, "two": `${NOISE};backdrop 6 6 24 30 0 1 blur 2;end;backdrop 18 10 30 24 0 1 grayscale 1;end`,
}).map(([name, d]) => [`${name}, ${f}`, `filter ${value};${d};end`])).concat(Object.entries({
  "clip around": `clip 14 12 24 18 0;filter blur 2;${NOISE};backdrop 10 8 34 26 0 1 blur 3;end;end;end`, "group around": `group 0.5;filter drop-shadow 3,4,3,0,0,0,0.6;${B};backdrop 10 8 34 26 0 1 blur 3;end;end;end`,
  "a filter in a filter": `filter blur 1;filter drop-shadow 3,4,3,0,0,0,0.6;${B};backdrop 10 8 34 26 0 1 blur 3;end;end;end`, "a filter in a backdrop": `${B};backdrop 6 6 44 32 0 1 blur 2;filter blur 1;${A};backdrop 10 8 34 26 0 1 blur 3;end;end;end`,
  "smaller around": `move 0.65 0 0 0.65 5 4;filter drop-shadow 3,4,3,0,0,0,0.6;${B};backdrop 10 8 34 26 7 1 blur 3;end;end;end`, "a filter behind one": `filter blur 2;${B};end;backdrop 10 8 34 26 0 1 blur 3;end`,
  "a coloured shadow": `filter drop-shadow -4,3,2,255,40,40,1;${B};backdrop 10 8 34 26 0 1 blur 2;end;end`, "two shadows": `filter drop-shadow 0,5,3,0,0,0,0.3 drop-shadow 0,2,1,0,0,0,0.8;${B};backdrop 10 8 34 26 0 1 blur 2;end;end`,
  "a shadow and a blur": `filter drop-shadow 3,4,3,0,0,0,0.6 blur 1;${B};backdrop 10 8 34 26 0 1 blur 2;end;end`,
  // The backdrop ends where all that is drawn in the filter does, each part cut by its clips, or three deviations beyond a clip around the filter.
  "a ground in a wider clip": `filter blur 1;clip 12 8 30 26 0;${GROUND};end;clip 16 12 22 18 0;${B};backdrop 8 6 40 32 0 1 blur 3;end;end;end`, "a round clip and nothing else": `filter drop-shadow 3,4,3,0,0,0,0.6;clip 16 12 22 18 7;${B};backdrop 8 6 40 32 0 1 blur 3;end;end;end`,
  "a clip around, blur": `clip 16 12 22 18 0;filter blur 1;${GROUND};${B};backdrop 8 6 40 32 0 1 blur 3;end;end;end`, "a clip in a scale": `filter blur 1;move 0.5 0 0 0.5 6 4;clip 16 12 44 36 0;fill 28 20 26 20 250,240,60,1 0;backdrop 8 6 80 64 0 1 blur 6;end;end;end;end`,
}));

const random = (seed) => {
  let s = seed >>> 0;
  const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
  const pick = (a) => a[below(a.length)];
  const color = () => `${below(256)},${below(256)},${below(256)},${pick([1, 1, 0.75, 0.4, 0.1])}`;
  const part = (from, to) => +(from + (below(1001) / 1000) * (to - from)).toFixed(1);
  const thing = () => { const at = `${below(34) - 2} ${below(28) - 2} ${6 + below(34)} ${6 + below(26)}`; return pick([`fill ${at} ${color()} 0`, `fill ${at} ${color()} 4`, `run ${at} ${color()} ${color()}`, `image ${at} even`, `image ${below(20)} ${below(20)} 37 24 alpha`]); };
  const ground = () => `fill ${below(10)} ${below(8)} ${36 + below(12)} ${28 + below(10)} ${below(256)},${below(256)},${below(256)},1 0`;
  const shadow = () => `drop-shadow ${part(-6, 6)},${part(-6, 6)},${part(1, 5)},${color()}`;
  const filter = () => `filter ${pick([() => `blur ${part(0.5, 5)}`, shadow, shadow, () => `${shadow()} ${shadow()}`, () => `${shadow()} blur ${part(0.5, 3)}`, () => `saturate 1.5 ${shadow()}`])()}`;
  const effect = () => pick([() => `blur ${part(0.5, 12)}`, () => `blur ${part(0.5, 12)}`, () => `blur ${part(0.5, 6)} saturate ${pick([0.5, 1.5, 1.8])}`, () => `brightness ${pick([0.7, 1.2])}`, () => `grayscale ${pick([1, 0.4])}`])();
  const behind = () => {
    const at = `${below(24) - 6} ${below(20) - 6} ${14 + below(40)} ${12 + below(32)}`, radius = pick([0, 0, 5, 8]);
    return [`backdrop ${at} ${radius} ${pick([1, 1, 1, 0.8, 0.4])} ${effect()}`, ...pick([[], [`fill ${at} 255,255,255,0.2 ${radius}`], [thing()], [thing(), thing()]]), "end"];
  };
  const around = () => pick([null, null, () => `clip ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} ${pick([0, 0, 7])}`, () => `group 0.${1 + below(9)}`, () => `move 1 0 0 1 ${below(12)} ${below(8)}`, () => `move ${pick(["1.5 0 0 1.5", "0.65 0 0 0.65", "0.5 0 0 0.5"])} ${below(8)} ${below(6)}`])?.();
  return Array.from({ length: 400 }, (_, i) => {
    const [outer, inner] = [around(), around()];
    const parts = [outer, below(2) && thing(), filter(), inner, below(2) && ground(), ...Array.from({ length: below(3) }, thing), ...Array.from({ length: 1 + below(2) }, behind).flat(), below(3) ? null : thing(), inner && "end", "end", outer && "end"];
    return [`random ${seed} ${i}`, parts.filter(Boolean).join(";")];
  });
};

const wanted = process.argv[2], cases = wanted ? random(Number(wanted)) : list();
const data = (type, file) => `url(data:${type};base64,${readFileSync(file).toString("base64")})`;
const picture = (name) => data("image/png", `${FOLDER}/noise-${name}.png`).slice(4, -1);
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const back = (v) => box(-v[0], -v[1], 0, 0, "");
const functions = (v) => v.map((w, i) => {
  if (i % 2) return "";
  const value = v[i + 1], n = value.split(",");
  return `${w}(${w === "blur" ? `${value}px` : w === "drop-shadow" ? `${n[0]}px ${n[1]}px ${n[2]}px rgba(${n.slice(3)})` : value})`;
}).join(" ");
const html = (drawing) => {
  // A clip or a backdrop is two boxes, so that everything in it still counts from the corner of the page.
  const open = [];
  return drawing.split(";").map((part) => {
    const [kind, ...v] = part.split(" ");
    if (["group", "move", "filter"].includes(kind)) open.push("</div>");
    if (["clip", "backdrop"].includes(kind)) open.push("</div></div>");
    switch (kind) {
      case "fill": return box(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
      case "run": return box(...v.slice(0, 4), `background:linear-gradient(90deg,rgba(${v[4]}),rgba(${v[5]}))`, "</div>");
      case "image": return `<img src="${picture(v[4])}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px">`;
      case "group": return box(0, 0, 0, 0, `opacity:${v[0]}`);
      case "filter": return box(0, 0, 0, 0, `filter:${functions(v)}`);
      case "move": return box(0, 0, 0, 0, `transform-origin:0 0;transform:translate(${v[4]}px,${v[5]}px) scale(${v[0]},${v[3]})`);
      case "clip": return box(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`, back(v));
      case "backdrop": return box(...v.slice(0, 4), `border-radius:${v[4]}px;opacity:${v[5]};${process.env.CONTROL ? "" : `backdrop-filter:${functions(v.slice(6))}`}`, back(v));
      default: return open.pop();
    }
  }).join("");
};

const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, drawing]] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0;background:#0b1f24}div,img{position:absolute}</style><img src="${picture("even")}" style="left:4px;top:4px">${html(drawing)}`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  await page.close();
}
await browser.close();
mkdirSync(OUT, { recursive: true });
const name = `backdrops-in-filters${wanted ? `-${wanted}` : ""}`;
writeFileSync(`${OUT}/${name}.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/${name}.tsv`, cases.map(([name, d]) => `${name}\t${process.env.CONTROL ? d.replace(/backdrop \S+ \S+ \S+ \S+ \S+ (\S+)[^;]*/g, "group $1") : d}\n`).join(""));
