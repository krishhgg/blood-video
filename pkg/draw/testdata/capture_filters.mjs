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
// `node capture_filters.mjs cards` records cards.png and cards.tsv, such elements in boxes with `overflow: hidden` between two pixels.
//
// `node capture_filters.mjs rounds` records rounds.png and rounds.tsv, such elements in several round boxes with `overflow: hidden` inside each other.
//
// `node capture_filters.mjs backdrops` records backdrops.png and backdrops.tsv, elements with the CSS property `backdrop-filter`:
//
//   backdrop 6 6 40 30 8 0.5 blur 2 saturate 1.5    end     a box, its radius, its opacity, and the functions
//
// `node capture_filters.mjs panes` records panes.png and panes.tsv, such elements whose place and size are parts of a pixel:
//
//   pane 6.25 6 40.5 30 8 0.5 255,255,255,0.4 blur 2    end     as before, with the colour of its background, or - for none
//
// `node capture_filters.mjs framed` records framed.png and framed.tsv, the same with more than a background colour. LOOKS has the kinds:
//
//   framed 6.25 6 40.5 30 0 border grayscale 1    end     as before, without an opacity
//
// `BACKDROPS=1 node capture_filters.mjs SEED` records 400 random ones. With CONTROL=1 there is no `backdrop-filter`.
//
// `node capture_filters.mjs blends` records blends.png and blends.tsv, elements with `mix-blend-mode`, with the mode and the opacity:
//
//   blend screen 0.6    end
//   whole    end                       an element with `isolation: isolate`, which such an element cannot look out of
//
// `BLENDS=1 node capture_filters.mjs SEED` records 400 random ones.
//
// `node capture_filters.mjs turned-blurs` records turned-blurs.png and turned-blurs.tsv, a `blur()` in an element that is turned, around one box.
// `TURNED=1 node capture_filters.mjs SEED` records 400 random ones. A `run` can have a radius at the end.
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

