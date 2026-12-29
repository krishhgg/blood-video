// Records how Chromium draws clips inside each other.
//
//   node pkg/draw/testdata/capture_clips.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes clips.png with one
// case in each cell of 56 by 44 px, and clips.tsv with a name and what is drawn, in the words of
// capture_layers.mjs. No case has a text. A clip has one radius or four. Below drawings with a group lies noise-even.png at 4, 4.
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

// Layout moves the sides of boxes to whole pixels, so all is drawn 32 times larger under a scale.
const K = 32;
const px = (...v) => v.map((n) => Math.round(n * K)).join(" ");
// A clip by its left, upper, right and lower end.
const clip = (x0, y0, x1, y1, ...r) => `clip ${px(x0, y0)} ${px(x1 - x0, y1 - y0)} ${r.length ? r.map((n) => n * K).join(",") : 0}`;
const fill = (x, y, w, h, color) => `fill ${px(x, y, w, h)} ${color} 0`;
const ends = (n) => ";end".repeat(n);
const WHITE = fill(-60, -60, 200, 200, "255,255,255,1");
const [A, OVER] = [fill(6, 6, 20, 30, "200,40,90,0.7"), fill(14, 10, 26, 20, "250,240,60,0.45")];
const NOISE = `image ${px(8, 8, 37, 24)} alpha`;
const INSIDE = { fill: WHITE, image: NOISE, "group of one": `group 0.6;${WHITE};end`, "group of two": `group 0.6;${A};${OVER};end`, "group of an image": `group 0.6;${NOISE};end` };
const S = 1 / K;
const SPACE = `move ${S} 0 0 ${S} 0 0`;
const SPACES = { upright: SPACE, mirrored: `move ${-S} 0 0 ${S} 56 0`, "upside down": `move ${S} 0 0 ${-S} 0 44`, "a quarter to the right": `move 0 ${S} ${-S} 0 50 -6`, "half a turn": `move ${-S} 0 0 ${-S} 56 44`, turned: `move ${0.96 * S} ${0.28 * S} ${-0.28 * S} ${0.96 * S} 6 -2`, larger: `move ${1.5 * S} 0 0 ${1.25 * S} -10 -4`, moved: `move ${S} 0 0 ${S} 2 1` };

const cases = [];
const add = (name, space, parts, inside) => {
  const opened = parts.reduce((n, part) => n + (part === "end" ? -1 : /^(clip|move|group)/.test(part) ? 1 : 0), 0);
  cases.push([name, `${[space, ...parts, inside].join(";")}${ends(opened + 1)}`]);
};

// Each side in parts of a pixel: how far it lies from 10, 9, 40 and 31.
const box = (l, t, r, b, ...radii) => clip(10 + l, 9 + t, 40 + r, 31 + b, ...radii);
const NESTS = {
  "one": [box(0.5, 0.5, 0.5, 0.5)],
  "two equal halves": [box(0.5, 0.5, 0.5, 0.5), box(0.5, 0.5, 0.5, 0.5)],
  "three equal halves": [box(0.5, 0.5, 0.5, 0.5), box(0.5, 0.5, 0.5, 0.5), box(0.5, 0.5, 0.5, 0.5)],
  "two with other parts": [box(0.0625, 0.3125, 0.6875, 0.8125), box(0.40625, 0.0625, 0.21875, 0.40625)],
  "three with other parts": [box(0.0625, 0.3125, 0.6875, 0.8125), box(0.40625, 0.0625, 0.21875, 0.40625), box(0.25, 0.375, 0.90625, 0.0625)],
  "whole only together": [box(0, 0.5, -3, 0.5), box(-4, 0, 0.5, 0)],
  "in steps of a quarter whole only together": [box(0.0625, 0.5, -3.09375, 0.5), box(-4, 0.09375, 0.5, 0.0625)],
  "sides far apart": [box(0.5, 0.5, 0.5, 0.5), box(4.25, 5.75, -6.5, -3.25)],
  "nothing left inside of a pixel": [box(-3, 0, -14.6875, 0), box(15.5, 0, 3, 0)],
  "nothing left": [box(0, 0, -20, 0), box(20, 0, 0, 0)],
};
for (const [nest, clips] of Object.entries(NESTS)) for (const [name, inside] of Object.entries(INSIDE)) add(`boxes, ${nest}, ${name}`, SPACE, clips, inside);
for (const nest of ["one", "two equal halves", "two with other parts", "three with other parts", "whole only together"]) {
  for (const [space, m] of Object.entries(SPACES).slice(1)) add(`${space === "turned" ? "edges" : "boxes"}, ${nest}, ${space}`, m, NESTS[nest], WHITE);
}
// Sides in tenths of a pixel, as in draw_tests.blood.
add("boxes, tenths", "move 0.1 0 0 0.1 0 0", ["clip 55 0 40 440 0", "clip 50 0 36 440 0", "clip 54 0 90 440 0"], "fill 0 0 560 440 255,255,255,1 0");

