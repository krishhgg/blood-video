// Records how Chromium draws elements with the colour functions of the CSS property `filter`.
//
//   OUT=folder node pkg/draw/testdata/capture_filters.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes filters.png with one case in each cell
// of 56 by 44 px, and filters.tsv with a name and what is drawn. Below everything lies noise-even.png at 4, 4, so that each
// pixel has another colour. The parts of a drawing are written as in capture_layers.mjs, with one more:
//
//   filter saturate 0.6 brightness 1.1    end
//   filter blur 3 drop-shadow 0,4,3,0,0,0,0.5    end    (x, y, deviation, and the colour)
//
// `node capture_filters.mjs blurs` records blurs.png and blurs.tsv, with the functions that read other pixels too.
// `node capture_filters.mjs SEED` records 400 random cases in place of the list. With BLUR=1 they have blurs and shadows too. With CONTROL=1 each
// function is `brightness 1`, which changes nothing: what differs then does not come from the filter. The stored files are from Linux x86-64.
//
// `node capture_filters.mjs masks` records masks.png and masks.tsv, elements with the CSS property `mask-image`:
//
//   mask 6 6 40 30 90 0,0,0,1 0,0,0,0    end            a box, and a linear gradient in it with its angle and two colours
//
// `MASKS=1 node capture_filters.mjs SEED` records 400 random ones.
//
// `node capture_filters.mjs letters` records letters.png and letters.tsv, texts with `background-clip: text`:
//
//   letters 3 6 50 31 20 90 200,40,90,0.5 - 0,0,255,1 0,170,0,1 255,0,0,1 Hago
//
// a box, the size of the text, the angle of the gradient behind it, the text's own colour, `background-position` in % of a background that is
// twice as wide as the box (`-` for one like the box), the colours of the gradient, and the text.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata";
const OUT = process.env.OUT ?? FOLDER;
const [WIDE, HIGH, COLUMNS] = [56, 44, 10];

const VALUES = ["brightness 0", "brightness 0.8", "brightness 1", "brightness 1.08", "brightness 2.5", "grayscale 0", "grayscale 0.4", "grayscale 1", "saturate 0", "saturate 0.6", "saturate 2",
  "saturate 0.6 brightness 1.1", "brightness 1.1 saturate 0.6", "saturate 3 grayscale 1", "brightness 3 brightness 0.3"];
const A = "fill 6 6 20 30 200,40,90,0.7 0";
const B = "fill 30 6 20 30 30,220,120,1 0";
const OVER = "fill 14 10 26 20 250,240,60,0.45 0";
const NOISE = "image 8 8 37 24 alpha";
const EVEN = "image 4 4 48 36 even";
const TURNED = "0.96 0.28 -0.28 0.96 6 -2";
const some = ["saturate 0.6 brightness 1.1", "grayscale 1"];
const both = (name, make) => some.map((f) => [`${name}, ${f}`, make(`filter ${f}`)]);

