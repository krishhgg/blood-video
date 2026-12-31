// Records whether Chromium draws a box with `overflow: auto` or `scroll` whose contents are larger than it like one with
// `overflow: hidden`, for scrolling_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_scrolled.mjs [seed] [count] [fits] > pkg/scene/testdata/scrolled.jsonl
//
// With `fits`, the contents are not larger than the box instead. Each line has the kind of the page, its HTML, the directions in
// which it can scroll, whether the box has the same size with `hidden`, the largest difference of a channel, the number of pixels
// that differ, of those that differ by more than 2, and if there are any, the lowest SSIM of a block of 32 by 32 pixels. Playwright hides scroll bars, as Remotion does. The kinds go around, so
// that each has the same number of pages.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { compareBox } from "../../../tools/reference/lib/compare.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const [seed = "61218243", count = "270", fits = ""] = process.argv.slice(2);
let state = Number(seed);
const below = (n) => {
  state = Number((BigInt(state) * 48271n) % 2147483647n);
  return state % n;
};
const pick = (list) => list[below(list.length)];
const maybe = (n, text) => (below(n) === 0 ? text() : "");
const px = (least, most) => `${least + below(most - least + 1)}${pick(["", "", "", ".5", ".25"])}px`;
const color = () => `background-color: rgb(${below(256)}, ${below(256)}, ${below(256)})`;
const words = (n) => Array.from({ length: n }, () => pick(["one", "frame", "of", "Video", "gy", "quick"])).join(" ");
const html = (own, inside) => `<div style="${own.filter((s) => s !== "").join("; ")}">${inside}</div>`;

