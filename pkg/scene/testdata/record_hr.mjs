// Records where Chromium puts <hr> elements in blocks, flex boxes and grids, for tags_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_hr.mjs <seed> <count>
//
// Two lines per layout: the HTML, and for each element x,y,width,height in 1/64 px, or - for one without a box.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
const [seed, count] = [Number(process.argv[2]), Number(process.argv[3])];
let state = seed >>> 0;
const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;
const maybe = (chance, name, values) => (some(chance) ? [`${name}: ${pick(values)}`] : []);
const el = (tag, style, inner) => `<${tag}${style.length ? ` style="${style.join("; ")}"` : ""}>${inner}</${tag}>`;

const rule = () => `<hr style="${[
  pick(["border: none", "border: 0", "border: 1px solid #ccc", "border-style: solid", "border: none; border-top: 1px solid #ccc", "border-width: 0", "border: 0; border-bottom: 3px solid red"]),
  ...maybe(0.4, "margin", ["0", "20px 0", "8px", "0 10px", "1em 0", "auto", "10px auto"]), ...maybe(0.15, "margin-top", ["9px", "1em"]), ...maybe(0.45, "height", ["1px", "2px", "4.5px", "0"]),
  ...maybe(0.35, "width", ["100%", "60px", "50%", "0"]), ...maybe(0.2, "background-color", ["#333"]), ...maybe(0.15, "border-radius", ["2px"]), ...maybe(0.15, "font-size", ["10px", "2em"]),
  ...maybe(0.15, "flex", ["1", "0 0 auto"]), ...maybe(0.1, "align-self", ["center", "stretch"]), ...maybe(0.1, "box-sizing", ["border-box"]), ...maybe(0.08, "padding", ["3px"]), ...maybe(0.08, "min-width", ["30px"]),
].join("; ")}">`;
const block = () => el("div", [`height: ${pick(["10px", "24.6px"])}`, ...maybe(0.4, "width", ["80px", "40%"]), ...maybe(0.4, "margin", ["5px 0", "12px"])], "");
function scene() {
  const around = pick([[], [], ["display: flex", "flex-direction: column"], ["display: flex", "flex-direction: column", `align-items: ${pick(["center", "flex-start", "stretch"])}`], ["display: flex"], ["display: flex", "height: 90px"], ["display: flex", "flex-direction: column", "height: 200px"]]);
  const inner = Array.from({ length: 1 + Math.floor(next() * 4) }, () => (some(0.55) ? rule() : block())).join("") + rule();
  return el("div", ["position: relative", "width: 640px", "height: 360px", `font-size: ${pick(["16px", "14px", "13.3px"])}`], el("div", [...around, pick(["width: 300px", "width: 411.3px", "width: 80%", "position: absolute"]), ...maybe(0.4, "padding", ["10px", "3.3px"])], inner));
}
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href);
  const layouts = Array.from({ length: count }, scene);
  const boxes = await page.evaluate((layouts) => layouts.map((html) => {
    document.body.innerHTML = html;
    if (document.body.innerHTML !== html) throw new Error(`the browser reads it as another tree: ${html}`);
    return [...document.body.querySelectorAll("*")].map((e) => { const [b] = e.getClientRects(); return b ? [b.x, b.y, b.width, b.height].map((v) => v * 64).join(",") : "-"; }).join(" ");
  }), layouts);
  console.log(layouts.map((html, i) => `${html}\n${boxes[i]}`).join("\n"));
} finally { await browser.close(); }