const WHITE = "fill 6 6 40 30 255,255,255,0.4 0";
const glass = ["blur 3", "saturate 0.6 brightness 1.1"];
const backdrops = () => [
  ...["blur 0", "blur 1", "blur 2.4", "blur 5", "blur 10", "blur 24", "blur 40", "brightness 1.3", "grayscale 1", "saturate 2", "blur 2 saturate 1.8", "grayscale 1 blur 2"].flatMap((f) => [[`${f}`, `backdrop 6 6 40 30 0 1 ${f};end`], [`${f}, white`, `backdrop 6 6 40 30 0 1 ${f};${WHITE};end`], [`${f}, opacity`, `backdrop 6 6 40 30 0 0.6 ${f};${WHITE};end`]]),
  ...Object.entries({
    "over drawings": (f) => `${A};${OVER};backdrop 10 8 30 24 0 1 ${f};end`, "edge of the page": (f) => `backdrop -8 -5 40 30 0 1 ${f};end`, "other edge of the page": (f) => `backdrop 30 20 40 40 0 1 ${f};end`, "whole page": (f) => `backdrop 0 0 56 44 0 1 ${f};end`,
    "round": (f) => `backdrop 6 6 40 30 9 1 ${f};end`, "round, white": (f) => `backdrop 6 6 40 30 9 1 ${f};fill 6 6 40 30 255,255,255,0.4 9;end`, "contents reach out": (f) => `backdrop 14 12 26 18 0 1 ${f};fill 8 16 40 8 200,40,90,0.7 0;end`, "contents reach out, opacity": (f) => `backdrop 14 12 26 18 0 0.6 ${f};fill 8 16 40 8 200,40,90,0.7 0;${OVER};end`,
    "clip around": (f) => `clip 12 10 24 20 0;backdrop 6 6 40 30 0 1 ${f};${WHITE};end;end`, "round clip around": (f) => `clip 10 9 30 24 9;backdrop 6 6 40 30 0 1 ${f};${WHITE};end;end`, "clip before": (f) => `clip 12 10 24 20 0;${A};end;backdrop 6 6 40 30 0 1 ${f};end`,
    "in a group": (f) => `group 0.6;${A};backdrop 10 8 30 24 0 1 ${f};end;end`, "in a group, nothing": (f) => `group 0.6;backdrop 10 8 30 24 0 1 ${f};end;end`, "in a filter": (f) => `filter saturate 2;${A};backdrop 10 8 30 24 0 1 ${f};end;end`, "in a mask": (f) => `mask 6 6 40 30 90 ${FADE};${NOISE};backdrop 10 8 30 24 0 1 ${f};end;end`,
    "in a group in a clip": (f) => `clip 12 10 24 20 0;group 0.6;${A};${OVER};backdrop 6 6 40 30 0 1 ${f};end;end;end`, "two": (f) => `backdrop 6 6 30 24 0 1 ${f};end;backdrop 20 14 30 24 0 1 ${f};end`, "one in another": (f) => `backdrop 6 6 40 30 0 1 ${f};${A};backdrop 12 10 26 20 0 1 ${f};end;end`,
    "moved": (f) => `move 1 0 0 1 3 2;backdrop 6 6 40 30 0 1 ${f};${WHITE};end;end`, "moved by parts": (f) => `move 1 0 0 1 0.3 0.6;backdrop 6 6 40 30 0 1 ${f};${WHITE};${OVER};end;end`, "moved back by parts": (f) => `move 1 0 0 1 -0.3 -1.8;backdrop 6 6 40 30 0 1 ${f};${WHITE};${OVER};end;end`,
    "moved by parts, image": (f) => `move 1 0 0 1 0.4 0;backdrop 6 6 40 30 0 1 ${f};${NOISE};end;end`, "moved by parts, opacity": (f) => `move 1 0 0 1 0.4 0.1;backdrop 6 6 40 30 0 0.6 ${f};${WHITE};${OVER};end;end`, "moved by parts, text": (f) => `move 1 0 0 1 0.4 0;backdrop 6 6 40 30 0 1 ${f};text 6 28 20 200,40,90,1 Hago;end;end`, "moved by parts, round": (f) => `move 1 0 0 1 0.4 0.7;backdrop 6 6 40 30 9 1 ${f};fill 6 6 40 30 255,255,255,0.4 9;end;end`,
    "smaller": (f) => `move 0.9 0 0 0.9 0 0;backdrop 10 10 40 30 0 1 ${f};fill 10 10 40 30 255,255,255,0.4 0;end;end`, "smaller, between pixels": (f) => `move 0.9 0 0 0.9 1 2;backdrop 7 6 40 30 0 1 ${f};fill 7 6 40 30 255,255,255,0.4 0;end;end`, "smaller, odd size": (f) => `move 0.9 0 0 0.9 1 2;backdrop 7 6 37 27 0 1 ${f};fill 7 6 37 27 255,255,255,0.4 0;end;end`, "smaller, round": (f) => `move 0.9 0 0 0.9 1 2;backdrop 6 6 40 40 20 1 ${f};fill 6 6 40 40 255,255,255,0.4 20;end;end`,
    "larger": (f) => `move 1.3 0 0 1.3 -4 -3;backdrop 10 10 30 20 0 1 ${f};fill 10 10 30 20 255,255,255,0.4 0;end;end`, "larger, odd size": (f) => `move 1.3 0 0 1.3 -4 -3;backdrop 9 7 27 21 0 1 ${f};fill 9 7 27 21 255,255,255,0.4 0;end;end`, "half": (f) => `move 0.5 0 0 0.5 5 5;backdrop 11 10 60 44 0 1 ${f};end;end`, "drawn before in a scale": (f) => `move 0.9 0 0 0.9 1 2;${A};clip 9 9 40 30 0;${OVER};backdrop 6 6 40 30 0 1 ${f};end;end;end`,
    "a scale in it": (f) => `backdrop 6 6 40 30 0 1 ${f};move 1.3 0 0 1.3 -4 -3;${A};${OVER};end;end`, "a filter in it": (f) => `backdrop 6 6 40 30 0 1 ${f};filter grayscale 1;${A};end;end`,
  }).flatMap(([name, make]) => glass.map((f) => [`${name}, ${f}`, make(f)])),
];

// Cards that cut what is in them, between two pixels, with glass in them.
const rounds = () => Object.entries({ "still": "move 1 0 0 1 0 0", "moved": "move 1 0 0 1 0.3 0.6", "moved back": "move 1 0 0 1 -0.9 -0.4" }).flatMap(([how, move]) => Object.entries({
  "9 around 3": ["8 7 38 28 9", "8 7 38 28 3"], "3 around 9": ["8 7 38 28 3", "8 7 38 28 9"], "9 around 9": ["8 7 38 28 9", "8 7 38 28 9"], "14 around 6": ["8 7 38 28 14", "8 7 38 28 6"],
  "9 around a smaller 5": ["8 7 38 28 9", "11 9 30 21 5"], "4 around a smaller 10": ["8 7 38 28 4", "11 9 30 21 10"], "3 around 7 around 12": ["8 7 38 28 3", "8 7 38 28 7", "8 7 38 28 12"],
  "4 around a square around 11": ["8 7 38 28 4", "10 7 32 28 0", "8 7 38 28 11"],
}).flatMap(([which, clips]) => Object.entries({ "fill": ["fill 8 7 38 28 255,255,255,0.7 0"], "two things": ["fill 8 7 38 28 255,255,255,0.4 0", "fill 10 8 14 12 200,40,90,1 0"], "nothing": [], "text": ["fill 8 7 38 28 255,255,255,0.4 0", "text 10 27 16 0,0,0,1 Hago"] })
  .map(([what, things]) => [`${how}, ${which}, ${what}`, [move, ...clips.map((c) => `clip ${c}`), "backdrop 8 7 38 28 0 1 blur 3", ...things, "end", ...clips.map(() => "end"), "end"].join(";")])));