const list = () => [
  ...VALUES.flatMap((f) => [[`opaque image, ${f}`, `filter ${f};${EVEN};end`], [`image, ${f}`, `filter ${f};${NOISE};end`], [`two fills, ${f}`, `filter ${f};${A};${OVER};end`]]),
  // One thing in the group.
  ...Object.entries({ "fill": A, "opaque fill": B, "round fill": "fill 6 6 40 30 200,40,90,0.7 9", "ring": "ring 6 6 40 30 200,40,90,0.7 9 5", "run": "run 6 6 40 30 255,128,0,0.3 0,128,255,0.9", "opaque run": "run 6 6 40 30 255,128,0,1 0,128,255,1",
    "large image": "image 6 6 44 32 alpha", "small image": "image 8 8 30 20 alpha", "large opaque image": "image -4 -3 64 48 even", "stretched image": "image 5 5 42 31 even",
    "text": "text 6 28 20 200,40,90,1 Hago", "translucent text": "text 6 28 20 200,40,90,0.6 Hago", "text on a box": `${B};text 6 28 20 200,40,90,1 Hago`, "nothing": "clip 4 4 9 9 0;end" }).flatMap(([name, d]) => both(name, (f) => `${f};${d};end`)),
  // An opacity, another filter, a clip or a transform around it or in it.
  ...Object.entries({
    "opacity around, image": (f) => `group 0.6;${f};${NOISE};end;end`, "opacity around, two": (f) => `group 0.6;${f};${A};${OVER};end;end`, "opacity inside": (f) => `${f};group 0.6;${A};${OVER};end;end`,
    "opacity inside, image": (f) => `${f};group 0.6;${NOISE};end;end`, "opacity around, two filters": (f) => `group 0.6;${f};${A};end;${f};${OVER};end;end`,
    "filter in a filter": (f) => `${f};${A};filter brightness 0.5;${OVER};end;end`, "one filter in a filter": (f) => `${f};filter brightness 0.5;${NOISE};end;end`,
    "clip around": (f) => `clip 10 9 30 22 0;${f};${A};${OVER};end;end`, "clip inside": (f) => `${f};clip 10 9 30 22 0;${A};${OVER};end;end`,
    "round clip around": (f) => `clip 10 9 30 24 9;${f};${NOISE};${OVER};end;end`, "round clip inside": (f) => `${f};clip 10 9 30 24 9;${NOISE};${OVER};end;end`, "round clip around, one": (f) => `clip 10 9 30 24 9;${f};${NOISE};end;end`,
    "turned around, image": (f) => `move ${TURNED};${f};${NOISE};end;end`, "turned inside, image": (f) => `${f};move ${TURNED};${NOISE};end;end`, "turned around, two": (f) => `move ${TURNED};${f};${A};${OVER};end;end`,
    "scaled around, image": (f) => `move 1.3 0 0 1.3 -4 -3;${f};${NOISE};end;end`, "scaled around, two": (f) => `move 1.3 0 0 1.3 -4 -3;${f};${A};${OVER};end;end`, "scaled around, text": (f) => `move 1.3 0 0 1.3 -4 -3;${f};text 6 28 20 200,40,90,1 Hago;end;end`, "stretched around, two": (f) => `move 0.7 0 0 1.2 3 -3;${f};${A};${OVER};end;end`,
    "moved around, image": (f) => `move 1 0 0 1 0.3 0.4;${f};${NOISE};end;end`, "moved around, two": (f) => `move 1 0 0 1 0.3 0.4;${f};${A};${OVER};end;end`, "moved around, opaque image": (f) => `move 1 0 0 1 0.5 0;${f};${EVEN};end;end`, "moved around, text": (f) => `move 1 0 0 1 0.3 0.4;${f};text 6 28 20 200,40,90,1 Hago;end;end`,
  }).flatMap(([name, make]) => both(name, make)),
];

const BLURS = ["blur 0", "blur 0.6", "blur 1", "blur 2.4", "blur 7", "blur 40", "drop-shadow 0,0,0,0,0,0,1", "drop-shadow 5,5,0,0,0,0,1", "drop-shadow -3,2,0,255,61,46,0.8", "drop-shadow 0.6,3.3,0,0,0,0,1", "drop-shadow -0.4,-2.5,1,0,0,0,1",
  "drop-shadow 0,8,6,0,0,0,0.4", "drop-shadow 0,4,3,0,0,0,0.07 drop-shadow 0,2,2,0,0,0,0.06", "drop-shadow 5,5,0,0,0,0,1 drop-shadow 3,3,0,0,170,255,1", "drop-shadow 60,0,2,0,0,0,1", "grayscale 1 blur 2", "drop-shadow 0,3,2,0,170,255,1 saturate 0.3", "brightness 1.4 grayscale 0.5 drop-shadow 2,2,1,200,0,0,0.5 blur 1"];
