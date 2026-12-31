// Records where Chromium draws a scaled, turned or skewed box in another way because of a box with `position: fixed`, for
// fixed_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_fixed_scales.mjs [seed] [count] [kinds] > pkg/scene/testdata/fixed-scales.jsonl
//
// Each line has the kind of the page, its HTML, and how it differs from the same page with `absolute` in place of `fixed`: the
// largest difference of a channel, the number of pixels that differ by more than 2, and if there are any,
// the lowest SSIM of a block of 32 by 32 pixels. The kinds go around. With `shapes` for `kinds` it takes only the second list:
// boxes of many looks that are moved by parts of a pixel, mirrored, or turned by a quarter. With `nested` it makes random pages
// that have a fixed box in another one, and boxes with and without a transform before, in and after the two. With `pairs` a text is
// in two boxes with a transform, beside a fixed box. For both, `moved` says whether a text is about the same if it is moved by a pixel.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { compareBox } from "../../../tools/reference/lib/compare.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const [seed = "20261231", count = "440", only = ""] = process.argv.slice(2);
let state = Number(seed);
const below = (n) => {
  state = Number((BigInt(state) * 48271n) % 2147483647n);
  return state % n;
};
const pick = (list) => list[below(list.length)];
const color = () => `background-color: rgb(${below(256)}, ${below(256)}, ${below(256)})`;
const change = () => pick(["scale(1.5)", "scale(0.8)", "scale(1.05)", "scaleX(1.2)", "rotate(90deg)", "rotate(20deg)", "rotate(-3deg)", "skewX(15deg)", "translate(3px, 2px) scale(0.9)"]);
const plain = () => pick(["translate(3px, 2px)", "translate(0.5px, 2.25px)", "scaleX(-1)", "rotate(180deg)", "scale(2)"]);
const box = (position, x, y, w, h, more, inside = "") => `<div style="position: ${position}; left: ${x}px; top: ${y}px; width: ${w}px; height: ${h}px; ${more}">${inside}</div>`;
const frame = (more, contents) => box("absolute", 0, 0, 200, 120, more, contents);
const inside = (text) => (text ? pick(["River gy", "one two", "Video"]) : box("absolute", 7, 9, 21, 13, color()));
// Over the middle of the frame, and small in a corner.
const wide = (more = "") => box("fixed", below(20), below(12), 160 + below(20), 90 + below(15), `${color()}${more}`);
const corner = () => box("fixed", 1 + below(6), 1 + below(6), 12, 10, color());
const changed = (position, text, more = "", how = change()) => box(position, 61 + below(20), 37 + below(12), 55 + below(6), 41 + below(6), `${color()}; color: #fff; transform: ${how}${more}`, inside(text));

