// Records how Chromium draws elements with both the CSS properties `backdrop-filter` and `mask-image`.
//
//   OUT=folder node pkg/draw/testdata/capture_masked_backdrops.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes masked-backdrops.png with one case in each cell of
// 56 by 44 px, and masked-backdrops.tsv with a name and what is drawn. The parts are written as in capture_filters.mjs, with one more:
//
//   glass 6 6 40 30 0.5 90 0,0,0,1/0,0,0,0 blur 2 saturate 1.5    end
//
// That is a box, its opacity, the angle of its mask, two or more colours at the same distance from each other, and the functions.
//
// `node capture_masked_backdrops.mjs SEED` records 400 random cases in place of the list. With CONTROL=1 there is no `backdrop-filter`: what
// differs then does not come from it. The stored files are from Linux x86-64.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata", OUT = process.env.OUT ?? FOLDER;
const [WIDE, HIGH, COLUMNS] = [56, 44, 10];

const FADE = "0,0,0,1/0,0,0,0", BAND = "0,0,0,0/0,0,0,1/0,0,0,1/0,0,0,0";
const A = "fill 6 6 20 30 200,40,90,0.7 0", B = "fill 14 10 26 20 250,240,60,1 0", NOISE = "image 8 8 37 24 alpha";
const list = () => [
  ...["blur 0", "blur 0.5", "blur 2", "blur 8", "blur 40", "grayscale 1", "saturate 2", "brightness 1.3", "blur 2 saturate 1.8"].flatMap((f) => [[`${f}, down`, `glass 6 6 40 30 1 180 ${FADE} ${f};end`], [`${f}, across, opacity, contents`, `glass 6 6 40 30 0.6 90 ${FADE} ${f};${B};end`]]),
  ...["blur 3", "grayscale 1"].flatMap((f) => Object.entries({
    "band": `glass 6 6 40 30 1 180 ${BAND} ${f};end`, "slanted": `glass 6 6 40 30 1 120 ${FADE} ${f};${A};end`, "coloured": `glass 6 6 40 30 1 90 255,0,0,1/0,255,0,0.3 ${f};${A};end`,
    "opaque mask": `glass 6 6 40 30 1 90 0,0,0,1/0,0,0,1 ${f};${A};end`, "clear mask": `glass 6 6 40 30 1 90 0,0,0,0/0,0,0,0 ${f};${B};end`, "one alpha": `glass 6 6 40 30 1 90 0,0,0,0.5/0,0,0,0.5 ${f};${B};end`,
    "opaque contents": `glass 6 6 40 30 1 180 ${FADE} ${f};fill 6 6 40 30 40,90,200,1 0;end`, "translucent contents": `glass 6 6 40 30 1 180 ${FADE} ${f};fill 6 6 40 30 255,255,255,0.4 0;end`, "contents reach out": `glass 14 12 26 18 1 90 ${FADE} ${f};fill 8 16 40 8 200,40,90,0.7 0;end`,
    "edge of the page": `glass -8 -5 40 30 1 180 ${FADE} ${f};end`, "other edge": `glass 30 20 40 40 1 180 ${FADE} ${f};${A};end`, "whole page": `glass 0 0 56 44 1 0 ${FADE} ${f};end`,
    "three over each other": `glass 4 4 48 36 1 180 ${BAND} ${f};end;glass 4 4 48 36 1 180 ${FADE} ${f};end;glass 4 4 48 36 1 0 ${FADE} ${f};${A};end`,
    "in a mask": `mask 4 4 46 36 90 0,0,0,1 0,0,0,0;${B};glass 10 8 30 24 1 180 ${FADE} ${f};${A};end;end`, "in a clear part of a mask": `mask 4 4 46 36 90 0,0,0,0 0,0,0,0.4;${NOISE};glass 10 8 30 24 1 180 ${FADE} ${f};end;end`,
    "a mask in it": `glass 6 6 40 30 1 180 ${FADE} ${f};mask 10 8 30 24 90 0,0,0,1 0,0,0,0;${B};end;end`, "one in another": `glass 4 4 48 36 1 180 ${FADE} ${f};${A};glass 10 8 30 24 1 90 ${FADE} ${f};end;end`,
    "in a group": `group 0.6;${B};glass 10 8 30 24 1 180 ${FADE} ${f};${A};end;end`, "in a clip": `clip 12 10 24 20 0;glass 6 6 40 30 1 180 ${FADE} ${f};${A};end;end`, "moved": `move 1 0 0 1 3 2;glass 6 6 40 30 1 180 ${FADE} ${f};${A};end;end`, "larger": `move 1.5 0 0 1.5 0 0;glass 4 2 30 26 1 180 ${FADE} ${f};${A};end;end`,
  }).map(([name, d]) => [`${name}, ${f}`, d])),
];

