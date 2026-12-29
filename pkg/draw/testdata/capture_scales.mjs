// Records how Chromium draws elements whose own transform is only a scale, inside clips.
//
//   node pkg/draw/testdata/capture_scales.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes scales.png with one
// case in each cell of 56 by 44 px, and scales.tsv with a name and what is drawn, in the words of
// capture_layers.mjs. No case has a text. `move` with a seventh word is a pure scale: `pure`, or the
// `transform-origin` of the element. Its matrix also has the place of the element. `move` without it has the
// whole matrix in the transform. Below drawings with a group lies noise-even.png at 4, 4.
//
// Each case is a page of its own. In a page that changes a transform from frame to frame Chromium can draw
// something else.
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

const cases = [];
const add = (name, ...parts) => {
  const all = parts.flat();
  const opened = all.join(";").split(";").reduce((n, part) => n + (part === "end" ? -1 : /^(clip|move|group)/.test(part) ? 1 : 0), 0);
  cases.push([name, `${all.join(";")}${";end".repeat(opened)}`]);
};

// The boxes lie on whole pixels in their own space. This moves their sides between the pixels of the page.
const BETWEEN = "move 1 0 0 1 0.4 0.7";
const CLIP = "clip 10 9 30 22 0";
const ROUND = "clip 10 9 30 22 6";
const RED = "fill -20 -20 100 90 200,40,90,1 0";
const BLUE = "fill 14 -20 70 90 47,111,122,1 0";
const PALE = "fill -20 -20 100 90 200,40,90,0.7 0";
const FAINT = "fill 14 -20 70 90 250,240,60,0.45 0";
const INSIDE = {
  "one box": RED, "two boxes": `${RED};${BLUE}`, "a clear one of two": `${PALE};${FAINT}`, "one faint box": FAINT,
  "an image": "image 4 4 48 36 alpha", "an image at its size": "image 6 6 37 24 alpha", "an image on a box": `${RED};image 4 4 48 36 alpha`,
  "a gradient on a box": `${RED};run 0 0 56 44 250,240,60,1 47,111,122,0.5`, "a ring on a box": `${RED};ring 8 7 34 26 24,40,46,1 0 4`, "a shadow and its box": "shadow 14 12 20 16 0,0,0,0.6 0 0 2 6 0 250,240,60,1",
  "a group of one": `group 0.6;${RED};end`, "a group of two": `group 0.6;${RED};${BLUE};end`, "round boxes": "fill 4 4 48 36 200,40,90,1 9;fill 8 8 40 28 47,111,122,1 9",
  "boxes that end inside": "fill 12 11 20 14 200,40,90,1 0;fill 15 13 20 14 47,111,122,1 0",
};
const TWO = INSIDE["two boxes"];
const PURE = "move 1.25 0 0 1.25 -5 -4 pure";
const SAME = "move 1.25 0 0 1.25 -5 -4";
const SCALES = {
  "1.25": PURE, "0.8": "move 0.8 0 0 0.8 4 3 pure", "1.2 at 0": "move 1.2 0 0 1.2 0 0 pure", "x only": "move 1.25 0 0 1 -5 0 pure", mirrored: "move -1 0 0 1 50 0 pure", "upside down": "move 1 0 0 -1 0 40 pure",
  "with an origin": "move 1.25 0 0 1.25 -5 -4 20,16", "half a turn as a mirror": "move -1 0 0 -1 50 40 pure", "to 1": "move 1 0 0 1 3 2 pure",
};
const OTHERS = { "same matrix": SAME, "a move": "move 1 0 0 1 3 2", "mirror with a move": "move -1 0 0 1 50 0", "a turn": "move 0.96 0.28 -0.28 0.96 4 -6", "a quarter": "move 0 1 -1 0 50 -6", "a skew": "move 1 0 0.2 1 -4 0" };