const cards = () => Object.entries({ "moved": "move 1 0 0 1 0.3 0.6", "moved back": "move 1 0 0 1 -0.9 -0.4", "smaller": "move 0.9 0 0 0.9 1 2", "larger": "move 1.13 0 0 1.13 -4 -3" }).flatMap(([how, move]) => [0, 7, -1].flatMap((radius) => Object.entries({
  "glass fills it": "backdrop 10 8 32 24 0 1 blur 3;fill 10 8 32 24 255,255,255,0.4 0;end", "glass fills it, two things": "backdrop 10 8 32 24 0 1 blur 3;fill 10 8 32 24 255,255,255,0.4 0;fill 14 12 10 10 200,40,90,1 0;end", "glass at the right": "fill 10 8 6 24 200,40,90,1 0;backdrop 16 8 26 24 0 1 blur 3;fill 16 8 26 24 255,255,255,0.4 0;end",
  "glass at the right, text": "fill 10 8 6 24 200,40,90,1 0;backdrop 16 8 26 24 0 1 blur 3;fill 16 8 26 24 255,255,255,0.4 0;text 14 28 20 0,0,0,1 H;end", "glass inside": "fill 10 8 32 24 200,40,90,0.7 0;backdrop 15 13 20 12 0 1 blur 3;fill 15 13 20 12 255,255,255,0.4 0;end", "empty glass": "fill 10 8 32 24 200,40,90,0.7 0;backdrop 10 8 32 24 0 1 blur 3;end", "glass sticks out": "backdrop 4 4 48 34 0 1 blur 3;fill 4 4 48 34 255,255,255,0.4 0;end",
  "text in a group": "group 0.6;fill 10 8 32 24 200,40,90,0.7 0;backdrop 15 13 20 12 0 1 blur 3;fill 15 13 20 12 255,255,255,0.4 0;end;text 14 28 20 0,0,0,1 H;end", "text": "backdrop 10 8 32 24 0 1 blur 3;fill 10 8 32 24 255,255,255,0.4 0;text 14 28 20 0,0,0,1 H;end",
  "image fills glass": "backdrop 10 8 32 24 0 1 blur 3;fill 10 8 32 24 255,255,255,0.4 0;image 8 8 37 24 alpha;end", "faint glass": "backdrop 10 8 32 24 0 0.6 blur 3;fill 10 8 32 24 255,255,255,0.4 0;end",
  "group": "group 0.6;fill 10 8 32 24 200,40,90,0.7 0;backdrop 15 13 20 12 0 1 grayscale 1;end;end", "group, glass fills it": "group 0.6;fill 10 8 32 24 200,40,90,0.7 0;backdrop 10 8 32 24 0 1 grayscale 1;fill 10 8 32 24 255,255,255,0.4 0;end;end",
}).flatMap(([what, d]) => {
  const name = `${how}, ${radius < 0 ? "open" : radius ? "round" : "square"}, ${what}`, [cut, end] = radius < 0 ? ["", ""] : [`clip 10 8 32 24 ${radius};`, ";end"];
  return [[name, `${move};${cut}${d}${end};end`], ...(/group/.test(what) || how === "moved back" ? [] : [[`${name}, group around`, `${move};group 0.7;${cut}${d}${end};end;end`]])];
})));