const random = (seed) => {
  let s = seed >>> 0;
  const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
  const pick = (a) => a[below(a.length)];
  // Opaque, translucent or clear.
  const color = () => `${below(256)},${below(256)},${below(256)},${pick([1, 1, 0.75, 0.4, 0.1, 0])}`;
  const thing = (even) => { const at = even ? [2 * below(12), 2 * below(10), 4 + 2 * below(12), 4 + 2 * below(9)] : [below(34) - 2, below(28) - 2, 6 + below(34), 6 + below(26)]; return pick([`fill ${at.join(" ")} ${color()} 0`, `fill ${at.join(" ")} ${color()} 0`, `run ${at.join(" ")} ${color()} ${color()}`, even ? `fill ${at.join(" ")} ${color()} 0` : `image ${at[0]} ${at[1]} 37 24 alpha`]); };
  const effect = () => pick([() => `blur ${(0.5 + below(116) / 10).toFixed(1)}`, () => `blur ${(0.5 + below(60) / 10).toFixed(1)} saturate ${pick([0.5, 1.5, 1.8])}`, () => `brightness ${pick([0.7, 1.2])}`, () => `grayscale ${pick([1, 0.4])}`])();
  const glass = (even) => {
    const at = even ? [2 * below(8), 2 * below(6), 12 + 2 * below(8), 10 + 2 * below(7)] : [below(24) - 6, below(20) - 6, 14 + below(40), 12 + below(32)];
    const colors = Array.from({ length: 2 + below(3) }, color).join("/"), inside = pick([0, 0, 1, 2]);
    const things = Array.from({ length: inside }, () => thing(even)), group = inside && !below(4);
    return [`glass ${at.join(" ")} ${pick([1, 1, 1, 0.8, 0.4])} ${pick([0, 90, 180, 270, below(360)])} ${colors} ${effect()}`, group && `group 0.${1 + below(9)}`, ...things, group && "end", "end"];
  };
  return Array.from({ length: 400 }, (_, i) => {
    const around = pick([null, null, () => [`mask ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} ${pick([0, 90, 180, below(360)])} ${color()} ${color()}`], () => [`mask ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} 90 ${color()} ${color()}`],
      () => [`group 0.${1 + below(9)}`], () => [`clip ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} 0`], () => [`move 1 0 0 1 ${below(12)} ${below(8)}`], () => [`move ${pick(["1.5 0 0 1.5", "2 0 0 2", "0.5 0 0 0.5"])} 0 0`]])?.() ?? [], even = /^move [^1]|^move 1\./.test(around[0] ?? "");
    const parts = [...Array.from({ length: below(3) }, () => thing(false)), ...around, ...Array.from({ length: below(3) }, () => thing(even)), ...Array.from({ length: 1 + below(3) }, () => glass(even)).flat(), below(3) ? null : thing(even), ...around.map(() => "end")];
    return [`random ${seed} ${i}`, parts.filter(Boolean).join(";")];
  });
};

const wanted = process.argv[2], cases = wanted ? random(Number(wanted)) : list();
const data = (type, file) => `url(data:${type};base64,${readFileSync(file).toString("base64")})`;
const picture = (name) => data("image/png", `${FOLDER}/noise-${name}.png`).slice(4, -1);
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const back = (v) => box(-v[0], -v[1], 0, 0, "");
const html = (drawing) => {
  // A clip, a mask or an element with both properties is two boxes, so that everything in it still counts from the corner of the page.
  const open = [];
  return drawing.split(";").map((part) => {
    const [kind, ...v] = part.split(" ");
    if (["group", "move"].includes(kind)) open.push("</div>");
    if (["clip", "mask", "glass"].includes(kind)) open.push("</div></div>");
    switch (kind) {
      case "fill": return box(...v.slice(0, 4), `background:rgba(${v[4]})`, "</div>");
      case "run": return box(...v.slice(0, 4), `background:linear-gradient(90deg,rgba(${v[4]}),rgba(${v[5]}))`, "</div>");
      case "image": return `<img src="${picture(v[4])}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px">`;
      case "group": return box(0, 0, 0, 0, `opacity:${v[0]}`);
      case "move": return box(0, 0, 0, 0, `transform-origin:0 0;transform:translate(${v[4]}px,${v[5]}px) scale(${v[0]},${v[3]})`);
      case "clip": return box(...v.slice(0, 4), "overflow:hidden", back(v));
      case "mask": return box(...v.slice(0, 4), `mask-image:linear-gradient(${v[4]}deg,rgba(${v[5]}),rgba(${v[6]}))`, back(v));
      case "glass": {
        const functions = v.slice(7).map((w, i, all) => (i % 2 ? "" : `${w}(${all[i + 1]}${w === "blur" ? "px" : ""})`)).join(" ");
        return box(...v.slice(0, 4), `opacity:${v[4]};mask-image:linear-gradient(${v[5]}deg,${v[6].split("/").map((c) => `rgba(${c})`)});${process.env.CONTROL ? "" : `backdrop-filter:${functions}`}`, back(v));
      }
      default: return open.pop();
    }
  }).join("");
};

const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, drawing]] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0;background:#0b1f24}div,img{position:absolute}</style><img src="${picture("even")}" style="left:4px;top:4px;width:48px;height:36px">${html(drawing)}`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  await page.close();
}
await browser.close();
mkdirSync(OUT, { recursive: true });
const name = `masked-backdrops${wanted ? `-${wanted}` : ""}`;
writeFileSync(`${OUT}/${name}.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/${name}.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