// What lies between two clips.
const HALF = box(0.5, 0.5, 0.5, 0.5);
const PART = box(0.40625, 0.0625, 0.21875, 0.40625);
const BETWEEN = {
  "a transform that does nothing": ["move 1 0 0 1 0 0"], "whole pixels": [`move 1 0 0 1 ${px(2, 0)}`, `move 1 0 0 1 ${px(-2, 0)}`], "half a pixel": [`move 1 0 0 1 ${px(0.5, 0)}`],
  "a group": ["group 0.6"], "a group with an opacity of 1": ["group 1"], "a group with an opacity of 0.999": ["group 0.999"],
};
for (const [name, parts] of Object.entries(BETWEEN)) {
  for (const [other, inner] of [["halves", HALF], ["other parts", PART]]) {
    add(`boxes, ${name} between, ${other}`, SPACE, [HALF, ...parts, inner], WHITE);
    add(`boxes, ${name} between, ${other}, two inside`, SPACE, [HALF, ...parts, inner, HALF], WHITE);
    add(`boxes, ${name} between, ${other}, two around`, SPACE, [HALF, PART, ...parts, inner], WHITE);
  }
}
// A box and a round one. The sides of the box: e as the round one, o outside, i inside, c inside the corner.
const SIDE = [{ e: 0.5, o: -3, i: 9, c: 2.5 }, { e: 0.5, o: -3, i: 7, c: 2.5 }, { e: 0.5, o: 3, i: -9, c: -2.5 }, { e: 0.5, o: 3, i: -7, c: -2.5 }];
const by = (sides, ...radii) => box(...[...sides].map((s, i) => SIDE[i][s]), ...radii);
for (const [name, radii] of Object.entries({ round: [6], "round above": [6, 6, 0, 0], "one round corner": [0, 6, 0, 0] })) {
  for (const sides of ["eeee", "oooo", "oeee", "eoeo", "ieee", "eeei", "ceee", "iiii", "eiei", "iooo", "oooi", "ccee"]) {
    add(`round, ${name}, then a box ${sides}`, SPACE, [by("eeee", ...radii), by(sides)], WHITE);
    add(`round, box ${sides}, then ${name}`, SPACE, [by(sides), by("eeee", ...radii)], WHITE);
  }
}
const ROUND = by("eeee", 6);
const NARROW = box(0.5, -3, 0.25, 3);
const MIXED = { "two equal": [ROUND, ROUND], "box, round, box": [HALF, ROUND, HALF], "box beside, round, box": [NARROW, ROUND, HALF], "round, box beside, box": [ROUND, NARROW, NARROW], "round, box, round": [ROUND, HALF, ROUND], "round, a transform, box": [ROUND, "move 1 0 0 1 0 0", HALF], "box, a transform, round": [HALF, "move 1 0 0 1 0 0", ROUND] };
for (const [nest, parts] of Object.entries(MIXED)) for (const [name, inside] of Object.entries(INSIDE)) add(`round, ${nest}, ${name}`, SPACE, parts, inside);
for (const [space, m] of Object.entries(SPACES).slice(1)) add(`round, box and round, ${space}`, m, [HALF, ROUND], WHITE);

