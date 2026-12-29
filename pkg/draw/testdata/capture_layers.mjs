// Records how Chromium draws groups with an opacity.
//
//   node pkg/draw/testdata/capture_layers.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes layers.png with one
// case in each cell of 56 by 44 px, and layers.tsv with a name and what is drawn. Below everything lies
// noise-even.png at 4, 4, so that each pixel has another colour. The parts of a drawing are separated by `;`:
//
//   fill x y w h color radius    ring x y w h color radius border    run x y w h color color
//   image x y w h name           text x y size color word
//   crop x y w h x y w h name    the second four numbers are the part of the image
//   group opacity    move a b c d e f    clip x y w h radius    end
//
// The stored files are from Linux x86-64.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata";
const [WIDE, HIGH, COLUMNS] = [56, 44, 10];

const A = "fill 6 6 20 30 200,40,90,0.7 0";
const B = "fill 30 6 20 30 30,220,120,1 0";
const OVER = "fill 14 10 26 20 250,240,60,0.45 0";
const NOISE = "image 8 8 37 24 alpha";
const TWO = `group 0.6;${NOISE};${OVER};end`;
const TURNED = "0.96 0.28 -0.28 0.96 6 -2";
const cases = [
  // One thing in the group.
  ["fill", A], ["opaque fill", B], ["round fill", "fill 6 6 40 30 200,40,90,0.7 9"], ["ring", "ring 6 6 40 30 200,40,90,0.7 9 5"],
  ["image", NOISE], ["opaque image", "image 6 6 40 30 even"], ["large image", "image 6 6 44 32 alpha"], ["small image", "image 8 8 30 20 alpha"], ["half image", "image 8 8 24 18 even"], ["translucent half image", "image 8 8 19 12 alpha"],
  // Two, apart and on top of each other.
  ["two fills", `${A};${B}`], ["fill over fill", `${A};${OVER}`], ["fill over image", `${NOISE};${OVER}`], ["image over fill", `${B};${NOISE}`], ["two images", `${NOISE};image 6 20 37 24 alpha`],
  // Things that cannot be seen.
  ["fill and clear fill", `${A};fill 10 10 9 9 9,9,9,0 0`], ["fill and an empty one", `${A};fill 10 10 0 9 9,9,9,1 0`],
  ["fill and clear ring", `${A};ring 10 10 9 9 9,9,9,0 2 2`], ["fill and clear letters", `${A};text 6 28 20 9,9,9,0 Hago`], ["fill and hidden group", `${A};group 0;${OVER};end`], ["fill and empty group", `${A};group 0.5;end`],
  ["clear fill", "fill 10 10 9 9 9,9,9,0 0"],
  // One thing with something around it.
  ["moved fill", `move 1 0 0 1 3 2;${A};end`], ["clipped fill", `clip 8 8 30 20 0;${A};end`], ["fill in a round clip", `clip 8 8 30 24 8;${A};end`], ["fill in a group", `group 0.6;${A};end`],
  ["image in a group", `group 0.6;${NOISE};end`], ["two in a group", `group 0.6;${A};${OVER};end`], ["two in a group and one more", `group 0.6;${A};${OVER};end;${B}`], ["three deep", `group 0.6;group 0.8;${A};${OVER};end;${B};end;fill 8 28 40 9 0,90,250,0.5 0`],
  // Text always needs a layer.
  ["text", "text 6 28 20 200,40,90,1 Hago"], ["translucent text", "text 6 28 20 200,40,90,0.6 Hago"], ["text on a box", `${B};text 6 28 20 200,40,90,1 Hago`],
].flatMap(([name, drawing]) => [0.35, 0.8].map((o) => [`${name}, ${o}`, `group ${o};${drawing};end`]));
cases.push(
  ["opacity 0.999, one", `group 0.999;${A};end`], ["opacity 0.999, two", `group 0.999;${NOISE};${OVER};end`], ["opacity 1", `group 1;${A};${OVER};end`],
  ["opacity 1 around one", `group 0.5;group 1;${A};end;end`], ["opacity 0.0019", `group 0.0019;${B};${OVER};end`], ["opacity 0.002", `group 0.002;${B};${OVER};end`], ["opacity 0", `group 0;${B};${OVER};end`],
  // What is around the group.
  ["turned group, one fill", `move ${TURNED};group 0.6;${A};end;end`], ["turned group, two", `move ${TURNED};group 0.6;${A};${OVER};end;end`], ["turned group, image", `move ${TURNED};group 0.6;${NOISE};end;end`], ["turned group, ring", `move ${TURNED};group 0.6;ring 10 6 30 26 200,40,90,0.7 9 5;end;end`],
  ["clip around, one", `clip 10 9 30 22 0;group 0.6;${A};end;end`], ["clip around, two", `clip 10 9 30 22 0;group 0.6;${A};${OVER};end;end`],
  ["round clip around, one", `clip 10 9 30 24 9;group 0.6;${A};end;end`], ["round clip around, two", `clip 10 9 30 24 9;group 0.6;${NOISE};${OVER};end;end`], 
  // Whether a group is visible depends on the clips around it, also outside of the page.
  ...["42 10 9 9", "56 10 9 9", "-20 10 9 9", "10 38 9 9"].flatMap((at) => [["page", "0 0 56 44 0"], ["clip", "0 0 40 38 0"], ["round clip", "0 0 43 38 4"]].map(([name, clip]) => [`one more at ${at} in a ${name}`, `clip ${clip};group 0.35;${A};fill ${at} 9,9,9,1 0;end;end`])),
  // Round clips and those on parts of pixels, near the group and away from it.
  ...["10 1 30 42 4", "1 10 54 20 4", "6 6 41 28 4", "4 4 45 32 4", "4 3 45 34 4", "1 1 54 42 4"].flatMap((clip) => [[`round clip ${clip}, two`, `clip ${clip};${TWO};end`], [`round clip ${clip}, image`, `clip ${clip};group 0.6;${NOISE};end;end`]]),
  ...["2 1 50 42 0", "7 1 38 42 0", "10 1 30 42 0"].map((clip) => [`half a pixel to the right, clip ${clip}`, `move 1 0 0 1 0.5 0;clip ${clip};move 1 0 0 1 -0.5 0;${TWO};end;end;end`]),
  ["half a pixel to the right, group in a group", `move 1 0 0 1 0.5 0;clip 10 1 30 42 0;move 1 0 0 1 -0.5 0;group 0.6;${NOISE};group 0.5;${A};${OVER};end;end;end;end;end`],
  ["half a pixel down", `move 1 0 0 1 0 0.5;clip 1 10 54 18 0;move 1 0 0 1 0 -0.5;${TWO};end;end;end`],
  ["round clip far around, clip inside", `clip 1 1 54 42 4;clip 10 9 30 22 0;${TWO};end;end`], ["round clip far around, clip to the sides", `clip 1 1 54 42 4;clip 10 1 30 42 0;${TWO};end;end`],
  // Images under other transforms.
  ...Object.entries({ "moved": "1 0 0 1 3 2", "moved by a part": "1 0 0 1 0.3 0.4", "mirrored": "-1 0 0 1 54 0", "half a turn": "-1 0 0 -1 54 44" }).map(([name, m]) => [`image ${name}`, `move ${m};group 0.6;${NOISE};end;end`]),
  ["fill moved by a part", `move 1 0 0 1 0.3 0.4;group 0.6;${A};end;end`], ["two moved by a part", `move 1 0 0 1 0.3 0.4;${TWO};end`],
  ["turned image in a round clip", `clip 10 9 30 24 9;move ${TURNED};group 0.6;${NOISE};end;end;end`],
  ["round clip around two groups", `clip 10 9 30 24 9;group 0.6;${NOISE};group 0.5;${A};${OVER};end;end;end`], ["group in a clip in a group", `group 0.6;${B};clip 10 9 30 24 9;group 0.5;${NOISE};${OVER};end;end;end`],
  // Without a group, to tell what comes from the text.
  ["only text", "text 6 28 20 200,40,90,1 Hago"], ["only translucent text", "text 6 28 20 200,40,90,0.6 Hago"],
  ["run", "group 0.6;run 6 6 40 30 255,128,0,1 0,128,255,1;end"], ["translucent run", "group 0.6;run 6 6 40 30 255,128,0,0.3 0,128,255,0.9;end"], ["run and fill", `group 0.6;run 6 6 40 30 255,128,0,1 0,128,255,1;${OVER};end`],
);

