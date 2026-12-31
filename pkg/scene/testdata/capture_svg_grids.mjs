// Records where Chromium puts an <svg> that is itself an item of a grid, for grid_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/capture_svg_grids.mjs <kind> <seed> <count>
//
// "usual" has icons and drawings in grids as people write them, "wide" has the attributes, the `viewBox`, the styles and the grids in random
// combinations. Two lines for each grid, as in record_grid.mjs.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
const [kind, seed, count] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
let state = seed >>> 0;
const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;
const words = ["word", "The river keeps its own time", "Ada", "Total revenue", "12,345", "and the ferry waits"];
const styled = (list) => list.filter(Boolean).join("; ");

// Icons as icon libraries and Tailwind write them.
const icon = () => {
  const view = `viewBox="0 0 ${pick(["24 24", "24 24", "16 16", "20 20", "256 256", "32 24", "120 40"])}"`;
  const own = pick(['width="24" height="24"', 'width="24" height="24"', "", "", 'width="100%" height="100%"', 'width="48"', 'height="32"']);
  const size = pick(["", "", "width: 16px; height: 16px", "width: 24px; height: 24px", "width: 48px; height: 48px", "width: 100%", "width: 100%; height: 100%", "width: 100%; height: auto", "width: 50%; height: 50%", "height: 100%", "width: 40px", "height: 32px"]);
  return `<svg ${[own, view, `style="${styled(["display: block", size, some(0.1) && "margin: auto", some(0.1) && "grid-area: 1 / 1", some(0.1) && "padding: 4px", some(0.05) && "max-width: 100%"])}"`].filter(Boolean).join(" ")}></svg>`;
};
const beside = () => pick([`<div>${pick(words)}</div>`, `<div>${pick(words)}</div>`, `<div style="grid-area: 1 / 1">${pick(words)}</div>`, `<div><div>${pick(words)}</div><div>${pick(words)}</div></div>`, '<div style="width: 30px; height: 12px"></div>', icon()]);
function usual() {
  const size = pick(["width: 40px; height: 40px", "width: 64px; height: 64px", "width: 200px; height: 120px", "width: 100%; height: 100%", "width: 320px", "", "height: 80px", "width: 100%", "min-height: 100px", "width: 56px; height: 56px; padding: 8px"]);
  const columns = pick(["", "", "", "grid-template-columns: repeat(3, minmax(0, 1fr))", "grid-template-columns: auto 1fr", "grid-template-columns: 24px 1fr", "grid-template-columns: 1fr auto", "grid-template-columns: 1fr 1fr", "grid-template-columns: 80px 1fr 80px"]);
  const own = styled(["box-sizing: border-box", "display: grid", size, columns, pick(["", "place-items: center", "place-items: center", "place-items: center", "align-items: center", "place-content: center", "align-items: start", "justify-items: center"]), some(0.4) && `gap: ${pick(["4px", "8px 12px", "16px"])}`]);
  const items = [icon()];
  while (some(0.5) && items.length < 5) items.splice(some(0.5) ? 0 : items.length, 0, beside());
  return [own, items.join("")];
}

const side = () => pick(["", "", "", "auto", "120px", "33.3px", "50%", "100%", "10%"]);
const align = ["start", "center", "end", "stretch", "normal"];
const track = () => pick(["1fr", "1fr", "2fr", "0.4fr", "auto", "auto", "min-content", "max-content", "60px", "101.7px", "30%", "minmax(0, 1fr)", "minmax(auto, 90px)", "minmax(30px, auto)", "minmax(50px, 1fr)"]);
const tracks = () => Array.from({ length: pick([1, 1, 2, 2, 3]) }, track).join(" ");
function drawing() {
  const style = styled([
    "display: block", some(0.5) && `width: ${side() || "auto"}`, some(0.5) && `height: ${side() || "auto"}`,
    some(0.15) && pick(["max-width: 80px", "max-width: 100%", "max-width: 50%", "min-width: 70px"]), some(0.15) && pick(["min-height: 90px", "max-height: 40px", "max-height: 100%", "min-height: 50%"]),
    some(0.2) && pick(["margin: 3px 11px 2px 5px", "margin: auto", "margin-left: auto", "margin: 5%"]), some(0.15) && pick(["padding: 4px 6px 1px 2px", "box-sizing: border-box; border: 2px solid red; padding: 5px"]),
    some(0.2) && `justify-self: ${pick(align)}`, some(0.2) && `align-self: ${pick(align)}`, some(0.1) && `grid-column: ${pick(["span 2", "1 / -1", "2"])}`, some(0.1) && `grid-row: ${pick(["span 2", "2"])}`,
  ]);
  const own = pick(["", "", 'width="100" height="40"', 'width="100" height="40"', 'width="100"', 'height="40"', 'width="100%" height="100%"', 'width="50%"', 'width="33.3" height="77.7"', 'width="33.3" height="50"', 'height="27.3"']);
  const view = pick(["", 'viewBox="0 0 90 60"', 'viewBox="0 0 90 60"', 'viewBox="0 0 24 24"', 'viewBox="0 0 13 70"']);
  return `<svg ${[own, view, `style="${style}"`].filter(Boolean).join(" ")}></svg>`;
}
function wide() {
  const own = styled([
    "box-sizing: border-box", "display: grid", some(0.7) && `width: ${pick(["300px", "411.3px", "150px", "80%"])}`, some(0.5) && `height: ${pick(["200px", "123.4px", "100%", "50px"])}`, some(0.7) && `grid-template-columns: ${tracks()}`,
    some(0.4) && `grid-template-rows: ${tracks()}`, some(0.2) && `grid-auto-rows: ${track()}`, some(0.4) && `gap: ${pick(["8px", "4px 12px", "7.3px"])}`, some(0.2) && "padding: 10px",
    some(0.5) && pick([`place-items: ${pick(align)}`, `justify-items: ${pick(align)}`, `align-items: ${pick(align)}`]), some(0.15) && `place-content: ${pick(["start", "center", "end", "stretch"])}`, some(0.1) && pick(["min-height: 150px", "max-height: 80px"]),
  ]);
  const items = Array.from({ length: pick([1, 1, 2, 3, 4]) }, () => (some(0.7) ? drawing() : beside()));
  return [own, items.join("")];
}

const grids = Array.from({ length: count }, () => {
  const [own, items] = kind === "usual" ? usual() : wide();
  const around = pick(["", "", "", "display: flex", "display: flex; flex-direction: column; align-items: center", "display: flex; align-items: center; justify-content: center", "display: flex; width: 90px"]);
  return `<div style="position: relative; width: 640px; height: 360px; font-family: 'PT Serif'; font-size: 16px; line-height: 24px; ${around}"><div style="${own}">${items}</div></div>`;
});
const browser = await launch();
const lines = new Array(count);
let at = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href);
  await page.evaluate(() => document.fonts.load("400 16px 'PT Serif'"));
  while (at < count) {
    const from = at; at += 100;
    const got = await page.evaluate((list) => list.map((html) => {
      document.body.innerHTML = html;
      return [...document.body.querySelectorAll("*")].map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(","); }).join(" ");
    }), grids.slice(from, from + 100));
    got.forEach((boxes, i) => { lines[from + i] = `${grids[from + i]}\n${boxes}`; });
  }
}));
await browser.close();
console.log(lines.join("\n"));