// Groups without a clip around them, and with one that is on whole pixels.
for (const [space, m] of Object.entries(SPACES)) {
  if (space === "turned") continue;
  add(`groups, two, ${space}`, m, [], INSIDE["group of two"]);
  add(`groups, two in a whole clip, ${space}`, m, [box(0, 0, 0, 0)], INSIDE["group of two"]);
  add(`groups, two in halves, ${space}`, m, [HALF], INSIDE["group of two"]);
  add(`groups, two in halves in a group, ${space}`, m, ["group 0.7", HALF], INSIDE["group of two"]);
}
// A transform that is only a scale counts as one by what all transforms around the group give together.
for (const [name, parts] of Object.entries({ "a move in a scale": [`move 1 0 0 1 ${px(2, 0)}`], "moves that cancel": [`move 1 0 0 1 ${px(2, 0)}`, `move 1 0 0 1 ${px(-2, 0)}`], "a scale to 1": ["move 32 0 0 32 0 0", `move ${S} 0 0 ${S} 0 0`] })) for (const clips of [[], [HALF]]) add(`groups, ${name}, ${clips.length} clips`, SPACE, [...parts, ...clips], INSIDE["group of two"]);
add("groups, a scale back to 1", SPACE, ["move 32 0 0 32 0 0"], `group 0.6;fill 6 6 20 30 200,40,90,0.7 0;fill 14 10 26 20 250,240,60,0.45 0;end`);
// Images that end inside of a pixel, in clips that do too.
for (const at of [px(10.5, 12, 24, 18), px(12, 9.5, 24, 18), px(12, 12, 24, 18)]) for (const name of ["even", "alpha"]) for (const o of [1, 0.6]) for (const space of ["upright", "moved"]) for (const [clips, clip] of [["", []], [" in a clip", [HALF]]]) add(`images, ${name} at ${at}, ${o}, ${space}${clips}`, SPACES[space], clip, `group ${o};image ${at} ${name};end`);

// Something that was drawn in the outer clip before the inner one opens. It is as dark as the page.
const DARK = "11,31,36,1";
const DOT = fill(20, 18, 2, 2, DARK);
const STAY = "move 1 0 0 1 0 0";
const CLEAR = fill(20, 18, 2, 2, "0,0,0,0");
const SMALL = clip(12, 12, 18, 18);
const BEFORE = {
  "nothing": [], "a box": [DOT], "a clear box": [CLEAR], "an empty box": [fill(20, 18, 0, 2, DARK)], "a faint box": [fill(20, 18, 2, 2, "11,31,36,0.001")], "an image": [`image ${px(20, 18, 2, 2)} alpha`],
  "a box beside it": [fill(8, 18, 2.5, 2, DARK)], "a box that just reaches in": [fill(8, 18, 2.53125, 2, DARK)], "a box above": [fill(20, 5, 2, 4.5, DARK)], "a box outside of the page": [fill(70, 18, 2, 2, DARK)],
  "a clip": [HALF, DOT, "end"], "a clip and a box": [HALF, DOT, "end", DOT], "a clip in a clip": [HALF, HALF, DOT, "end", DOT, "end"], "a transform": [STAY, DOT, "end"], "a transform with nothing": [STAY, "end"], "a transform and a clear box": [STAY, CLEAR, "end"],
  "a transform in a clip": [HALF, STAY, DOT, "end", "end"], "a clip in a transform": [STAY, HALF, DOT, "end", "end"], "an empty clip in a transform": [STAY, HALF, "end", "end"], "a box outside of a clip": [SMALL, DOT, "end"], "a round clip": [by("eeee", 6), DOT, "end"],
  "a group": ["group 0.5", DOT, "end"], "a group in a clip": [HALF, "group 0.5", DOT, "end", "end"], "a group of 1": ["group 1", DOT, "end"], "a group of 0": ["group 0", DOT, "end"], "a group of 0.0003": ["group 0.0003", DOT, "end"], "a group of 0.0005": ["group 0.0005", DOT, "end"],
  "an empty group": ["group 0.5", "end"], "a group with a clear box": ["group 0.5", CLEAR, "end"], "a group with a clear box beside it": ["group 0.5", fill(2, 18, 2, 2, "0,0,0,0"), "end"], "a group with a group of 0": ["group 0.5", "group 0", DOT, "end", "end"],
  "a group with an empty clip": ["group 0.5", SMALL, "end", "end"], "a group with an empty clip outside": ["group 0.5", clip(1, 12, 9, 18), "end", "end"], "a group with a box outside of its clip": ["group 0.5", SMALL, DOT, "end", "end"],
  "a turned box beside it": [`move 0.6 0.8 -0.8 0.6 ${px(5, 16)}`, fill(0, 0, 5, 3, DARK), "end"], "a turned box that nearly reaches it": [`move 0.6 0.8 -0.8 0.6 ${px(6.75, 16)}`, fill(0, 0, 5, 3, DARK), "end"],
};
for (const [name, before] of Object.entries(BEFORE)) add(`order, ${name} before`, SPACE, [HALF, ...before, HALF], WHITE);
for (const [name, before] of [["a box", [DOT]], ["a clip and a box", [HALF, DOT, "end", DOT]], ["a group", ["group 0.5", DOT, "end"]]]) {
  add(`order, ${name} before two`, SPACE, [HALF, ...before, HALF, PART], WHITE);
  add(`order, two, then ${name}`, SPACE, [HALF, PART, ...before, HALF], WHITE);
  add(`order, ${name} before, in a group`, SPACE, ["group 0.6", HALF, ...before, HALF], WHITE);
  add(`order, ${name} before, two groups`, SPACE, [HALF, "group 0.6", HALF, ...before, HALF], WHITE);
  add(`order, ${name} before a transform`, SPACE, [HALF, ...before, STAY, HALF, HALF], WHITE);
}
add("round, order, a box in it before a box", SPACE, [by("eeee", 6), DOT, HALF], WHITE);
add("round, order, a box before it", SPACE, [HALF, DOT, by("eeee", 6)], WHITE);
add("round, order, a box in its corner before a box", SPACE, [by("eeee", 6), fill(10.5, 9.5, 0.5, 0.5, DARK), HALF], WHITE);