// Parts of images in their own size that end inside of a pixel. Layout would move their sides to whole pixels,
// so they are drawn 8 times larger under a scale of 1/8. This gives a group a layer if it is inside, and not around it.
const EIGHTH = "move 0.125 0 0 0.125 0 0";
for (const name of ["alpha", "even"]) {
  for (const at of ["8 8 10.5 10 0 0", "8 8 10.125 10 0 0", "8 8 10.875 10 0 0", "8 8 20 9.5 0 0", "8.5 8 20 12 0.5 0", "8 8.25 20 12 0 0.25", "8.25 8.5 20.5 13.75 1.25 2.5", "8 8 0.5 20 3 0", "8 8 20 0.25 3 0", "8.25 8 0.5 20 3.25 0", "8 8 20 12 3 4"]) {
    const [x, y, w, h, left, top] = at.split(" ").map(Number);
    const crop = `crop ${x * 8} ${y * 8} ${w * 8} ${h * 8} ${left} ${top} ${w} ${h} ${name}`;
    cases.push([`part ${at} ${name}`, `${EIGHTH};${crop};end`], [`part ${at} ${name}, scale in 0.35`, `group 0.35;${EIGHTH};${crop};end;end`], [`part ${at} ${name}, scale in 0.8`, `group 0.8;${EIGHTH};${crop};end;end`], [`part ${at} ${name}, scale around 0.35`, `${EIGHTH};group 0.35;${crop};end;end`], [`part ${at} ${name}, scale around 0.8`, `${EIGHTH};group 0.8;${crop};end;end`]);
  }
  for (const [x, y] of [[0, 0], [0.5, 0], [0.3, 0.35]]) {
    const crop = `crop 8 8 20 12 3 2 20 12 ${name}`;
    cases.push([`moved part ${x} ${y} ${name}`, `move 1 0 0 1 ${x} ${y};${crop};end`], [`moved part ${x} ${y} ${name}, 0.35`, `move 1 0 0 1 ${x} ${y};group 0.35;${crop};end;end`], [`moved part ${x} ${y} ${name}, 0.8`, `move 1 0 0 1 ${x} ${y};group 0.8;${crop};end;end`], [`moved part ${x} ${y} ${name} and a fill, 0.6`, `move 1 0 0 1 ${x} ${y};group 0.6;${crop};fill 14 10 26 20 250,240,60,0.45 0;end;end`]);
  }
}
// Other scales that end at the image's own size, or at that of a smaller copy.
for (const [m, at] of [["0.5 0 0 0.5 0 0", "16 16 96 72"], ["0.5 0 0 0.5 0 0", "16 16 48 36"], ["2 0 0 2 0 0", "4 4 24 18"], ["2 0 0 2 0 0", "4 4 12 9"], ["0.25 0 0 0.25 0 0", "32 32 96 72"], ["1 0 0 1 3 2", "6 6 24 18"], ["1 0 0 1 3 2", "6 6 48 36"]]) {
  cases.push([`even image ${at} under ${m}`, `move ${m};image ${at} even;end`], [`even image ${at} under ${m}, 0.6`, `move ${m};group 0.6;image ${at} even;end;end`]);
}
// Groups whose opacity rounds to 0, next to something that can be seen.
const RUN = "run 14 10 26 20 9,9,9,0 0,128,255,0";
cases.push(
  ["fill and group 0.0019", `group 0.6;${A};group 0.0019;${OVER};end;end`], ["fill and group 0.0019 below", `group 0.6;group 0.0019;${OVER};end;${A};end`], ["fill and group 0.0001", `group 0.6;${A};group 0.0001;${OVER};end;end`],
  ["fill and group 0.0019 around nothing", `group 0.6;${A};group 0.0019;end;end`], ["fill and group 0.0019 around a clear fill", `group 0.6;${A};group 0.0019;fill 10 10 9 9 9,9,9,0 0;end;end`],
  ["fill and group 1 around nothing", `group 0.6;${A};group 1;end;end`], ["fill and group 1 around a clear fill", `group 0.6;${A};group 1;fill 10 10 9 9 9,9,9,0 0;end;end`],
  ["fill and clear run", `group 0.6;${A};${RUN};end`], ["fill and group 0.5 around a clear run", `group 0.6;${A};group 0.5;${RUN};end;end`], ["fill and group 0.0019 around a clear run", `group 0.6;${A};group 0.0019;${RUN};end;end`],
  ["fill and group 0.0019 around group 0", `group 0.6;${A};group 0.0019;group 0;${OVER};end;end;end`], ["fill and group 0.0019 around text", `group 0.6;${A};group 0.0019;text 6 28 20 200,40,90,0 Hago;end;end`],
  ["fill and group 0.0019 outside", `clip 0 0 40 38 0;group 0.6;${A};group 0.0019;fill 42 10 9 9 9,9,9,1 0;end;end;end`], ["fill and group 0.0019 around an image", `group 0.6;${A};group 0.0019;${NOISE};end;end`],
  ...[0.0002, 0.00024, 0.00025, 0.0003, 0.0005, 0.001].map((o) => [`fill and group ${o}`, `group 0.6;${A};group ${o};${OVER};end;end`]),
  // Scaled images in square clips.
  ...["10 9 30 22", "4 4 48 36"].flatMap((clip) => ["image 8 8 30 20 alpha", "image 6 6 44 32 alpha", "image 8 8 24 18 even", "image 6 6 40 30 even"].flatMap((picture) => [[`${picture} in ${clip}`, `clip ${clip} 0;${picture};end`], [`${picture} in ${clip}, 0.6`, `clip ${clip} 0;group 0.6;${picture};end;end`]])),
  ...["48 48 296 192 alpha", "48 48 384 288 even", "56 48 296 192 alpha"].flatMap((at) => [[`image ${at} in eighths`, `move 0.125 0 0 0.125 0 0;image ${at};end`], [`image ${at} in eighths, 0.6`, `move 0.125 0 0 0.125 0 0;group 0.6;image ${at};end;end`]]),
  // Square clips on parts of pixels. Those whose sides all round to whole pixels in steps of 1/4 px have none.
  ...["80 72 240 176", "80 72 241 176", "81 72 240 176", "80 72 239 176", "80 72 243 177", "79 71 246 178", "83 74 242 180", "80 77 247 176", "86 72 249 173"].flatMap((clip) =>
    [["fill", "fill 48 48 280 240 255,255,255,1 0"], ["image", "image 48 48 296 192 alpha"]].flatMap(([name, inside]) => [[`clip ${clip} in eighths, ${name}`, `move 0.125 0 0 0.125 0 0;clip ${clip} 0;${inside};end;end`], [`clip ${clip} in eighths, ${name}, 0.6`, `move 0.125 0 0 0.125 0 0;clip ${clip} 0;group 0.6;${inside};end;end;end`]])),
  ...["0 0.1", "0 0.13", "0 0.35", "0.45 0.35", "0.45 0.7", "0.8 0.9", "0.1 0", "0.1 0.3", "0.95 0.1"].flatMap((by) => [["one", A], ["two", `${A};${OVER}`], ["image", NOISE]].flatMap(([name, inside]) =>
    [[`clip moved by ${by}, ${name}`, `move 1 0 0 1 ${by};clip 10 9 30 22 0;${inside};end;end`], [`clip moved by ${by}, ${name}, 0.6`, `group 0.6;move 1 0 0 1 ${by};clip 10 9 30 22 0;${inside};end;end;end`], [`clip moved by ${by} around, ${name}, 0.6`, `move 1 0 0 1 ${by};clip 10 9 30 22 0;group 0.6;${inside};end;end;end`]])),
);