// Boxes at ten parts of a pixel, and as many for their size. The upper edge and the height take the same parts in another order.
const PARTS = [0, 0.125, 0.25, 0.375, 0.484375, 0.5, 0.515625, 0.625, 0.75, 0.875];
const panes = () => {
  const every = PARTS.flatMap((_, i) => PARTS.map((_, j) => [i, j])), look = (n) => ["-", "255,255,255,0.4", "200,40,90,0.7"][n % 3];
  const pane = (i, j, n) => `pane ${8 + PARTS[i]} ${6 + PARTS[(i * 3 + j + 1) % 10]} ${30 + PARTS[j]} ${24 + PARTS[(j * 7 + i + 2) % 10]} ${n % 4 === 3 ? 7 : 0} ${n % 5 === 4 ? 0.6 : 1} ${look(n)} ${(i + j) % 2 ? "blur 3" : "grayscale 1"}`;
  const at = (i, j) => `${PARTS[i]} ${PARTS[j]}`;
  // Round corners are in the name, because they also differ without a backdrop.
  const named = (how, i, j, n, before, inside = "") => [`${how}, ${n % 4 === 3 ? "round" : "square"}, ${at(i, j)}`, `${before}${pane(i, j, n)}${inside};end${before && ";end"}`];
  return [
    ...every.map(([i, j]) => (i % 2 ? named("still", i, j, i * 3 + j, "") : named("moved", i, j, i * 3 + j, "move 1 0 0 1 3 2;"))),
    ...every.map(([i, j]) => ((i + j) % 4 < 2 ? named("moved by parts", i, j, i + j * 3, "move 1 0 0 1 0.3 0.6;") : (i + j) % 4 === 2 ? named("smaller", i, j, i + j * 3, "move 0.9 0 0 0.9 1 2;") : named("larger", i, j, i + j * 3, "move 1.25 0 0 1.25 -4 -3;"))),
    ...every.filter(([i, j]) => (i * 7 + j) % 5 < 2).map(([i, j], n) => named(["child at the right", "child below", "child at the left", "child inside"][n % 4], i, j, n, "", `;fill ${["30 12 16 8", "14 24 9 14", "2 12 16 8", "14 12 9 8"][n % 4]} 0,120,60,1 0`)),
  ];
};

// What such an element draws itself. Two of them draw nothing that can be seen.
const LOOKS = {
  "clear-border": "border:2px solid transparent", "clear-shadow": "box-shadow:inset 0 0 4px rgba(0,0,0,0)", border: "border:2px solid rgba(255,255,255,0.4)", lines: "border:solid rgb(200,40,90);border-width:2px 0",
  line: "border-right:2px solid rgb(200,40,90)", "faint-line": "border-right:2px solid rgba(200,40,90,0.5)", "line-on-colour": "border-right:2px solid rgb(200,40,90);background:rgba(255,255,255,0.4)", gradient: "background:linear-gradient(90deg,rgba(255,255,255,0.1),rgba(200,40,90,0.7))",
};
const framed = () => PARTS.flatMap((_, i) => PARTS.flatMap((_, j) => [0, 1].map((k) => {
  const look = [...Object.keys(LOOKS), "round"][(i + j * 3 + k * 4) % 9], move = (i + j + k) % 2 ? "move 1 0 0 1 3 2;" : "";
  const place = `${8 + PARTS[i]} ${6 + PARTS[(i * 3 + j + 1) % 10]} ${30 + PARTS[j]} ${24 + PARTS[(j * 7 + i + 2) % 10]}`;
  return [`${move ? "moved" : "still"}, ${look}, ${PARTS[i]} ${PARTS[j]}`, `${move}framed ${place} ${look === "round" ? 7 : 0} ${look === "round" ? "border" : look} ${(i + k) % 2 ? "blur 3" : "grayscale 1"};end${move && ";end"}`];
})));

