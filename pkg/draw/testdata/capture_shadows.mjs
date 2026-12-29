// Records how Chromium draws box shadows.
//
//   node pkg/draw/testdata/capture_shadows.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes shadows.png with one
// case in each cell of 160 by 120 px, and shadows.tsv with a name and what is drawn. The parts of a drawing
// are separated by `;`:
//
//   shadow x y w h color radius dx dy blur spread [background]    fill x y w h color radius
//   group opacity    move a b c d e f    clip x y w h radius    end
//
// A radius is one number, or four with commas, or x/y for ellipses. The background is the colour of the box, or
// `text` for a white one that is cut off to a text that is not there: then the shadow under the box can be seen.
// The random cases were recorded after the rules in docs/contracts/display-list.md were written down. No case
// has a text. The stored files are from Linux x86-64.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata";
const [WIDE, HIGH, COLUMNS] = [160, 120, 12];

const INK = "18,40,46,1";
const RED = "200,40,90,0.55";
// Only the shadow is in the picture: its box is far away on the left.
const alone = (x, y, w, h, r, blur, spread = 0, color = INK) => `shadow ${x - 1000} ${y} ${w} ${h} ${color} ${r} 1000 0 ${blur} ${spread}`;
const moved = (x, y, drawing) => `move 1 0 0 1 ${x} ${y};${drawing};end`;
const turned = (degrees, drawing, sx = 1, sy = sx) => {
  const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  return `move ${[c * sx, s * sx, -s * sy, c * sy, 80, 60].map((v) => +v.toFixed(6)).join(" ")};${drawing};end`;
};
const both = [["whole", 0], ["between", 0.3]];
const cases = [
  // The limit of a large square shape, with an even and an odd N, for both directions.
  ...[6, 6.3].flatMap((blur) => both.flatMap(([name, by]) => [18, 19, 20, 21].flatMap((n) => [
    [`limit, blur ${blur}, width ${n}, ${name}`, moved(by, 0, alone(50, 30, n, 60, 0, blur))],
    [`limit, blur ${blur}, height ${n}, ${name}`, moved(0, by, alone(40, 40, 70, n, 0, blur))],
  ]))),
  // The middle of a large one, and how its sides are rounded.
  ...[2.3, 3, 7, 11.4].flatMap((blur) => [[`odd, blur ${blur}, one way`, moved(0.3, 0, alone(40, 30, 80, 60, 0, blur))], [`odd, blur ${blur}, both ways`, moved(0.6, 0.6, alone(40, 30, 80, 60, 0, blur))]]),
  ...[[0.4, 60.3], [0.4, 60.7], [0.5, 60.5], [0, 60.4], [0.001, 60]].map(([by, w]) => [`moved by ${by}, width ${w}`, `move ${w / 60} 0 0 1 ${80 + by} 60;${alone(-30, -30, 60, 60, 0, 11.4)};end`]),
  // The limits of the weights of a small blur, and the change to averages.
  ...[0.66, 0.67, 1.15, 1.16, 2.09, 2.11, 3.07, 3.08, 3.99, 4].map((blur) => [`weights, blur ${blur}`, `${alone(20, 20, 3, 60, 0, blur)};${alone(50, 30, 3, 3, 0, blur)};${alone(80, 30, 60, 1, 0, blur)}`]),
  ...[8, 9, 10, 11, 12, 13, 19, 30].map((blur) => [`averages, blur ${blur}`, `${alone(60, 50, 9, 14, 0, blur)}`]),
  // Whether there is room for the blur between round corners.
  ...[[36, 60, 10], [38, 60, 10], [60, 36, 10], [60, 38, 10], [44, 60, "4,16,3,8"], [46, 60, "4,16,3,8"], [60, 40, "4,16,3,8"], [60, 42, "4,16,3,8"]].map(([w, h, r]) => [`room, ${w} by ${h}, radius ${r}`, moved(0.3, 0.3, alone(50, 30, w, h, r, 6))]),
  ...[0.6, 0.7].map((blur) => [`room, blur ${blur}`, moved(0.3, 0.3, alone(50, 30, 50, 50, 10, blur))]),
  // Spread.
  ...[[10, 0], [10, 3], [10, 12], [-6, 4], [-6, 14], [-6, 0], [10, "0,3,12,20"]].map(([spread, r]) => [`spread ${spread}, radius ${r}`, alone(50, 35, 60, 50, r, 5, spread)]),
  ["spread that leaves nothing", alone(50, 35, 60, 50, 0, 5, -25)], ["spread that leaves a line", alone(50, 35, 60, 50, 0, 5, -24.5)],
  // The cut along the box.
  ["cut", `shadow 40 30 70 50 ${INK} 0 5 7 12 0`], ["cut between pixels", moved(0.5, 0.4, `shadow 40 30 70 50 ${INK} 0 5 7 12 0`)], ["cut, round", `shadow 40 30 70 50 ${INK} 14 5 7 12 0`],
  ["cut, turned", turned(7, `shadow -35 -25 70 50 ${INK} 0 5 7 12 0`)], ["cut, turned and round", turned(7, `shadow -35 -25 70 50 ${INK} 14 5 7 12 0`)],
  ["no blur", `shadow 40 30 70 50 ${INK} 0 5 7 0 0`], ["no blur between pixels", moved(0.3, 0.3, `shadow 40 30 70 50 ${INK} 0 5 7 0 0`)], ["no blur, turned", turned(7, `shadow -35 -25 70 50 ${INK} 0 5 7 0 3`)],
  // Transforms.
  ["scaled up", turned(0, alone(-20, -15, 40, 30, 0, 8), 1.5)], ["scaled down", turned(0, alone(-80, -60, 160, 120, 0, 24), 0.5)], ["turned by 90", turned(90, alone(-30, -40, 60, 80, 0, 9))], ["turned by 30", turned(30, alone(-30, -20, 60, 40, 0, 9))],
  // The largest blur, and shapes outside of the picture.
  ["blur 256", alone(60, 50, 2600, 2600, 0, 256)], ["blur 300", alone(60, 50, 2600, 2600, 0, 300)],
  ["from the left", alone(-60, 20, 50, 60, 0, 30)], ["from below", alone(30, 125, 60, 50, 9, 30)],
  // Groups. A shadow always needs a layer.
  ...[0.35, 0.8].flatMap((o) => [
    ["shadow", `shadow 40 30 70 50 ${RED} 0 5 7 12 0`], ["shadow and its box", `shadow 40 30 70 50 ${RED} 0 5 7 12 0;fill 40 30 70 50 30,220,120,0.7 0`],
    ["fill and clear shadow", "fill 6 6 20 30 200,40,90,0.7 0;shadow 40 30 70 50 9,9,9,0 0 5 7 12 0"], ["fill and hidden shadow", `fill 6 6 20 30 200,40,90,0.7 0;shadow 40 30 70 50 ${INK} 0 0 0 0 0`],
    ["fill and shadow outside", `fill 6 6 20 30 200,40,90,0.7 0;shadow 240 30 70 50 ${INK} 0 5 7 12 0`],
  ].map(([name, drawing]) => [`${name}, ${o}`, `group ${o};${drawing};end`])),
  ["clip", `clip 50 40 40 60 0;shadow 40 30 70 30 ${RED} 0 5 7 12 0;end`], ["two shadows", `shadow 40 30 70 50 ${RED} 0 0 18 40 0;shadow 40 30 70 50 ${RED} 0 0 2 4 0`],
  // A spread that is larger than the radius. A corner that takes half of the box stays round.
  ...Object.entries({ "circle 24": [24, 24, 12, 60], "circle 16": [16, 16, 8, 28], "circle 40": [40, 40, 20, 21], pill: [50, 14, 7, 30], "upright pill": [12, 44, 6, 30], "almost round": [30, 30, 12, 40], "half round": [40, 40, 10, 30], "slightly round": [60, 40, 3, 25], unequal: [40, 30, "2,6,14,20", 30], "one round corner": [30, 30, "0,30,0,0", 30], ellipse: [50, 26, "25/13", 30], "flat corners": [50, 40, "20/4", 24], "small ellipses": [50, 40, "5/12", 9] })
    .flatMap(([name, [w, h, r, spread]]) => [0, 8, 30].map((blur) => [`spread ${spread} of ${name}, blur ${blur}`, alone(80 - w / 2, 60 - h / 2, w, h, r, blur, spread)])),
  // Under an opaque box.
  ...[0, 6, "0.5,3,10,1", "35/25"].flatMap((r) => Object.entries({ whole: [0, 1], between: [0, 1, 1, 80.3, 60.4], half: [0, 0.5], double: [0, 1.7], uneven: [0, 1.5, 0.7], quarter: [90, 1], turned: [25, 1] }).map(([name, [degrees, sx, sy = sx, x = 80, y = 60]]) => [`under a box, ${name}, radius ${r}`, turned(degrees, `shadow -35 -25 70 50 ${INK} ${r} 0 0 0 20 text`, sx, sy).replace(" 80 60;", ` ${x} ${y};`)])),
  ...[1, 2, 3, 4].flatMap((w) => [0, 1].map((r) => [`under a box, ${w} px wide, radius ${r}`, moved(0.3, 0.4, `shadow 70 40 ${w} 40 ${INK} ${r} 0 0 0 20 text`)])),
  ...[["blur", "0 5 7 12 0"], ["round, blur", "12 5 7 12 2"], ["negative spread", "12 5 7 6 -3"]].map(([name, rest]) => [`under a box, ${name}`, moved(0.3, 0.4, `shadow 40 30 70 50 ${RED} ${rest} text`)]),
  ...["250,250,250,1", "250,250,250,0.999", "250,250,250,0.998", "250,250,250,0"].flatMap((c) => [0, 9].map((r) => [`box ${c}, radius ${r}`, moved(0.3, 0.4, `shadow 40 30 70 50 ${INK} ${r} 0 4 12 0 ${c}`)])),
];