const KINDS = {
  own: (t) => changed("fixed", t),
  "own in a holder": (t) => box("absolute", 5, 5, 180, 100, `${color()}; transform: translate(2px, 1px)`, changed("fixed", t)),
  over: (t) => wide() + changed("absolute", t),
  "over, apart": (t) => corner() + changed("absolute", t),
  "own, moved or mirrored": (t) => changed("fixed", t, "", plain()),
  "over, moved or mirrored": (t) => wide() + changed("absolute", t, "", plain()),
  under: (t) => changed("absolute", t) + wide("; opacity: 0.5"),
  "under, apart": (t) => changed("absolute", t) + corner(),
  "in the fixed box": (t) => box("fixed", 5, 5, 180, 100, color(), changed("absolute", t)),
  "over, in a still box": (t) => wide() + box("absolute", 0, 0, 190, 110, "", changed("absolute", t)),
  "over, in a moved box": (t) => wide() + box("absolute", 0, 0, 190, 110, "transform: translate(3px, 2px)", changed("absolute", t)),
  "over, in a scaled box": (t) => wide() + box("absolute", 0, 0, 190, 110, "transform: scale(0.9)", box("absolute", 40, 30, 60, 40, color(), inside(t))),
  "over, faded": (t) => wide() + changed("absolute", t, "; opacity: 0.5"),
  "over, in a faded box": (t) => wide() + box("absolute", 0, 0, 190, 110, "opacity: 0.6", changed("absolute", t)),
  "over, cut off": (t) => wide() + box("absolute", 0, 0, 190, 110, "overflow: hidden", changed("absolute", t)),
  "both in a holder": (t) => box("absolute", 0, 0, 190, 110, "transform: translate(1px, 1px)", wide() + changed("absolute", t)),
  "fixed one in a holder": (t) => box("absolute", 0, 0, 190, 110, "transform: translate(1px, 1px)", wide()) + changed("absolute", t),
  "over an empty one": (t) => box("fixed", 5, 5, 180, 100, "") + changed("absolute", t),
  "in a fixed box over another": (t) => wide() + box("fixed", 5, 5, 180, 100, color(), changed("absolute", t)),
  "over one with z-index -1": (t) => box("absolute", 0, 0, 190, 110, "z-index: 0", wide("; z-index: -1") + `<div style="margin: 37px 0 0 61px; width: 55px; height: 41px; ${color()}; color: #fff; transform: ${change()}">${inside(t)}</div>`),
  "over, both in still boxes": (t) => box("absolute", 0, 0, 190, 110, "", wide()) + box("absolute", 0, 0, 190, 110, "", changed("absolute", t)),
  // What a real page has around everything: a box as large as the frame.
  "own, in a frame": (t) => frame("", changed("fixed", t)),
  "own, in a frame that cuts off": (t) => frame("overflow: hidden", changed("fixed", t)),
  "both in a frame": (t) => frame("", wide() + changed("absolute", t)),
  "both in a frame that cuts off": (t) => frame("overflow: hidden", wide() + changed("absolute", t)),
  "both in a flex frame": (t) => frame("display: flex; justify-content: center; align-items: center", wide() + `<div style="position: relative; width: 57px; height: 43px; flex-shrink: 0; ${color()}; color: #fff; transform: ${change()}">${inside(t)}</div>`),
  "in frames of their own": (t) => frame("", frame("", wide()) + frame("", changed("absolute", t))),
  "in frames with z-index": (t) => frame("", frame("z-index: 0", wide()) + frame("z-index: 1", changed("absolute", t))),
  "in painted frames": (t) => frame("", frame("", wide()) + frame("background-color: rgba(9, 9, 200, 0.2)", changed("absolute", t))),
  "under, in a frame": (t) => frame("", changed("absolute", t) + wide("; opacity: 0.5")),
  "over one outside of the frame": (t) => box("fixed", 300, 5, 80, 50, color()) + changed("absolute", t),
};