const MODES = ["screen", "multiply", "luminosity", "overlay", "difference", "darken", "lighten"];
const TEXT = "text 6 28 20 200,40,90,1 Hago";
const blends = () => [
  ...Object.entries({ "fill": A, "opaque fill": B, "round fill": "fill 6 6 40 30 200,40,90,0.7 9", "ring": "ring 6 6 40 30 200,40,90,0.7 9 5", "run": "run 6 6 40 30 255,128,0,0.3 0,128,255,0.9", "image": NOISE, "stretched image": "image 5 5 42 31 even", "text": TEXT, "two fills": `${A};${OVER}` })
    .flatMap(([name, d]) => MODES.flatMap((m) => [[`${name}, ${m}`, `blend ${m} 1;${d};end`], [`${name}, ${m}, opacity`, `blend ${m} 0.6;${d};end`]])),
  ...Object.entries({
    "in an opacity": (m) => `group 0.6;${B};${m};${A};end;end`, "in a group": (m) => `whole;${B};${m};${A};end;end`, "alone in a group": (m) => `whole;${m};${A};end;end`, "in a filter": (m) => `filter saturate 0.4;${NOISE};${m};${OVER};end;end`, "in a mask": (m) => `mask 6 6 40 30 90 ${FADE};${NOISE};${m};${OVER};end;end`,
    "in an element with a mode": (m) => `${m};${NOISE};${m};${OVER};end;end`, "one after another": (m) => `${m};${A};end;${m};${OVER};end`, "under a fill": (m) => `${m};${A};end;${OVER}`,
    "clip around": (m) => `clip 10 9 30 22 0;${m};${A};${OVER};end;end`, "round clip around": (m) => `clip 10 9 30 24 9;${m};${NOISE};end;end`, "clip between px around": (m) => `move 1 0 0 1 0.3 0.4;whole;${NOISE};clip 10 9 30 22 0;${m};${B};end;end;end;end`, "round clip inside": (m) => `${m};clip 10 9 30 24 9;${NOISE};end;end`,
    "filter inside": (m) => `${m};filter grayscale 1;${NOISE};end;end`, "blur inside": (m) => `${m};filter blur 2.4;${SMALL};end;end`, "blur inside, opacity": (m) => `${m.slice(0, -1)}0.6;filter blur 2.4;${SMALL};end;end`, "mask inside": (m) => `${m};mask 6 6 40 30 90 ${FADE};${NOISE};end;end`,
    "moved": (m) => `${m};move 1 0 0 1 0.3 0.4;${NOISE};end;end`, "scaled": (m) => `${m};move 1.3 0 0 1.3 -4 -3;${A};${OVER};end;end`, "turned": (m) => `${m};move ${TURNED};${A};${OVER};end;end`, "in a turned group": (m) => `move ${TURNED};whole;${NOISE};${m};${OVER};end;end;end`,
  }).flatMap(([name, make]) => [...MODES.slice(0, 3), "darken"].map((m) => [`${name}, ${m}`, make(`blend ${m} 1`)])),
];