const SMALL = "fill 16 12 20 14 200,40,90,1 0";
const blurred = ["blur 2.4", "drop-shadow 4,3,1.5,0,0,0,0.6"];
const blurs = () => [
  ...BLURS.flatMap((f) => [[`fill, ${f}`, `filter ${f};${SMALL};end`], [`image, ${f}`, `filter ${f};${NOISE};end`], [`two fills, ${f}`, `filter ${f};${A};${OVER};end`]]),
  ...Object.entries({
    "alone in an opacity": (f) => `group 0.6;${f};${SMALL};end;end`, "opacity around, two": (f) => `group 0.6;${f};${A};end;${f};${OVER};end;end`, "opacity inside": (f) => `${f};group 0.6;${A};${OVER};end;end`,
    "clip around": (f) => `clip 18 14 30 22 0;${f};${A};${OVER};end;end`, "clip inside": (f) => `${f};clip 18 14 16 12 0;${A};${OVER};end;end`, "round clip around": (f) => `clip 10 9 30 24 9;${f};${NOISE};end;end`, "clip between pixels inside": (f) => `move 1 0 0 1 0.3 0.4;${f};clip 18 14 16 12 0;${A};${OVER};end;end;end`,
    "blur in a blur": (f) => `${f};${A};filter blur 1.5;${OVER};end;end`, "filter in a blur": (f) => `${f};${A};filter grayscale 1;${OVER};end;end`, "blur in a filter": (f) => `filter grayscale 1;${f};${A};end;${OVER};end`,
    "outside on the left": (f) => `${f};fill -22 10 20 20 200,40,90,1 0;fill -5 25 7 9 0,90,200,1 0;end`, "outside on the right and below": (f) => `${f};fill 53 10 20 20 200,40,90,1 0;fill 20 45 9 9 0,90,200,1 0;end`, "outside of a clip": (f) => `clip 20 10 30 25 0;${f};fill 2 12 16 20 200,40,90,1 0;end;end`,
    "turned inside": (f) => `${f};move ${TURNED};${SMALL};end;end`, "moved": (f) => `move 1 0 0 1 0.3 0.4;${f};${NOISE};end;end`, "moved, two": (f) => `move 1 0 0 1 -0.7 0.5;${f};${A};${OVER};end;end`,
    "scaled": (f) => `move 1.3 0 0 1.3 -4 -3;${f};${SMALL};end;end`, "scaled, image": (f) => `move 1.3 0 0 1.3 -4 -3;${f};${NOISE};end;end`, "smaller": (f) => `move 0.7 0 0 0.7 4 3;${f};${NOISE};end;end`, "stretched": (f) => `move 0.7 0 0 1.2 3 -3;${f};${A};${OVER};end;end`, "without a size": (f) => `move 0 0 0 0 20 20;${f};${SMALL};end;end`,
    "text": (f) => `${f};text 6 28 20 200,40,90,1 Hago;end`, "round fill": (f) => `${f};fill 12 10 28 20 200,40,90,1 7;end`,
  }).flatMap(([name, make]) => blurred.map((f) => [`${name}, ${f}`, make(`filter ${f}`)])),
];

