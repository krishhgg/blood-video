// Records where Chromium draws a scaled, turned or skewed box in another way because of a box with `position: fixed`, for
// fixed_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_fixed_scales.mjs [seed] [count] > pkg/scene/testdata/fixed-scales.jsonl
//
// Each line has the kind of the page, its HTML, and how it differs from the same page with `absolute` in place of `fixed`: the
// largest difference of a channel, the number of pixels that differ by more than 2, and if there are any,
// the lowest SSIM of a block of 32 by 32 pixels. The kinds go around.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { compareBox } from "../../../tools/reference/lib/compare.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const [seed = "20261231", count = "440"] = process.argv.slice(2);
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
const names = Object.keys(KINDS);

// The lowest SSIM of a block of 32 by 32 pixels, at every 8th pixel.
const worstBlock = (a, b) => {
  let worst = 1;
  for (let y = 0; y + 32 <= a.height; y += 8) for (let x = 0; x + 32 <= a.width; x += 8) worst = Math.min(worst, compareBox(a, b, { x, y, width: 32, height: 32 }).ssim);
  return Math.round(worst * 10000) / 10000;
};

const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url)).toString("base64");
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 200, height: 120 } });
const draw = async (html) => {
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${font}) } body { margin: 0; font: 12px Poppins }</style><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  return PNG.sync.read(await page.screenshot());
};
const lines = [];
for (let i = 0; i < Number(count); i++) {
  const kind = names[Math.floor(i / 2) % names.length];
  const html = KINDS[kind](i % 2 === 1);
  const [one, two] = [await draw(html), await draw(html.replaceAll("position: fixed", "position: absolute"))];
  const [a, b] = [one.data, two.data];
  let [most, clear] = [0, 0];
  for (let k = 0; k < a.length; k += 4) {
    const off = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]));
    most = Math.max(most, off);
    if (off > 2) clear++;
  }
  lines.push(JSON.stringify({ kind: i % 2 === 1 ? `${kind}, text` : kind, html, most, clear, block: most > 2 ? worstBlock(one, two) : 1 }));
}
console.log(lines.join("\n"));
await browser.close();