// A blur in an element that is turned, around one box. Large ones reach far out of the page.
const TURNS = { "5 degrees": [5, 1, 4, -2], "28 degrees": [28, 1, 16, -6], "-14 degrees": [-14, 1, -4, 9], "45 degrees": [45, 1, 28, -10], "a quarter": [90, 1, 46, 2], "half": [180, 1, 53, 42], "20 degrees, smaller": [20, 0.8, 16, 0], "-33 degrees, larger": [-33, 1.35, -12, 18], "7 degrees, half as large": [7, 0.5, 14, 9] };
const turned = ([angle, scale, x, y]) => { const [c, s] = [Math.cos, Math.sin].map((f) => +(f(angle * Math.PI / 180) * scale).toFixed(6)); return `move ${c} ${s} ${-s || 0} ${c} ${x} ${y}`; };
const BOXES = { "fill": A, "opaque fill": "fill 12 9 28 22 30,220,120,1 0", "round fill": "fill 9 6 34 28 200,40,90,0.9 9", "run": "run 8 6 36 30 255,128,0,1 0,128,255,0", "round run": "run 8 6 38 28 160,210,255,0.8 160,210,255,0 14", "yellow fill": "fill 11 9 28 20 250,240,60,1 0" };
const turnedBlurs = () => [
  ...Object.entries(BOXES).flatMap(([name, d]) => [0.6, 1, 1.7, 2.5, 4, 6, 9].map((v) => [`${name}, blur ${v}`, `${turned(TURNS["28 degrees"])};filter blur ${v};${d};end;end`])),
  ...Object.entries(TURNS).flatMap(([name, t]) => ["opaque fill", "round run", "yellow fill"].flatMap((d) => [1.5, 5].map((v) => [`${d}, ${name}, blur ${v}`, `${turned(t)};filter blur ${v};${BOXES[d]};end;end`]))),
  ...[["ray", "run -40 -60 160 500 160,210,255,0.14 160,210,255,0 80"], ["strong ray", "run 5 -6 180 300 255,240,90,1 40,90,255,0 90"], ["large fill", "fill 20 12 300 200 200,40,90,1 0"], ["large round fill", "fill 14 8 240 160 90,240,120,1 60"]].flatMap(([name, d]) => [12, 36].flatMap((v) => ["5 degrees", "28 degrees", "-14 degrees"].map((t) => [`${name}, ${t}, blur ${v}`, `${turned(TURNS[t])};filter blur ${v};${d};end;end`]))),
  ...Object.entries({ "group around": "group 0.6", "mode around": "blend screen 1", "mode and opacity around": "blend screen 0.55", "multiply around": "blend multiply 1", "clip around": "clip 10 9 30 22 0", "round clip around": "clip 10 9 30 24 9" }).flatMap(([name, a]) => ["opaque fill", "round run"].flatMap((d) => [1.5, 5].map((v) => [`${d}, ${name}, blur ${v}`, `${a};${turned(TURNS["-14 degrees"])};filter blur ${v};${BOXES[d]};end;end;end`]))),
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
  // With BACKDROPS=1 there is a backdrop-filter in place of a filter, over one more drawing. Without it the element is a group.
  const behind = () => {
    const at = `${below(20) - 4} ${below(16) - 4} ${16 + below(30)} ${14 + below(24)}`, many = pick([[`blur ${part(0.5, 8)}`], [`blur ${part(0.5, 8)}`, `saturate ${pick([0.5, 1.5, 1.8])}`], [`brightness ${pick([0.7, 1.2])}`]]).join(" "), opacity = pick([1, 1, 1, 0.8, 0.4]), radius = pick([0, 0, 0, 7]);
    return process.env.CONTROL ? [`group ${opacity === 1 ? 0.999 : opacity}`] : [`backdrop ${at} ${radius} ${opacity} ${many}`];
  };
  const around = () => pick([null, null, () => `clip ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} 0`, () => `group 0.${1 + below(9)}`, () => `move 1 0 0 1 ${below(12)} ${below(8)}`, () => `move 1.${below(6)} 0 0 1.${below(6)} -4 -3`]);
  // With CARDS=1 or CARDS=inside too, all of it lies in a box with `overflow: hidden` that is between two pixels, often in a group.
  const card = () => {
    const scale = pick([1, 1, 1, 0.9, 1.05, 1.13]);
    return [`move ${scale} 0 0 ${scale} ${part(-4, 4)} ${part(-3, 3)}`, pick([null, null, `group 0.${1 + below(9)}`]), `clip ${2 + below(12)} ${2 + below(9)} ${24 + below(20)} ${20 + below(14)} ${pick([0, 0, 0, 7])}`, pick([null, null, `group 0.${1 + below(9)}`])].filter(Boolean);
  };
  return Array.from({ length: 400 }, (_, i) => {
    if (process.env.TURNED) {
      // Every fourth box is much larger than the page. The others lie in it, more or less.
      const large = !below(4), scale = pick([1, 1, 1, part(0.4, 1), part(1, 2)]), t = [pick([below(360), below(61) - 30]), scale, part(5, 50), part(5, 40)], size = large ? [80 + below(240), 80 + below(400)] : [6 + below(40), 6 + below(34)];
      // CSS moves a box to whole pixels before it is drawn.
      const at = size.map((n) => -below(n + 1)), radius = pick([0, 0, below(Math.min(...size) / 2 + 1), Math.floor(Math.min(...size) / 2)]), where = `${at.join(" ")} ${size.join(" ")}`;
      const outer = pick([null, null, null, `group 0.${1 + below(9)}`, `blend ${pick(MODES)} ${pick([1, part(0.1, 1)])}`, `clip ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} ${pick([0, 0, 7])}`, `path ${part(2, 14)} ${part(2, 10)} ${part(20, 40)} ${part(16, 30)} ${pick([0, 6])}`]);
      const all = [outer, turned(t), `filter blur ${large ? part(5, 40) : pick([part(0.5, 4), part(4, 14)])}`, below(2) ? `fill ${where} ${color()} ${radius}` : `run ${where} ${color()} ${color()} ${radius}`].filter(Boolean);
      return [`random ${seed} ${i}`, [...all, ...all.slice(1).map(() => "end")].join(";")];
    }
    if (process.env.BLENDS) {
      // A transform ends what an element mixes with. The list has a group for that, and CSS needs none.
      const scale = `0.${80 + below(20)}`, outer = pick([null, null, [`group 0.${1 + below(9)}`], ["whole"], [`move 1 0 0 1 ${part(-3, 3)} ${part(-3, 3)}`, "whole"], [`move ${scale} 0 0 ${scale} 3 2`, "whole"], [`move ${TURNED}`, "whole"], [`clip ${below(12)} ${below(9)} ${30 + below(20)} ${24 + below(16)} ${pick([0, 0, 7])}`]]) ?? [];
      const inner = pick([null, null, null, `filter ${pick(["grayscale", "saturate"])} ${pick([0.2, 0.7])}`, `filter blur ${part(1, 5)}`, mask()[0], `group 0.${1 + below(9)}`]);
      const inside = [`blend ${pick(MODES)} ${pick([1, 1, part(0.1, 1)])}`, inner].filter(Boolean), before = outer.length && below(3) ? [thing()] : [];
      const all = [...outer, ...before, ...inside, ...Array.from({ length: 1 + below(3) }, thing), ...inside.map(() => "end"), ...(below(4) ? [] : [thing()]), ...outer.map(() => "end")];
      return [`random ${seed} ${i}`, all.join(";")];
    }
    if (process.env.CARDS === "inside") {
      // Nothing reaches out of a card: the backdrop fills it or lies in it, and all else lies in one of the two.
      const scale = pick([1, 1, 1, 0.9, 1.05, 1.13]), whole = [4 + below(6), 3 + below(5), 30 + below(14), 24 + below(8)], within = ([x, y, w, h], least) => { const [a, b] = [least + below(w - least + 1), least + below(h - least + 1)]; return [x + below(w - a + 1), y + below(h - b + 1), a, b]; };
      const box = pick([whole, within(whole, 12)]), one = (b) => { const r = within(b, 5); return pick([`fill ${r.join(" ")} ${color()} 0`, `fill ${b.join(" ")} ${color()} 0`, `run ${r.join(" ")} ${color()} ${color()}`, `image ${r.join(" ")} even`, `fill ${r.join(" ")} ${color()} 3`, ...(b[2] > 18 && b[3] > 20 ? [`text ${b[0] + 2} ${b[1] + 17} 20 ${color()} H`] : [])]); };
      const [effect] = behind(), words = effect.split(" "), start = process.env.CONTROL ? effect : `backdrop ${box.join(" ")} ${words.slice(5).join(" ")}`;
      const all = [`move ${scale} 0 0 ${scale} ${part(-3, 3)} ${part(-2, 2)}`, pick([null, null, `group 0.${1 + below(9)}`]), `clip ${whole.join(" ")} ${pick([0, 0, 0, 7])}`, pick([null, null, null, `group 0.${1 + below(9)}`]), below(2) ? one(whole) : null, start].filter(Boolean), open = all.filter((p) => /^(move|clip|group|backdrop) /.test(p)).length;
      return [`random ${seed} ${i}`, [...all, ...Array.from({ length: 1 + below(3) }, () => one(box)), ...Array(open).fill("end")].join(";")];
    }
    if (process.env.CARDS) {
      // Every fourth has a second card with a backdrop in the first one.
      const second = below(4) ? [] : [...(below(2) ? [`move 1 0 0 1 ${below(4)} ${below(4)}`] : [`move 1 0 0 1 ${part(0, 4)} ${part(0, 4)}`]), `clip ${8 + below(8)} ${6 + below(8)} ${14 + below(16)} ${12 + below(10)} ${pick([0, 0, 5])}`, ...(below(2) ? [thing()] : [])];
      const all = [...card(), ...(below(2) ? [thing()] : []), ...second, ...behind()], open = all.filter((p) => /^(move|clip|group|backdrop) /.test(p)).length;
      return [`random ${seed} ${i}`, [...all, ...Array.from({ length: 1 + below(3) }, thing), ...Array(open).fill("end")].join(";")];
    }
    const [outer, inner] = [around(), around()], plain = process.env.CONTROL;
    const things = Array.from({ length: 1 + below(3) }, thing);
    const effect = process.env.BACKDROPS ? behind() : process.env.MASKS ? mask() : [`filter ${Array.from({ length: 1 + below(3) }, value).map((v) => (plain ? "brightness 1" : v)).join(" ")}`];
    const parts = [outer?.(), process.env.BACKDROPS && thing(), ...effect, inner?.(), ...things, inner && "end", ...effect.map(() => "end"), outer && "end"];
    return [`random ${seed} ${i}`, parts.filter(Boolean).join(";")];
  });
};
const wanted = process.argv[2];
const cases = !wanted ? list() : wanted === "blurs" ? blurs() : wanted === "masks" ? masks() : wanted === "backdrops" ? backdrops() : wanted === "cards" ? cards() : wanted === "rounds" ? rounds() : wanted === "panes" ? panes() : wanted === "framed" ? framed() : wanted === "blends" ? blends() : wanted === "turned-blurs" ? turnedBlurs() : random(Number(wanted));