const FADE = "0,0,0,1 0,0,0,0";
const masks = () => [
  ...Object.entries({ "fill": A, "opaque fill": B, "two fills": `${A};${OVER}`, "image": NOISE, "opaque image": EVEN, "round fill": "fill 6 6 40 30 200,40,90,0.7 9", "run": "run 6 6 40 30 255,128,0,0.3 0,128,255,0.9", "stretched image": "image 5 5 42 31 even", "text": "text 6 28 20 200,40,90,1 Hago" })
    .flatMap(([name, d]) => Object.entries({ "down": `180 ${FADE}`, "right": `90 ${FADE}`, "partly clear": "0 0,0,0,0.2 0,0,0,0.9", "slanted": `120 ${FADE}`, "coloured": "90 255,0,0,1 0,255,0,0.3", "one alpha": "90 0,0,0,0.5 0,0,0,0.5", "opaque": "90 0,0,0,1 255,255,255,1", "clear": "90 0,0,0,0 0,0,0,0" }).map(([kind, m]) => [`${name}, ${kind}`, `mask 6 6 40 30 ${m};${d};end`])),
  ...Object.entries({
    "opacity around": (m) => `group 0.6;${m};${NOISE};end;end`, "opacity inside": (m) => `${m};group 0.6;${A};${OVER};end;end`,
    "filter inside": (m) => `${m};filter grayscale 1;${NOISE};end;end`, "filter around": (m) => `filter grayscale 1;${m};${NOISE};end;end`,
    "mask in a mask": (m) => `${m};mask 10 4 30 34 90 ${FADE};${NOISE};end;end`, "two beside each other": (m) => `group 0.6;${m};${A};end;${m};${OVER};end;end`,
    "clip around": (m) => `clip 10 9 30 22 0;${m};${A};${OVER};end;end`, "clip inside": (m) => `${m};clip 10 9 30 22 0;${A};${OVER};end;end`, "round clip around": (m) => `clip 10 9 30 24 9;${m};${NOISE};end;end`, "round clip inside": (m) => `${m};clip 10 9 30 24 9;${NOISE};end;end`,
    "moved": (m) => `move 1 0 0 1 0.3 0.4;${m};${NOISE};end;end`, "scaled": (m) => `move 1.3 0 0 1.3 -4 -3;${m};${NOISE};end;end`, "stretched": (m) => `move 0.7 0 0 1.2 3 -3;${m};${A};${OVER};end;end`, "turned": (m) => `move ${TURNED};${m};${NOISE};end;end`,
    // Chromium cuts each of the two at the edge, so the lower one shows through there.
    "overlap at the edges": (m) => `move 1.3 0 0 1.5 -4 -3;${m};fill 2 2 36 30 200,40,90,1 0;fill 10 4 40 36 40,90,200,1 0;end;end`,
    "moved inside": (m) => `${m};move 1 0 0 1 0.3 0.4;${NOISE};end;end`, "turned inside": (m) => `${m};move ${TURNED};${NOISE};end;end`,
  }).flatMap(([name, make]) => [[`${name}, down`, make(`mask 6 6 40 30 180 ${FADE}`)], [`${name}, right`, make(`mask 12 10 30 21 90 ${FADE}`)]]),
];

const THREE = "0,0,255,1 0,170,0,1 255,0,0,1", CLEAR = "0,0,0,0";
const letters = () => [
  // The same letters without a background behind them, to compare with.
  ["black text by itself", "text 3 27 20 0,0,0,1 Hago"],
  ...Object.entries({ "three colours": THREE, "two colours": "255,240,120,1 200,40,90,1", "partly clear": "255,255,255,1 255,255,255,0.1", "one colour": "255,255,255,1 255,255,255,1", "dark": "11,31,36,1 0,0,0,1" })
    .flatMap(([name, colors]) => [90, 180, 135].flatMap((angle) => [12, 20].map((size) => [`${name}, ${angle} degrees, ${size} px`, `letters 3 6 50 31 ${size} ${angle} ${CLEAR} - ${colors} Hago`]))),
  ...["200,40,90,0.5", "255,255,255,0.2", "0,0,0,1"].map((color) => [`text in ${color} over it`, `letters 3 6 50 31 20 90 ${color} - ${THREE} Hago`]),
  ...[0, 25, 33.3, 50, 71.7, 100].map((at) => [`background at ${at}%`, `letters 3 6 50 31 20 90 ${CLEAR} ${at} ${THREE} Hago`]),
  ...Object.entries({
    "in a group": "group 0.6", "in a filter": "filter saturate 0.5", "in a blur": "filter blur 2", "in a clip": "clip 12 10 24 20 0", "in a mask": `mask 6 6 40 30 90 ${FADE}`,
    "moved": "move 1 0 0 1 0.3 0.4", "larger": "move 1.3 0 0 1.3 -4 -3", "smaller": "move 0.8 0 0 0.8 5 4", "stretched": "move 0.7 0 0 1.2 3 -3", "turned": `move ${TURNED}`,
  }).map(([name, around]) => [name, `${around};letters 3 6 50 31 20 90 ${CLEAR} - ${THREE} Hago;end`]),
  ["the box cuts the letters", `letters 8 6 30 14 20 90 ${CLEAR} - ${THREE} Hago`], ["the box cuts the letters, moved", `move 1 0 0 1 0.3 0.4;letters 8 6 30 14 20 90 ${CLEAR} - ${THREE} Hago;end`],
];