for (const [name, inside] of Object.entries(INSIDE)) {
  add(`pure, ${name}`, BETWEEN, CLIP, PURE, inside);
  add(`not pure, ${name}`, BETWEEN, CLIP, SAME, inside);
  add(`round clip, pure, ${name}`, BETWEEN, ROUND, PURE, inside);
}
for (const [name, m] of Object.entries(SCALES)) add(`scale ${name}`, BETWEEN, CLIP, m, TWO);
for (const [name, m] of Object.entries(OTHERS)) add(`other, ${name}`, BETWEEN, CLIP, m, TWO);
// Where the clip and the scale lie.
add("place, whole clip", CLIP, PURE, TWO);
add("place, whole clip, an image at its size", CLIP, PURE, INSIDE["an image at its size"]);
add("place, no clip", BETWEEN, PURE, INSIDE["boxes that end inside"]);
add("place, no clip, a group of two", BETWEEN, PURE, INSIDE["a group of two"]);
add("place, clip in the scale", BETWEEN, PURE, CLIP, TWO);
add("place, clip around and in the scale", BETWEEN, CLIP, PURE, "clip 12 10 20 15 0", TWO);
add("place, two clips around", BETWEEN, CLIP, "move 1 0 0 1 0.3 0.2", "clip 10 9 29 21 0", PURE, TWO);
add("place, a clip further out", BETWEEN, CLIP, "clip 0 0 50 40 0", PURE, TWO);
add("place, a move between", BETWEEN, CLIP, "move 1 0 0 1 2 1", PURE, TWO);
add("place, a move inside", BETWEEN, CLIP, PURE, "move 1 0 0 1 2 1", TWO);
add("place, a move inside around the second", BETWEEN, CLIP, PURE, RED, "move 1 0 0 1 2 1", BLUE);
add("place, a turn around", "move 0.96 0.28 -0.28 0.96 6 -5", CLIP, PURE, TWO);
add("nested, scale in scale", BETWEEN, CLIP, PURE, "move 0.8 0 0 0.8 4 3 pure", TWO);
add("nested, scale in scale around the second", BETWEEN, CLIP, PURE, RED, "move 0.8 0 0 0.8 4 3 pure", BLUE);
add("nested, scale, clip, scale", BETWEEN, CLIP, PURE, "clip 12 10 20 15 0", "move 0.8 0 0 0.8 4 3 pure", TWO);
add("nested, scales that cancel", BETWEEN, CLIP, PURE, "move 0.8 0 0 0.8 0 0 pure", TWO);
add("nested, scale in a group", BETWEEN, CLIP, "group 0.6", PURE, TWO);
add("nested, scale in a group around the clip", BETWEEN, "group 0.6", CLIP, PURE, TWO);
add("nested, scale and a box in a group", BETWEEN, CLIP, "group 0.6", RED, PURE, BLUE);
add("nested, scale alone in a group", BETWEEN, CLIP, "group 0.6", PURE, RED);
add("nested, scale in a group of 1", BETWEEN, CLIP, "group 1", PURE, TWO);
add("nested, group of 0", BETWEEN, CLIP, PURE, "group 0", TWO);
for (const [name, a, b] of [["two pure ones", PURE, PURE], ["a pure one and another", PURE, SAME], ["another and a pure one", SAME, PURE]]) add(`siblings, ${name}`, BETWEEN, CLIP, a, RED, "end", b, BLUE, "end");
add("siblings, a box and a pure one", BETWEEN, CLIP, RED, PURE, BLUE, "end");
add("siblings, a pure one and a box", BETWEEN, CLIP, PURE, RED, "end", BLUE);
// Whether what is in the scale uses the clip, so that a later one does not become one with it.
const DOT = "fill 20 18 2 2 11,31,36,1 0";
const WHITE = "fill -20 -20 100 90 255,255,255,1 0";
for (const [name, inside] of Object.entries({ "a box": DOT, "a clear box": "fill 20 18 2 2 0,0,0,0 0", "a box beside it": "fill 0 0 4 4 11,31,36,1 0", "a clip": "clip 20 18 4 4 0;end", "a clip beside it": "clip 0 0 4 4 0;end", "a clip and a box": `${CLIP};${DOT};end` })) {
  add(`order, pure, ${name}`, BETWEEN, CLIP, PURE, inside, "end", CLIP, WHITE);
  add(`order, not pure, ${name}`, BETWEEN, CLIP, SAME, inside, "end", CLIP, WHITE);
}
add("order, a clip in the scale", BETWEEN, CLIP, PURE, CLIP, WHITE);
add("order, two clips in the scale", BETWEEN, PURE, CLIP, CLIP, WHITE);
add("order, two clips in the scale in a clip", BETWEEN, CLIP, PURE, "clip 11 10 20 14 0", "clip 11 10 20 14 0", WHITE);