let state = 3;
const random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (low, high, digits = 0) => +(low + random() * (high - low)).toFixed(digits);
const one = (...list) => list[Math.floor(random() * list.length)];
for (let i = 0; i < 100; i += 1) {
  const [w, h] = [between(8, 90), between(8, 70)];
  const r = one(0, 0, between(1, 12), between(1, 40), between(1, 20, 1), [1, 2, 3, 4].map(() => between(0, 20)).join(","));
  const blur = one(0, between(0.5, 3, 1), between(0.5, 4, 2), between(4, 12), between(4, 20, 1), between(12, 30), between(20, 50));
  const color = `${between(0, 255)},${between(0, 255)},${between(0, 255)},${between(0.1, 1, 2)}`;
  const shadow = `shadow ${-Math.floor(w / 2)} ${-Math.floor(h / 2)} ${w} ${h} ${color} ${r} ${between(-12, 12)} ${between(-12, 12)} ${blur} ${one(0, 0, 0, between(-6, 10))}`;
  const place = one("whole", "whole", "between", "scaled", "uneven", "turned", "turned", "quarter", "skewed");
  const drawing = {
    whole: () => moved(80, 60, shadow), between: () => moved(between(79, 81, 2), between(59, 61, 2), shadow), scaled: () => turned(0, shadow, between(0.4, 1.4, 2)), uneven: () => turned(0, shadow, between(0.5, 1.4, 2), between(0.5, 1.4, 2)),
    turned: () => turned(between(-60, 60, 1), shadow, one(1, 1, between(0.5, 1.3, 2))), quarter: () => turned(one(90, 180, 270), shadow), skewed: () => `move 1 ${between(-0.3, 0.3, 2)} ${between(-0.5, 0.5, 2)} 1 80 60;${shadow};end`,
  }[place]();
  cases.push([`random ${i}, ${place}`, drawing]);
}