// Random drawings, to check a rule that is finished.
const random = (seed) => {
  let s = seed >>> 0;
  const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
  const pick = (a) => a[below(a.length)];
  const color = () => `${below(256)},${below(256)},${below(256)},${pick([1, 1, 0.75, 0.4, 0.1])}`;
  const part = (from, to) => +(from + below(1001) / 1000 * (to - from)).toFixed(1);
  const value = () => {
    const kind = pick(process.env.BLUR ? ["brightness", "grayscale", "saturate", "blur", "drop-shadow", "drop-shadow"] : ["brightness", "grayscale", "saturate"]);
    if (kind === "blur") return `blur ${part(0, 6)}`;
    // Always with a blur, because a scale could else move it by a part of a pixel.
    if (kind === "drop-shadow") return `drop-shadow ${part(-8, 8)},${part(-8, 8)},${part(1, 6)},${color()}`;
    return `${kind} ${(below(101) / (kind === "grayscale" ? 100 : 40)).toFixed(3).replace(/\.?0+$/, "")}`;
  };
  const thing = () => { const [x, y, w, h] = [below(30), below(24), 6 + below(30), 6 + below(24)]; return pick([`fill ${x} ${y} ${w} ${h} ${color()} 0`, `run ${x} ${y} ${w} ${h} ${color()} ${color()}`, `image ${x} ${y} 37 24 alpha`, `image ${x - 9} ${y - 9} ${w + 12} ${h + 12} even`, `fill ${x} ${y} ${w} ${h} ${color()} ${below(6)}`, `text ${x} ${y + 14} 20 ${color()} Hago`]); };
  // With MASKS=1 there is a mask in place of a filter. The control is a clip with the same box around a group.
  const mask = () => { const at = `${below(16)} ${below(12)} ${20 + below(26)} ${16 + below(20)}`, look = `${pick([0, 90, 180, 270, below(360)])} ${color()} ${color()}`; return process.env.CONTROL ? [`clip ${at} 0`, "group 0.5"] : [`mask ${at} ${look}`]; };
  const around = () => pick([null, null, () => `clip ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} 0`, () => `group 0.${1 + below(9)}`, () => `move 1 0 0 1 ${below(12)} ${below(8)}`, () => `move 1.${below(6)} 0 0 1.${below(6)} -4 -3`]);
  return Array.from({ length: 400 }, (_, i) => {
    const [outer, inner] = [around(), around()], plain = process.env.CONTROL;
    const things = Array.from({ length: 1 + below(3) }, thing);
    const effect = process.env.MASKS ? mask() : [`filter ${Array.from({ length: 1 + below(3) }, value).map((v) => (plain ? "brightness 1" : v)).join(" ")}`];
    const parts = [outer?.(), ...effect, inner?.(), ...things, inner && "end", ...effect.map(() => "end"), outer && "end"];
    return [`random ${seed} ${i}`, parts.filter(Boolean).join(";")];
  });
};
const wanted = process.argv[2];
const cases = !wanted ? list() : wanted === "blurs" ? blurs() : wanted === "masks" ? masks() : wanted === "letters" ? letters() : random(Number(wanted));