// By chance.
let state = 7;
const below = (n) => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 8) % n; };
const pick = (list) => list[below(list.length)];
for (let i = 0; i < 100; i++) {
  const parts = [pick([BETWEEN, "move 1 0 0 1 0.25 0.5", "move 1 0 0 1 0.8125 0.1875"])];
  for (let n = 3 + below(4); n > 0; n--) {
    const [x, y] = [6 + below(8), 5 + below(8)];
    parts.push(pick([`clip ${x} ${y} ${24 + below(10)} ${16 + below(10)} 0`, `clip ${x} ${y} ${24 + below(10)} ${16 + below(10)} 0`, PURE, "move 0.8 0 0 0.8 4 3 pure", "move 1 0 0 1 2 1", SAME, "group 0.6",
      `fill ${x} ${y} 24 18 200,40,90,${pick([1, 0.7])} 0`, `fill ${x} ${y} 24 18 47,111,122,${pick([1, 0.45])} 0`]));
    if (below(5) === 0 && /^(clip|move|group)/.test(parts.at(-1))) parts.push(pick([RED, FAINT]), "end");
  }
  add(`by chance ${i}`, parts, pick([TWO, INSIDE["a clear one of two"], INSIDE["boxes that end inside"], INSIDE["an image on a box"]]));
}

// Shadows in a scale that is not the same in both directions. In a group Chromium cuts them off.
const STRETCHED = { "1 by 0.5": [1, 0.5], "1 by 0.35": [1, 0.35], "2 by 0.5": [2, 0.5], "2 by 0.3": [2, 0.3], "1.6 by 0.4": [1.6, 0.4], "0.25 by 1": [0.25, 1], "0.4 by 1.5": [0.4, 1.5], "0.7 by 0.7": [0.7, 0.7], "1 by -0.3": [1, -0.3] };
for (const [name, [a, d]] of Object.entries(STRETCHED)) {
  // The box of 10 by 16 px has its centre at 28, 22. The scale is around that point, so that no element has a
  // place between pixels, which layout would round.
  const matrix = `${a} 0 0 ${d} ${+(28 - a * 28).toFixed(4)} ${+(22 - d * 22).toFixed(4)}`;
  const pure = `move ${matrix} 28,22`;
  const shadow = "shadow 23 14 10 16 230,240,250,1 0 0 0 8 0 250,240,60,1";
  add(`stretched, ${name}, pure`, pure, shadow);
  add(`stretched, ${name}, pure, between pixels`, BETWEEN, pure, "shadow 23 14 10 16 230,240,250,1 0 1 2 9 1 250,240,60,1");
  add(`stretched, ${name}, not pure`, `move ${matrix}`, shadow);
  add(`stretched, ${name}, not pure, in a group`, "group 0.6", `move ${matrix}`, shadow);
  add(`stretched, ${name}, pure, with a wide box`, pure, "fill 2 20 52 2 47,111,122,1 0", shadow);
  add(`stretched, ${name}, pure in a pure one`, "move 0.9 0 0 0.9 3 2 pure", pure, shadow);
  add(`stretched, ${name}, pure, turned inside`, pure, "move 0.96 0.28 -0.28 0.96 7.28 -6.96", shadow);
}