// What is special in the contents or the box, one at a time and once everything.
const KINDS = ["plain", "text", "padding", "round-box", "round-part", "border", "absolute", "fixed", "flex-item", "flex", "opacity", "part", "shadow", "gradient", "moved", "scaled", "turned", "text+moved", "text+scaled", "text+round-part", "own-moved", "own-scaled", "own-turned", "in-scaled", "in-turned", "own-faded", "nested", "text+own-moved", "text+own-scaled", "text+in-scaled", "text+nested", "image", "round-image", "mixed", "reversed", "text+reversed", "in-round", "in-clip", "text+in-round", "line", "line+round-part", "line+moved", "line+in-round", "line+own-moved", "text+fixed"];
const STILL = KINDS.slice(1, 17);
const part = (has, depth) => {
  const own = [color(), "flex-shrink: 0", `width: ${fits ? px(5, 32) : px(10, 160)}`, `height: ${fits ? px(4, 14) : px(6, 90)}`];
  if (has("padding")) own.push(`padding: ${px(1, 9)}`);
  if (has("round-part")) own.push(`border-radius: ${px(2, 30)}`);
  if (has("border")) own.push(`border: ${1 + below(4)}px solid #135`);
  if (has("absolute")) own.push(`position: absolute; ${pick(["left", "right"])}: ${pick(["", "-"])}${px(0, 30)}; ${pick(["top", "bottom"])}: ${pick(["", "-"])}${px(0, 30)}`);
  if (has("fixed")) own.push(`position: fixed; left: ${px(0, 150)}; top: ${px(0, 90)}`);
  if (has("opacity")) own.push(`opacity: ${pick(["0.3", "0.5", "0.8"])}`);
  if (has("part")) own.push(`margin-left: ${px(0, 9)}`, `margin-top: ${px(0, 9)}`);
  if (has("shadow")) own.push(`box-shadow: ${pick(["0 4px 8px #000", "3px 3px 0 #a00", "0 0 12px 2px rgba(0, 0, 200, 0.5)"])}`);
  if (has("gradient")) own.push(`background-image: ${pick(["linear-gradient(red, blue)", "linear-gradient(35deg, red 50%, lime 50%)"])}`);
  if (has("moved")) own.push(`transform: ${pick(["translate(4px, -3px)", "translateY(-50%)", "translate(0.5px, 7.25px)"])}`);
  if (has("scaled")) own.push(`transform: scale(${pick(["0.7", "1.2", "1.5"])})`);
  if (has("turned")) own.push(`transform: rotate(${pick(["20deg", "-3deg", "45deg"])})`);
  if (has("image") || has("round-image")) return `<img src="lantern.png" style="display: block; flex-shrink: 0; width: ${px(20, 160)}; height: ${px(20, 90)}; object-fit: ${pick(["cover", "contain", "fill"])}${has("round-image") ? `; border-radius: ${px(2, 30)}` : ""}" />`;
  // Images, inline blocks and elements with sides of their own among words.
  const among = () => pick([
    () => `<img src="lantern.png" style="width: ${px(8, 90)}; height: ${px(8, 50)}${has("round-part") ? `; border-radius: ${px(2, 20)}` : ""}" />`,
    () => `<span style="display: inline-block; ${color()}; width: ${px(8, 90)}; height: ${px(8, 40)}${has("round-part") ? `; border-radius: ${px(2, 20)}` : ""}${has("moved") ? "; transform: translate(4px, -3px)" : ""}">${words(1)}</span>`,
    () => `<span style="${color()}; padding: ${px(1, 9)}${has("round-part") ? `; border-radius: ${px(2, 20)}` : ""}${pick(["", "; position: relative; left: 12px", "; margin: 0 -7px"])}">${words(1 + below(5))}</span>`,
  ])();
  if (has("line")) return html(own.slice(0, 1).concat("flex-shrink: 0", maybe(2, () => `width: ${fits ? px(5, 32) : px(40, 180)}`)), Array.from({ length: 2 + below(4) }, () => (below(2) === 0 ? words(1 + below(3)) : among())).join(" "));
  const inside = depth > 0 && below(2) === 0 ? part(has, depth - 1) : has("text") ? words(1 + below(9)) : "";
  return html(own, inside);
};
const pageOf = (kind) => {
  const chosen = new Map(STILL.map((k) => [k, below(3) === 0]));
  const has = (k) => kind.split("+").includes(k) || (kind === "mixed" && chosen.get(k) && below(2) === 0);
  const own = [color(), `width: ${40 + below(120)}px`, `height: ${20 + below(70)}px`, pick(["overflow: auto", "overflow: scroll", "overflow-y: auto", "overflow-x: auto", "overflow-y: scroll", "overflow: hidden auto", "overflow: auto hidden", "overflow: hidden scroll"])];
  if (has("padding")) own.push(`padding: ${px(1, 12)}`);
  if (has("round-box")) own.push(`border-radius: ${px(4, 30)}`);
  if (has("border")) own.push(`border: ${1 + below(4)}px solid #000`);
  if (has("absolute") && below(2) === 0) own.push("position: relative");
  if (has("part")) own.push(`margin: ${px(0, 9)}`);
  if (has("flex")) own.push(`display: flex; flex-direction: ${pick(["row", "column", "row-reverse", "column-reverse"])}; justify-content: ${pick(["flex-start", "center", "flex-end"])}; align-items: ${pick(["flex-start", "center"])}`);
  if (has("reversed")) own.push(`display: flex; flex-flow: ${pick(["row-reverse", "column-reverse", "row wrap-reverse", "column wrap-reverse", "row-reverse wrap-reverse"])}; padding: ${pick([0, 0, 1, 2.25, 0.5])}px ${pick([0, 0, 1, 2.25, 0.5])}px 0 0`);
  if (has("flex-item")) own.push(`flex: ${pick(["1", "0 1 auto", "1 1 60px"])}`);
  if (has("own-moved")) own.push(`transform: ${pick(["translate(4px, -3px)", "translate(0.5px, 7.25px)", "translate(20%, 10%)"])}`);
  if (has("own-scaled")) own.push(`transform: scale(${pick(["0.7", "1.2", "1.05"])})`);
  if (has("own-turned")) own.push(`transform: rotate(${pick(["20deg", "-3deg", "90deg"])})`);
  if (has("own-faded")) own.push(`opacity: ${pick(["0.3", "0.5", "0.8"])}`);
  // A fixed box alone gives nothing to scroll.
  const still = !fits && (has("fixed") || has("absolute")) ? html([color(), "flex-shrink: 0", `width: ${px(100, 180)}`, `height: ${px(60, 110)}`], "") : "";
  const parts = Array.from({ length: 1 + below(3) }, () => part(has, 1)).join("");
  const box = html(own, still + (has("nested") ? html([color(), `width: ${60 + below(120)}px`, `height: ${30 + below(40)}px`, "overflow: auto", "flex-shrink: 0"], parts) + part(has, 0) : parts));
  if (has("in-scaled")) return html(["width: 200px", `transform: scale(${pick(["0.7", "1.1", "0.9"])})`], box);
  if (has("in-round")) return html([`width: ${px(90, 200)}`, `height: ${px(40, 120)}`, `border-radius: ${px(4, 40)}`, "overflow: hidden"], box);
  if (has("in-clip")) return html([`width: ${px(90, 200)}`, `height: ${px(40, 120)}`, "overflow: hidden"], box);
  if (has("in-turned")) return html(["width: 200px", `transform: rotate(${pick(["12deg", "-3deg", "90deg"])})`], box);
  return has("flex-item") ? `<div style="display: flex; flex-direction: ${pick(["row", "column"])}; width: 200px; height: 120px">${box}<div style="width: ${60 + below(100)}px; height: 30px; background-color: #ddd"></div></div>` : box;
};

