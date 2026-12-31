// Records what a box with `position: fixed` refers to, and where Chromium puts it in random layouts.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_fixed.mjs holders
//   node pkg/scene/testdata/record_fixed.mjs layouts <seed> <count>
//
// "holders" prints a table: the tag and the style of the element around, what the fixed box refers to ("element" or
// "frame"), and its `offsetParent`, `offsetLeft` and `offsetTop`.
// "layouts" prints two lines per layout: the HTML, and for each element x,y,width,height in 1/64 px.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
const [part, seed, count] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
const browser = await launch();
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href);
  return page;
};
if (part === "holders") {
  const names = ["transform", "translate", "rotate", "scale", "perspective", "transform-style", "filter", "backdrop-filter", "contain", "container-type", "content-visibility", "opacity", "z-index", "isolation", "overflow", "clip-path", "mask-image", "mix-blend-mode", "position", "left", "top", "will-change", "contents"];
  const styles = ["", "transform: none", "transform: translateX(0)", "transform: scale(1)", "transform: rotate(0deg)", "transform: translateZ(0)", "translate: none", "translate: 0px", "rotate: 0deg", "scale: 1", "perspective: 100px", "transform-style: preserve-3d",
    "filter: none", "filter: blur(0px)", "filter: brightness(1)", "backdrop-filter: blur(2px)", "contain: size", "contain: style", "contain: layout", "contain: paint", "contain: content", "contain: strict", "container-type: size", "container-type: inline-size", "content-visibility: auto",
    "opacity: 0.5", "z-index: 1", "isolation: isolate", "overflow: hidden", "overflow: clip", "clip-path: inset(0px)", "mask-image: linear-gradient(red, blue)", "mix-blend-mode: multiply", "position: relative", "position: fixed", "position: sticky", "position: sticky; left: 9px; top: 400px", "display: flex", "display: grid", "display: flow-root",
    "animation: turn 1s paused", "transition: transform 1s", ...names.map((n) => `will-change: ${n}`), "will-change: scroll-position"];
  const page = await open();
  const got = await page.evaluate((styles) => {
    document.head.insertAdjacentHTML("beforeend", "<style>@keyframes turn { from { rotate: 0deg } to { rotate: 9deg } }</style>");
    const out = [];
    for (const tag of ["div", "span"]) for (const style of styles) {
      document.body.innerHTML = `<div style="position: absolute; left: 100px; top: 50px; width: 400px; height: 200px; font: 20px 'PT Serif'"><${tag} id="around" style="${style}"><i id="box" style="position: fixed; left: 10px; top: 5px; width: 20px; height: 8px"></i>word</${tag}></div>`;
      const box = document.getElementById("box"), b = box.getBoundingClientRect();
      const place = b.x === 10 && b.y === 5 ? "frame" : b.x === 110 && b.y === 55 ? "element" : `${b.x},${b.y}`;
      out.push([tag, style, place, box.offsetParent ? box.offsetParent.id : "null", box.offsetLeft, box.offsetTop].join("\t"));
    }
    return out;
  }, styles);
  console.log(got.join("\n"));
} else {
  let state = seed >>> 0;
  const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (list) => list[Math.floor(next() * list.length)];
  const some = (chance) => next() < chance;
  const upTo = (n) => 1 + Math.floor(next() * n);
  const amount = () => pick(["0", "10px", "33.3px", "50%", "10%", "-7px"]);
  const size = (most) => pick([`${upTo(most)}px`, `${(next() * most).toFixed(2)}px`, "50%", "100%"]);
  const inner = (depth) => (depth > 4 ? "" : Array.from({ length: pick([0, 1, 1, 2, 2, 3]) }, () => box(depth + 1)).join(""));
  function box(depth) {
    const s = [], position = pick(["", "", "relative", "absolute", "fixed", "fixed"]);
    const add = (chance, name, value) => some(chance) && s.push(`${name}: ${value()}`);
    if (position) s.push(`position: ${position}`);
    if (position === "fixed" && some(0.25)) s.push("inset: 0");
    else if (position) for (const side of ["left", "top", "right", "bottom"]) add(0.35, side, amount);
    add(0.75, "width", () => size(250)); add(0.7, "height", () => size(150));
    add(0.2, "margin", () => pick(["4px", "3.3px 8px", "auto", "0 auto", "5%"]));
    add(0.2, "padding", () => pick(["4px", "2.5px 9px", "5%"])); add(0.2, "border", () => "3px solid #333333");
    add(0.15, "box-sizing", () => "border-box"); add(0.15, "overflow", () => "hidden"); add(0.1, "opacity", () => "0.5"); add(0.1, "z-index", () => pick(["1", "-1"]));
    add(0.08, "transform", () => pick(["translate(0px, 0px)", "scale(1)"])); add(0.08, "will-change", () => pick(["transform", "opacity", "scale"]));
    if (some(0.35)) { s.push("display: flex"); add(0.4, "flex-direction", () => "column"); add(0.4, "align-items", () => pick(["center", "flex-end", "flex-start"])); add(0.4, "justify-content", () => pick(["center", "flex-end", "space-between"])); add(0.2, "gap", () => "5px"); }
    else if (some(0.12)) s.push("display: grid", `grid-template-columns: ${pick(["1fr 1fr", "40px 1fr", "minmax(0, 1fr)"])}`);
    return `<div style="${s.join("; ")}">${inner(depth)}</div>`;
  }
  const layouts = Array.from({ length: count }, () => { let html; do html = `<div style="position: relative; width: 640px; height: 360px${pick(["", "", "; padding: 20px; box-sizing: border-box", "; display: flex"])}">${box(1)}${box(1)}</div>`; while (!html.includes("fixed")); return html; });
  const lines = new Array(count);
  let at = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    const page = await open();
    while (at < count) {
      const from = at; at += 100;
      const got = await page.evaluate((list) => list.map((html) => { document.body.innerHTML = html; return [...document.body.querySelectorAll("*")].map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(","); }).join(" "); }), layouts.slice(from, from + 100));
      got.forEach((boxes, i) => { lines[from + i] = `${layouts[from + i]}\n${boxes}`; });
    }
  }));
  console.log(lines.join("\n"));
}
await browser.close();