// Two to four clips by chance, some with something between them.
let state = 20;
const below = (n) => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 8) % n; };
for (let i = 0; i < 100; i++) {
  const parts = [];
  for (let n = 2 + below(3); n > 0; n--) {
    // Often the same side again, so that two end in one pixel.
    const [l, t, r, b] = [0, 0, 0, 0].map(() => [0.5, 0.25, 0.0625, 0.8125, 0, -2, 0.625, 0.375][below(8)]);
    parts.push(box(l, t, -r, -b));
    if (n > 1 && i >= 60 && below(3) === 0) parts.push(...[[DOT], [HALF, DOT, "end"], [STAY, DOT, "end"], ["group 0.5", DOT, "end"]][below(4)]);
    if (n > 1 && below(5) === 0) parts.push(["move 1 0 0 1 0 0", "group 0.7", "group 1", `move 1 0 0 1 ${px(0.25, 1)}`][below(4)]);
  }
  const [space, m] = Object.entries(SPACES)[[0, 0, 0, 1, 3][below(5)]];
  add(`boxes, by chance ${i}, ${space}`, m, parts, [WHITE, INSIDE["group of two"]][below(2)]);
}

// Images at their own size under two scales that cancel out, alone in a group and without one.
for (const [image, at] of [["alpha", "8 8 37 24"], ["even", "4 4 48 36"]]) for (const o of [1, 0.6]) for (const [name, clips] of [["", []], [" in a clip", [HALF]], [" in a whole clip", [box(0, 0, 0, 0)]]]) {
  add(`images, ${image}, ${o}, scales that cancel${name}`, SPACE, [...clips, "move 32 0 0 32 0 0"], o < 1 ? `group ${o};image ${at} ${image};end` : `image ${at} ${image}`);
}

const data = (type, file) => `url(data:${type};base64,${readFileSync(file).toString("base64")})`;
const picture = (name) => data("image/png", `${FOLDER}/noise-${name}.png`).slice(4, -1);
const div = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const html = (drawing) => {
  const open = [];
  return drawing.split(";").map((part) => {
    const [kind, ...v] = part.split(" ");
    if (["group", "move", "clip"].includes(kind)) open.push(kind);
    switch (kind) {
      case "fill": return div(...v.slice(0, 4), `background:rgba(${v[4]})`, "</div>");
      case "image": return `<img src="${picture(v[4])}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px">`;
      case "group": return div(0, 0, 0, 0, `opacity:${v[0]}`);
      case "move": return div(0, 0, 0, 0, `transform-origin:0 0;transform:matrix(${v})`);
      // Inside, everything still counts from the corner of the page. So a clip is two boxes.
      case "clip": return div(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4].split(",").map((r) => `${r}px`).join(" ")}`, div(-v[0], -v[1], 0, 0, ""));
      default: return open.pop() === "clip" ? "</div></div>" : "</div>";
    }
  }).join("");
};

const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, drawing]] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0;background:#0b1f24;overflow:hidden}div,img{position:absolute}</style>${/group 0/.test(drawing) ? `<img src="${picture("even")}" style="left:4px;top:4px">` : ""}${html(drawing)}`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  await page.close();
}
writeFileSync(`${FOLDER}/clips.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${FOLDER}/clips.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
process.exit();
