// Makes random pages with `position: fixed`, and records what shows where in Chromium.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_fixed_pictures.mjs pictures <seed> <count>
//   node pkg/scene/testdata/record_fixed_pictures.mjs texts <seed> <count> > texts.txt
//   node pkg/scene/testdata/record_text.mjs again texts.txt
//   node pkg/scene/testdata/record_fixed_pictures.mjs absolute <seed> <count>
//
// "pictures" prints two lines per page of 160 by 96 px: the HTML, and the colours with the picture. All boxes start and end at
// multiples of 8 px, so each cell of 8 by 8 px has one colour. The picture has one character for each cell, row by row, and
// "0" is the first colour, the next in ASCII the second. "texts" prints only the HTML, for the other script. There each fixed box has its places set.
// "absolute" is "pictures" with `position: absolute` in place of `fixed`, to see which differences are not about `fixed`.
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const [part, seed, count] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
const [WIDTH, HEIGHT, CELL] = [160, 96, 8];
let state = seed >>> 0;
const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;
const cells = (from, to) => `${CELL * (from + Math.floor(next() * (to - from + 1)))}px`;
const COLORS = ["#c0392b", "#2f6f7a", "#e0a030", "#2e8b57", "#6a4c93", "#12282e", "#f08080", "#4169e1"];
const POSITIONS = ["", "", "relative", "absolute", "fixed", "fixed", "fixed"];

function box(depth) {
  // A flex item that shrinks would end between two cells.
  const s = ["flex-shrink: 0"];
  const position = pick(POSITIONS);
  if (position) s.push(`position: ${position}`);
  if (position === "fixed" && some(0.15)) s.push("inset: 0");
  else if (position) {
    if (some(0.6)) s.push(`${pick(["left", "left", "right"])}: ${cells(-1, 10)}`);
    if (some(0.6)) s.push(`${pick(["top", "top", "bottom"])}: ${cells(-1, 6)}`);
  }
  s.push(`width: ${some(0.1) ? "100%" : cells(2, 12)}`, `height: ${some(0.1) ? "100%" : cells(1, 8)}`);
  if (some(0.85)) s.push(`background-color: ${pick(COLORS)}`);
  if (some(0.35)) s.push("overflow: hidden");
  if (some(0.12)) s.push("opacity: 0.5");
  if (some(0.2)) s.push(`z-index: ${pick(["-1", "0", "1", "2"])}`);
  if (some(0.15)) s.push(`transform: translate(${cells(-3, 5)}, ${cells(-2, 3)})`);
  if (some(0.15)) s.push("display: flex");
  const inner = depth > 3 ? "" : Array.from({ length: pick([0, 1, 1, 2, 2, 3]) }, () => box(depth + 1)).join("");
  return `<div style="${s.join("; ")}">${inner}</div>`;
}

function words(most) {
  return Array.from({ length: 1 + Math.floor(next() * most) }, () => pick(["river", "a", "lantern", "AV", "To", "Ada", "x", "once,", "Wave", "12"])).join(" ");
}

function fixed(depth) {
  const s = ["position: fixed"];
  if (some(0.2)) s.push("inset: 0");
  else s.push(`${pick(["left", "right"])}: ${pick(["0", "20px", "33.3px", "10%", "-5px"])}`, `${pick(["top", "bottom"])}: ${pick(["0", "12px", "7.7px", "25%"])}`);
  if (some(0.4)) s.push(`width: ${pick(["40px", "90.5px", "30%", "100%"])}`);
  if (some(0.2)) s.push("padding: 2px 5px");
  if (some(0.2)) s.push("font-size: 13.3px");
  if (some(0.2)) s.push("text-align: center");
  if (some(0.2)) s.push("overflow: hidden");
  if (some(0.15)) s.push("display: flex; justify-content: center");
  const tag = pick(["span", "div"]);
  return `<${tag} style="${s.join("; ")}">${depth > 1 ? words(4) : line(depth + 1)}</${tag}>`;
}

function line(depth) {
  let out = "";
  for (let n = pick([1, 2, 2, 3]); n > 0; n--) {
    out += words(5) + pick([" ", " ", ""]);
    if (some(0.5)) out += fixed(depth) + pick([" ", ""]);
    if (some(0.3) && depth < 3) out += `<span style="${pick(["", "position: relative; left: 5px; top: -3px", "opacity: 0.5", "font-size: 24px"])}">${line(depth + 1)}</span>${pick([" ", ""])}`;
  }
  return out;
}

function text() {
  const style = `font-family: 'PT Serif'; font-size: ${pick(["20px", "16px", "13.3px", "11px"])}; width: ${pick(["60px", "150px", "300px", "233.3px"])}${pick(["", "", "; position: relative; left: 40px", "; transform: translate(0px, 0px)", "; transform: translate(0px, 0px); border: 3px solid #333333; padding: 6px", "; overflow: hidden", "; display: flex"])}`;
  return `<div style="position: relative; width: 640px; height: 360px"><div style="${style}">${pick(["", '<div style="height: 9px"></div>'])}<div style="">${line(0)}</div>${some(0.3) ? fixed(0) : ""}</div></div>`;
}

const page_ = () => `<div style="position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; background-color: #ffffff">${box(0)}${box(0)}${box(0)}</div>`;
const pages = Array.from({ length: count }, () => { let html; do html = part === "texts" ? text() : page_(); while (!html.includes("position: fixed")); return part === "absolute" ? html.replaceAll("position: fixed", "position: absolute") : html; });
if (part === "texts") console.log(pages.join("\n"));
else {
  const browser = await launch();
  const lines = new Array(count);
  let at = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.setContent('<!doctype html><html lang="en"><head><style>* { box-sizing: border-box } body { margin: 0 }</style></head><body></body></html>');
    while (at < count) {
      const i = at++;
      await page.evaluate((html) => { document.body.innerHTML = html; }, pages[i]);
      const { data } = PNG.sync.read(await page.screenshot());
      const colors = [];
      let picture = "";
      for (let y = 0; y < HEIGHT; y += CELL) for (let x = 0; x < WIDTH; x += CELL) {
        const color = (dx, dy) => data.subarray(((y + dy) * WIDTH + x + dx) * 4, ((y + dy) * WIDTH + x + dx) * 4 + 3).toString("hex");
        const middle = color(4, 4);
        for (let k = 0; k < CELL * CELL; k++) if (color(k % CELL, k >> 3) !== middle) throw new Error(`Two colours in the cell at ${x},${y}: ${pages[i]}`);
        if (!colors.includes(middle)) colors.push(middle);
        picture += String.fromCharCode(48 + colors.indexOf(middle));
      }
      if (colors.length > 75) throw new Error(`Too many colours: ${pages[i]}`);
      lines[i] = `${pages[i]}\n${colors.join(",")} ${picture}`;
    }
  }));
  console.log(lines.join("\n"));
  await browser.close();
}