const data = (type, file) => `url(data:${type};base64,${readFileSync(file).toString("base64")})`;
const picture = (name) => data("image/png", `${FOLDER}/noise-${name}.png`).slice(4, -1);
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const values = (name, value) => {
  if (name === "blur") return `${value}px`;
  if (name !== "drop-shadow") return value;
  const v = value.split(",");
  return `${v[0]}px ${v[1]}px ${v[2]}px rgba(${v.slice(3)})`;
};
const html = (drawing) => drawing.split(";").map((part) => {
  const [kind, ...v] = part.split(" ");
  switch (kind) {
    case "fill": return box(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
    case "ring": return box(...v.slice(0, 4), `box-sizing:border-box;border:${v[6]}px solid rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
    case "run": return box(...v.slice(0, 4), `background:linear-gradient(90deg,rgba(${v[4]}),rgba(${v[5]}))`, "</div>");
    case "image": return `<img src="${picture(v[4])}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px">`;
    // The line is as high as Poppins needs, so that the baseline is where the file says.
    case "text": return box(v[0], v[1] - v[2] * 1.05, 0, 0, `font:${v[2]}px/1.4 Poppins;color:rgba(${v[3]})`, `${v[4]}</div>`);
    // Its first baseline is 1.05 times the size below its upper edge, as for "text".
    case "letters": return box(...v.slice(0, 4), `font:${v[4]}px/1.4 Poppins;background:linear-gradient(${v[5]}deg,${v.slice(8, -1).map((c) => `rgba(${c})`)})${v[7] === "-" ? "" : ` ${v[7]}% 0/200% 100%`};background-clip:text;color:rgba(${v[6]})`, `${v.at(-1)}</div>`);
    case "group": return box(0, 0, 0, 0, `opacity:${v[0]}`);
    case "filter": return box(0, 0, 0, 0, `filter:${v.map((w, i) => (i % 2 ? "" : `${w}(${values(w, v[i + 1])})`)).join(" ")}`);
    case "move": return box(0, 0, 0, 0, `transform-origin:0 0;transform:matrix(${v})`);
    // Inside, everything still counts from the corner of the page. A clip or a mask is two boxes, so its end closes two.
    case "mask": return box(...v.slice(0, 4), `mask-image:linear-gradient(${v[4]}deg,rgba(${v[5]}),rgba(${v[6]}))`, box(-v[0], -v[1], 0, 0, ""));
    case "clip": return box(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`, box(-v[0], -v[1], 0, 0, ""));
    default: return "</div>";
  }
}).join("");
const close = (drawing) => {
  const open = [];
  return drawing.split(";").flatMap((part) => {
    const kind = part.split(" ")[0];
    if (["group", "filter", "move", "clip", "mask"].includes(kind)) open.push(kind);
    return kind === "end" && ["clip", "mask"].includes(open.pop()) ? ["end", "end"] : [part];
  }).join(";");
};

const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, drawing]] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  await page.setContent(`<style>@font-face{font-family:Poppins;src:${data("font/ttf", "fixtures/fonts/poppins/Poppins-Regular.ttf")}}body{margin:0;background:#0b1f24}div,img{position:absolute;white-space:pre}</style><img src="${picture("even")}" style="left:4px;top:4px">${html(close(drawing))}`);
  await page.evaluate(async () => { await document.fonts.load("20px Poppins"); await document.fonts.ready; await Promise.all([...document.images].map((image) => image.decode())); });
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  await page.close();
}
await browser.close();
mkdirSync(OUT, { recursive: true });
const name = !wanted ? "filters" : ["blurs", "masks", "letters"].includes(wanted) ? wanted : `${process.env.MASKS ? "masks" : "filters"}-${wanted}`;
writeFileSync(`${OUT}/${name}.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/${name}.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