const data = (type, file) => `url(data:${type};base64,${readFileSync(file).toString("base64")})`;
const picture = (name) => data("image/png", `${FOLDER}/noise-${name}.png`).slice(4, -1);
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const html = (drawing) => drawing.split(";").map((part) => {
  const [kind, ...v] = part.split(" ");
  switch (kind) {
    case "fill": return box(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
    case "ring": return box(...v.slice(0, 4), `box-sizing:border-box;border:${v[6]}px solid rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
    case "run": return box(...v.slice(0, 4), `background:linear-gradient(90deg,rgba(${v[4]}),rgba(${v[5]}))`, "</div>");
    case "image": return `<img src="${picture(v[4])}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px">`;
    case "crop": {
      const [left, top, w, h] = v.slice(4, 8).map(Number);
      const [width, height] = v[8] === "alpha" ? [37, 24] : [48, 36];
      const cut = [top, width - left - w, height - top - h, left].map((n) => `${n}px`).join(" ");
      return `<img src="${picture(v[8])}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px;object-view-box:inset(${cut})">`;
    }
    // The line is as high as Poppins needs, so that the baseline is where the file says.
    case "text": return box(v[0], v[1] - v[2] * 1.05, 0, 0, `font:${v[2]}px/1.4 Poppins;color:rgba(${v[3]})`, `${v[4]}</div>`);
    case "group": return box(0, 0, 0, 0, `opacity:${v[0]}`);
    case "move": return box(0, 0, 0, 0, `transform-origin:0 0;transform:matrix(${v})`);
    // Inside, everything still counts from the corner of the page.
    case "clip": return box(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`, box(-v[0], -v[1], 0, 0, ""));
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
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, drawing]] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  await page.setContent(`<style>@font-face{font-family:Poppins;src:${data("font/ttf", "fixtures/fonts/poppins/Poppins-Regular.ttf")}}body{margin:0;background:#0b1f24}div,img{position:absolute;white-space:pre}</style><img src="${picture("even")}" style="left:4px;top:4px">${html(close(drawing))}`);
  await page.evaluate(async () => { await document.fonts.load("20px Poppins"); await document.fonts.ready; await Promise.all([...document.images].map((image) => image.decode())); });
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  await page.close();
}
writeFileSync(`${FOLDER}/layers.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${FOLDER}/layers.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
process.exit();