for (let i = 0; i < 50; i += 1) {
  const [w, h] = [between(8, 90), between(8, 70)];
  const r = one(0, between(1, 12), between(1, 20, 1), Math.min(w, h) / 2, [1, 2, 3, 4].map(() => between(0, 20)).join(","));
  const shadow = `shadow ${-Math.floor(w / 2)} ${-Math.floor(h / 2)} ${w} ${h} 18,40,46,${between(0.3, 1, 2)} ${r} ${between(-8, 8)} ${between(-8, 8)} ${one(0, between(1, 6, 1), between(6, 30))} ${one(0, 0, between(-4, 30))} ${between(0, 255)},${between(0, 255)},${between(0, 255)},1`;
  cases.push([`random card ${i}`, one(() => moved(between(79, 81, 2), between(59, 61, 2), shadow), () => turned(0, shadow, between(0.5, 1.4, 2)), () => turned(between(-60, 60, 1), shadow))()]);
}

const lengths = (r) => String(r).split(",").map((v) => `${v}px`).join(" ");
const radius = (r) => String(r).split("/").map(lengths).join(" / ");
const ground = (color) => (color === undefined ? "" : color === "text" ? ";background:#fff;background-clip:text" : `;background:rgba(${color})`);
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const html = (drawing) => drawing.split(";").map((part) => {
  const [kind, ...v] = part.split(" ");
  switch (kind) {
    case "shadow": return box(...v.slice(0, 4), `border-radius:${radius(v[5])};box-shadow:${v[6]}px ${v[7]}px ${v[8]}px ${v[9]}px rgba(${v[4]})${ground(v[10])}`, "</div>");
    case "fill": return box(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${radius(v[5])}`, "</div>");
    case "group": return box(0, 0, 0, 0, `opacity:${v[0]}`);
    case "move": return box(0, 0, 0, 0, `transform-origin:0 0;transform:matrix(${v})`);
    // The second box moves what is inside back to where it was.
    case "clip": return `${box(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`)}${box(-v[0], -v[1], 0, 0, "")}`;
    default: return "</div>";
  }
}).join("");

// A clip is two boxes, so its end closes two.
const close = (drawing) => {
  const open = [];
  return drawing.split(";").flatMap((part) => {
    const kind = part.split(" ")[0];
    if (["group", "move", "clip"].includes(kind)) open.push(kind);
    return kind === "end" && open.pop() === "clip" ? ["end", "end"] : [part];
  }).join(";");
};

const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
sheet.data.fill(255);
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, drawing]] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0;background:#f6f1e7;overflow:hidden}div{position:absolute}</style>${html(close(drawing))}`);
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  await page.close();
}
writeFileSync(`${FOLDER}/shadows.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${FOLDER}/shadows.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
process.exit();