const behindThings = wanted === "backdrops" || wanted === "cards" || wanted === "rounds" || wanted === "panes" || wanted === "framed" || wanted === "blends" || process.env.BLENDS || process.env.BACKDROPS;
const data = (type, file) => `url(data:${type};base64,${readFileSync(file).toString("base64")})`;
const picture = (name) => data("image/png", `${FOLDER}/noise-${name}.png`).slice(4, -1);
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const values = (name, value) => {
  if (name === "blur") return `${value}px`;
  if (name !== "drop-shadow") return value;
  const v = value.split(",");
  return `${v[0]}px ${v[1]}px ${v[2]}px rgba(${v.slice(3)})`;
};
const functions = (v) => v.map((w, i) => (i % 2 ? "" : `${w}(${values(w, v[i + 1])})`)).join(" ");
const html = (drawing) => drawing.split(";").map((part) => {
  const [kind, ...v] = part.split(" ");
  switch (kind) {
    case "fill": return box(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
    case "ring": return box(...v.slice(0, 4), `box-sizing:border-box;border:${v[6]}px solid rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
    case "run": return box(...v.slice(0, 4), `background:linear-gradient(90deg,rgba(${v[4]}),rgba(${v[5]}));border-radius:${v[6] ?? 0}px`, "</div>");
    case "image": return `<img src="${picture(v[4])}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px">`;
    // The line is as high as Poppins needs, so that the baseline is where the file says.
    case "text": return box(v[0], v[1] - v[2] * 1.05, 0, 0, `font:${v[2]}px/1.4 Poppins;color:rgba(${v[3]})`, `${v[4]}</div>`);
    case "blend": return box(0, 0, 0, 0, `mix-blend-mode:${v[0]};opacity:${v[1]}`);
    case "whole": return box(0, 0, 0, 0, "isolation:isolate");
    case "group": return box(0, 0, 0, 0, `opacity:${v[0]}`);
    case "filter": return box(0, 0, 0, 0, `filter:${functions(v)}`);
    // Chromium loses digits in `matrix(0.9, ...)` that it keeps in `scale(0.9)`, and a backdrop can then be one pixel off.
    case "move": return box(0, 0, 0, 0, `transform-origin:0 0;transform:${behindThings && +v[1] === 0 && +v[2] === 0 ? `translate(${v[4]}px,${v[5]}px) scale(${v[0]},${v[3]})` : `matrix(${v})`}`);
    // Inside, everything still counts from the corner of the page. A clip or a mask is two boxes, so its end closes two.
    case "mask": return box(...v.slice(0, 4), `mask-image:linear-gradient(${v[4]}deg,rgba(${v[5]}),rgba(${v[6]}))`, box(-v[0], -v[1], 0, 0, ""));
    case "backdrop": return box(...v.slice(0, 4), `opacity:${v[5]};border-radius:${v[4]}px;backdrop-filter:${functions(v.slice(6))}`, box(-v[0], -v[1], 0, 0, ""));
    case "pane": return box(...v.slice(0, 4), `opacity:${v[5]};border-radius:${v[4]}px;backdrop-filter:${functions(v.slice(7))}${v[6] === "-" ? "" : `;background:rgba(${v[6]})`}`, box(-v[0], -v[1], 0, 0, ""));
    case "framed": return box(...v.slice(0, 4), `box-sizing:border-box;border-radius:${v[4]}px;backdrop-filter:${functions(v.slice(6))};${LOOKS[v[5]]}`, box(-v[0], -v[1], 0, 0, ""));
    case "clip": return box(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`, box(-v[0], -v[1], 0, 0, ""));
    default: return "</div>";
  }
}).join("");
const close = (drawing) => {
  const open = [];
  return drawing.split(";").flatMap((part) => {
    const kind = part.split(" ")[0];
    if (["group", "filter", "move", "clip", "mask", "backdrop", "pane", "framed", "blend", "whole"].includes(kind)) open.push(kind);
    return kind === "end" && ["clip", "mask", "backdrop", "pane", "framed"].includes(open.pop()) ? ["end", "end"] : [part];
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
const name = !wanted ? "filters" : ["blurs", "masks", "backdrops", "cards", "rounds", "panes", "framed", "blends", "turned-blurs"].includes(wanted) ? wanted : `${process.env.TURNED ? "turned-blurs" : process.env.BLENDS ? "blends" : process.env.CARDS ? "cards" : process.env.BACKDROPS ? "backdrops" : process.env.MASKS ? "masks" : "filters"}-${wanted}`;
writeFileSync(`${OUT}/${name}.png`, PNG.sync.write(sheet, { colorType: 2 }));
// A text of 16 px gets its baseline at 26 on these pages, and not at 27: seen in the recording, whose picture was not changed.
if (name === "rounds") for (const c of cases) c[1] = c[1].replace("text 10 27 16", "text 10 26 16");
writeFileSync(`${OUT}/${name}.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