// In their own size with level edges.
// Many of the boxes stand between pixels.
const part = () => pick([0, 0, 0.5, 0.25, 0.37]);
const level = () => pick(["scaleX(-1)", "scaleY(-1)", "rotate(90deg)", "rotate(180deg)", "rotate(270deg)", "translate(0.5px, 2.25px)", "translate(0.4px, 0.3px)", "translate(3px, 2px)"]);
const LOOKS = {
  plain: () => ["", ""],
  gradient: () => [`; background-image: linear-gradient(${pick(["90deg", "30deg", "180deg"])}, #f00, #00f)`, ""],
  border: () => [`; border: ${1 + below(4)}px solid #222`, ""],
  "two borders": () => ["; border-left: 5px solid #222; border-top: 2px solid #0a0", ""],
  round: () => [`; border-radius: ${3 + below(18)}px`, ""],
  "round border": () => [`; border-radius: ${6 + below(9)}px; border: 2px solid #222`, ""],
  shadow: () => [`; box-shadow: ${below(4)}px ${below(4)}px ${2 + below(12)}px #000`, ""],
  "hard shadow": () => [`; box-shadow: ${1 + below(5)}px ${1 + below(5)}px 0 ${below(3)}px #000`, ""],
  "cut off": () => ["; overflow: hidden", box("absolute", 30, 20, 90, 60, color())],
  "cut off in a round box": () => [`; overflow: hidden; border-radius: ${3 + below(18)}px`, box("absolute", 30, 20, 90, 60, color())],
  faded: () => ["; opacity: 0.6", box("absolute", 9, 9, 20, 20, color())],
  "with a flat part": () => ["", box("absolute", 5 + below(20), 4 + below(12), 21, 13, color())],
  "with two parts": () => ["", box("absolute", 5 + part(), 4 + part(), 20 + part(), 13 + part(), color(), box("absolute", 3 + part(), 2 + part(), 9 + part(), 5 + part(), color()))],
  "with a part at the corner": () => ["", box("absolute", 0, 0, 21 + part(), 13 + part(), color())],
  "with a round part": () => ["", box("absolute", 9, 9, 20, 20, `${color()}; border-radius: 6px`)],
  "with a part between pixels": () => ["", box("absolute", 9.5, 9.25, 20.5, 20, color())],
  "with a scaled part": () => ["", box("absolute", 9, 9, 20, 20, `${color()}; transform: scale(1.3)`)],
  "with a turned part": () => ["", box("absolute", 9, 9, 20, 20, `${color()}; transform: rotate(20deg)`)],
  "with a moved part": () => ["", box("absolute", 9, 9, 20, 20, `${color()}; transform: translate(0.5px, 0.5px)`)],
};
const SHAPES = {};
for (const [name, look] of Object.entries(LOOKS)) {
  for (const place of ["own", "over"]) {
    SHAPES[`${place}, level, ${name}`] = () => {
      const [style, contents] = look();
      const [w, h] = pick([[60, 40], [61, 40], [60.5, 40.5], [57, 43]]);
      const one = box(place === "own" ? "fixed" : "absolute", 61 + below(20) + part(), 37 + below(12) + part(), w, h, `${color()}${style}; transform: ${level()}`, contents);
      return place === "own" ? one : wide() + one;
    };
  }
}
// The outer box starts at the corner of the frame or has a transform, so with `absolute` every box is at the same place.
const layer = () => pick(["", "", "", "; z-index: -1", "; z-index: 1", "; z-index: 5"]);
const turn = () => pick(["", "", "; transform: translate(3px, 4px)", `; transform: ${level()}`, `; transform: ${change()}`, `; transform: ${change()}`]);
const thing = (position, contents = "") => {
  const [style, more] = LOOKS[pick(Object.keys(LOOKS))]();
  return box(position, below(130) + part(), below(80) + part(), 20 + below(60), 12 + below(40), `${pick([color(), color(), "color: #123"])}${style}${layer()}${turn()}`, pick([more, more, "River gy", ""]) + contents);
};
const things = () => Array.from({ length: below(3) }, () => pick([
  () => thing("absolute"),
  () => thing("fixed"),
  () => thing("absolute", thing("absolute")),
  () => `<div style="width: ${30 + below(40)}px; margin: ${below(20)}px 0 0 ${below(90)}px; ${color()}${turn()}; opacity: ${pick([1, 0.8])}">one two</div>`,
])()).join("");
const pair = () => {
  const inner = () => things() + thing("fixed", pick(["", things()])) + things();
  const [style, w, h] = pick([[color(), 200, 120], ["", 200, 120], [color(), 90, 70], ["", 0, 0], [`${color()}; overflow: hidden`, 150, 90]]);
  if (below(3) > 0) return box("fixed", 0, 0, w, h, `${style}${layer()}`, pick([(t) => t, (t) => box("absolute", 0, 0, 190, 110, "", t)])(inner()));
  return box("fixed", below(40), below(30), 90 + below(60), 50 + below(50), `${color()}${layer()}; transform: ${pick([change, level])()}`, inner());
};
const onlyMoved = (html) => html.replace(/transform: [^;"]+/g, "transform: translate(3px, 4px)");
const NESTED = { nested: () => things() + pair() + things(), "nested, moved by whole pixels": () => onlyMoved(things() + pair() + things()), "nested, in a frame": () => frame("", things() + pair()) + things(), "nested, apart": () => pair() + frame(turn().slice(2), things() + thing("absolute")) };
// Two boxes with a transform, one in the other, and a text in the inner one.
const HOWS = ["translate(3px, 4px)", "scale(1.2) rotate(90deg)", "rotate(90deg) translate(0.5px, 0.25px)", "scaleX(-1) translate(0.4px, 0.5px)", "scale(1.5)", "rotate(20deg)", "translate(0.37px, 0px)", "rotate(90deg)", "rotate(180deg)", "rotate(270deg)", "scaleX(-1)", "scaleY(-1)", "scaleX(1.2)", "scale(0.8)", "translate(0.5px, 0.5px)"];
const two = (outer, inner) => box(outer, 30, 10, 140, 100, `${outer === "fixed" ? color() : ""}; transform: ${pick(HOWS)}`, box(inner, 40 + part(), 30 + part(), 60, 40, `background-color: #8cf; transform: ${pick(HOWS)}`, pick(["River gy", "one two", "Video"])));
const PAIRS = { "pair over a fixed box": () => box("fixed", 5, 5, 170, 100, color()) + two("absolute", "absolute"), "pair, outer one fixed": () => two("fixed", "absolute"), "pair, both fixed": () => two("fixed", "fixed") };
const kinds = { shapes: SHAPES, nested: NESTED, pairs: PAIRS }[only] ?? KINDS;
const names = Object.keys(kinds);

// The lowest SSIM of a block of 32 by 32 pixels, at every 8th pixel.
const worstBlock = (a, b) => {
  let worst = 1;
  for (let y = 0; y + 32 <= a.height; y += 8) for (let x = 0; x + 32 <= a.width; x += 8) worst = Math.min(worst, compareBox(a, b, { x, y, width: 32, height: 32 }).ssim);
  return Math.round(worst * 10000) / 10000;
};

// Whether a picture around a text is at least twice as near to the other one if that is moved by one or two pixels.
const isMoved = (a, b, [x0, y0, x1, y1]) => {
  if (x1 - x0 < 6 || y1 - y0 < 6) return false;
  const off = (dx, dy) => {
    let sum = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum += Math.abs(a.data[(y * a.width + x) * 4 + c] - b.data[((y + dy) * a.width + x + dx) * 4 + c]);
    return sum / ((x1 - x0) * (y1 - y0) * 3);
  };
  const still = off(0, 0);
  if (still <= 2) return false;
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (off(dx, dy) < still / 2) return true;
  return false;
};

const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url)).toString("base64");
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 200, height: 120 } });
const draw = async (html) => {
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${font}) } body { margin: 0; font: 12px Poppins }</style><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  places = JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("body *")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })));
  texts = await page.evaluate(() => {
    const [walk, range, out] = [document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), document.createRange(), []];
    while (walk.nextNode()) {
      range.selectNode(walk.currentNode);
      for (const r of range.getClientRects()) out.push([Math.max(3, Math.floor(r.left)), Math.max(3, Math.floor(r.top)), Math.min(197, Math.ceil(r.right)), Math.min(117, Math.ceil(r.bottom))]);
    }
    return out;
  });
  // A fixed box leaves the clips of the boxes that it does not refer to, an absolute one does not.
  leaves = await page.evaluate(() => [...document.querySelectorAll("body *")].some((e) => {
    if (e.style.position !== "fixed") return false;
    for (let up = e.parentElement; up && !up.style.transform; up = up.parentElement) if (up.style.overflow === "hidden") return true;
    return false;
  }));
  return PNG.sync.read(await page.screenshot());
};
let [places, leaves, texts] = ["", false, []];
const lines = [];
for (let i = 0; i < Number(count); i++) {
  const kind = names[Math.floor(i / 2) % names.length];
  const html = kinds[kind](i % 2 === 1);
  const one = await draw(html);
  const [before, isCut] = [places, leaves];
  // A fixed box is always a stacking context, so in the random pages the absolute one is made one too.
  const two = await draw(html.replaceAll("position: fixed", kinds === NESTED ? "position: absolute; z-index: 0" : "position: absolute"));
  if (kinds === NESTED && (isCut || before !== places)) {
    // Not the same page with `absolute`. Takes another one.
    i--;
    continue;
  }
  const [a, b] = [one.data, two.data];
  let [most, clear] = [0, 0];
  for (let k = 0; k < a.length; k += 4) {
    const off = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]));
    most = Math.max(most, off);
    if (off > 2) clear++;
  }
  lines.push(JSON.stringify({ kind: i % 2 === 1 && kinds === KINDS ? `${kind}, text` : kind, html, most, clear, block: most > 2 ? worstBlock(one, two) : 1, ...(kinds === NESTED || kinds === PAIRS ? { moved: texts.some((t) => isMoved(one, two, t)) } : {}) }));
}
console.log(lines.join("\n"));
await browser.close();