// Groups and images in a scale, on top of something that is in the scale too.
const UNDER = "fill 4 4 48 36 200,40,90,0.7 0";
for (const [name, clip] of Object.entries({ "no clip": [], "a whole clip": ["clip 8 8 32 20 0"], "a clip between pixels": ["clip 9 9 30 21 0"], "a round clip": ["clip 8 8 32 20 6"] })) {
  const up = "move 1.25 0 0 1.25 0 0 pure";
  add(`inside, a group, ${name}`, up, UNDER, clip, "group 0.6", TWO);
  add(`inside, a group in a second scale, ${name}`, up, UNDER, "move 0.8 0 0 0.8 0 0 pure", UNDER, clip, "group 0.6", TWO);
  add(`inside, an image at its size, ${name}`, up, "move 0.8 0 0 0.8 0 0 pure", UNDER, clip, "image 6 6 37 24 alpha");
  add(`inside, an image at its size in a group, ${name}`, up, "move 0.8 0 0 0.8 0 0 pure", UNDER, clip, "group 0.6", "image 6 6 37 24 alpha");
}
// One gradient alone. Its colours have to move with it.
for (const [name, m] of Object.entries({ scaled: "move 0.5 0 0 0.5 20 10 pure", mirrored: "move -1 0 0 1 56 0 pure", "scaled by a plain matrix": "move 0.5 0 0 0.5 20 10" })) {
  const run = "run 4 4 48 36 250,240,60,1 47,111,122,1";
  add(`alone, a gradient, ${name}`, m, run);
  add(`alone, a gradient, ${name}, in a group`, "group 0.6", m, run);
}

const data = (name) => `data:image/png;base64,${readFileSync(`${FOLDER}/noise-${name}.png`).toString("base64")}`;
const pictures = { even: data("even"), alpha: data("alpha") };
const div = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const html = (drawing) => {
  const open = [];
  return drawing.split(";").map((part) => {
    const [kind, ...v] = part.split(" ");
    if (["group", "move", "clip"].includes(kind)) open.push(kind);
    switch (kind) {
      case "fill": return div(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
      case "run": return div(...v.slice(0, 4), `background:linear-gradient(90deg,rgba(${v[4]}),rgba(${v[5]}))`, "</div>");
      case "ring": return div(...v.slice(0, 4), `box-sizing:border-box;border:${v[6]}px solid rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
      case "shadow": return div(...v.slice(0, 4), `box-shadow:${v[6]}px ${v[7]}px ${v[8]}px ${v[9]}px rgba(${v[4]});border-radius:${v[5]}px;background:rgba(${v[10]})`, "</div>");
      case "image": return `<img src="${pictures[v[4]]}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px">`;
      case "group": return div(0, 0, 0, 0, `opacity:${v[0]}`);
      case "move": {
        if (v.length === 6) return div(0, 0, 0, 0, `transform-origin:0 0;transform:matrix(${v})`);
        // The place of the element, without what the origin adds.
        const [ox, oy] = v[6] === "pure" ? [0, 0] : v[6].split(",").map(Number);
        const at = (place, origin, scale) => +(place - origin * (1 - scale)).toFixed(3);
        return div(at(v[4], ox, v[0]), at(v[5], oy, v[3]), 0, 0, `transform-origin:${ox}px ${oy}px;transform:scale(${v[0]},${v[3]})`);
      }
      // Inside, everything still counts from the corner of the page. So a clip is two boxes.
      case "clip": return div(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`, div(-v[0], -v[1], 0, 0, ""));
      default: return open.pop() === "clip" ? "</div></div>" : "</div>";
    }
  }).join("");
};

const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, drawing]] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  const below = /group 0/.test(drawing) ? `<img src="${pictures.even}" style="left:4px;top:4px">` : "";
  await page.setContent(`<style>body{margin:0}div,img{position:absolute}</style><div style="width:${WIDE}px;height:${HIGH}px;overflow:hidden;background:#0b1f24">${below}${html(drawing)}</div>`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  await page.close();
}
writeFileSync(`${FOLDER}/scales.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${FOLDER}/scales.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
process.exit();