// The lowest SSIM of a block of 32 by 32 pixels, at every 8th pixel.
const worstBlock = (a, b) => {
  let worst = 1;
  for (let y = 0; y + 32 <= a.height; y += 8) for (let x = 0; x + 32 <= a.width; x += 8) worst = Math.min(worst, compareBox(a, b, { x, y, width: 32, height: 32 }).ssim);
  return Math.round(worst * 10000) / 10000;
};

const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url)).toString("base64");
const lantern = `data:image/png;base64,${readFileSync(new URL("../../../fixtures/layout/lantern.png", import.meta.url)).toString("base64")}`;
const browser = await launch();
// A new page for each picture: after a change of the style Chromium keeps parts of the picture before.
const open = async (inside) => {
  const page = await browser.newPage({ viewport: { width: 240, height: 160 } });
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${font}) } body { margin: 0; font: 12px Poppins }</style><body>${inside.replaceAll("lantern.png", lantern)}</body></html>`);
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((e) => e.decode())]));
  return page;
};
const lines = [];
for (let tries = 0; lines.length < Number(count) && tries < Number(count) * 20; tries++) {
  const kind = KINDS[lines.length % KINDS.length];
  const inside = pageOf(kind);
  const page = await open(inside);
  // The first box that can scroll, and in the second page the same one.
  const look = (which) => {
    const all = [...document.querySelectorAll("div")];
    const at = which ?? all.findIndex((d) => /auto|scroll/.test(d.style.cssText));
    const e = all[at];
    const s = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return { at, scrolls: [s.overflowX !== "hidden" && e.scrollWidth > e.clientWidth, s.overflowY !== "hidden" && e.scrollHeight > e.clientHeight], area: [r.x, r.y, r.width, r.height].join(" ") };
  };
  const before = await page.evaluate(look);
  // Only those whose contents are larger, or only those where they fit.
  if (before.scrolls.includes(true) === (fits !== "")) {
    await page.close();
    continue;
  }
  const a = PNG.sync.read(await page.screenshot());
  const other = await open(inside.replace(/overflow(-[xy])?: [a-z ]+/g, "overflow: hidden"));
  const after = await other.evaluate(look, before.at);
  const b = PNG.sync.read(await other.screenshot());
  await Promise.all([page.close(), other.close()]);
  let [most, pixels, clear] = [0, 0, 0];
  for (let i = 0; i < a.data.length; i += 4) {
    const off = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    most = Math.max(most, off);
    if (off > 0) pixels++;
    if (off > 2) clear++;
  }
  lines.push(JSON.stringify({ kind, html: inside, scrolls: before.scrolls, same_size: before.area === after.area, most, pixels, clear, block: most > 2 ? worstBlock(a, b) : 1 }));
}
console.log(lines.join("\n"));
await browser.close();
