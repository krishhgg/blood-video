// Records where Chromium puts the items of random grids.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_grid.mjs <layer> <seed> <count>
//
// Layers: "shares" has only `fr`, lengths and `%`; "content" adds `auto`, `min-content`, `max-content` and `minmax()`
// with items of a fixed size; "spans" adds items over several tracks and chosen places; "items" has text, images, shares,
// flex boxes and more grids in the items, and grids in flex boxes and lines; "limits" is like that without images, and
// most of its tracks are `minmax(auto, <length or %>)`.
// "moved" is like "items", with `position: relative` and `left`, `top`, `right` and `bottom` on the items.
// "pressed" is like "items", with rows that can be lower than their contents, row gaps in %, and `height`, `min-height` and `max-height` in all
// combinations. "shared" has empty tracks from 0 to a limit, some of them without a name, in a grid that has room for some of the limits only.
// "images" has images whose height follows from that of the grid, in all kinds of columns, and a grid that is often too low for them.
// "contained" is like "items", with `container-type: inline-size` on grids and on items, and "sized" is that with `size`, but not on the
// grids themselves. "asked" is like "contained", with `cqw` and `cqi` in what is in the items, and "tall" is like "sized", with `cqh` and `cqb`
// there and more items with a `min-height`.
// Two lines per grid: the HTML, and for each element x,y,width,height in 1/64 px.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
const [layer, seed, count] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
let state = seed >>> 0;
const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;
const whole = (from, to) => from + Math.floor(next() * (to - from + 1));
const px = (most) => pick([`${whole(0, most)}px`, `${(next() * most).toFixed(2)}px`]);
const fr = () => pick(["1fr", "1fr", "1fr", "2fr", "3fr", "1.5fr", "0.3fr", "0.1fr", "0.25fr", "7fr", `${(next() * 4).toFixed(2)}fr`]);
const content = layer !== "shares";
const tight = layer === "pressed";
const container = { contained: "inline-size", asked: "inline-size", sized: "size", tall: "size" }[layer];
const least = () => pick([() => px(60), () => "0", () => "auto", () => "min-content", () => "max-content", () => `${whole(2, 30)}%`])();
const track = () => {
  if (!content || some(0.45)) return some(0.7) ? fr() : some(0.7) ? px(90) : `${pick([10, 25, 33.3, 12.5, whole(1, 40)])}%`;
  return pick([() => "auto", () => "auto", () => "min-content", () => "max-content", () => `minmax(${least()}, ${pick([fr, least])()})`, () => "minmax(0, 1fr)"])();
};
const tracks = () => (some(0.3) ? `repeat(${whole(2, 12)}, ${some(0.6) ? "minmax(0, 1fr)" : track()})` : Array.from({ length: whole(1, 6) }, track).join(" "));
const gap = () => pick(["0", "4px", "16px", "7.3px", "5%", "0.33px"]);
const spread = ["start", "center", "end", "space-between", "space-around", "space-evenly", "stretch", "normal"];
const align = ["start", "center", "end", "stretch"];
const places = () => pick([() => `${whole(1, 4)}`, () => `span ${whole(2, 3)}`, () => `${whole(1, 3)} / span ${whole(1, 3)}`, () => "1 / -1", () => `-${whole(1, 3)}`, () => `${whole(1, 3)} / ${whole(3, 5)}`])();
function grid() {
  const own = ["box-sizing: border-box", "display: grid", `width: ${pick([`${whole(1, 640)}px`, `${(next() * 640).toFixed(2)}px`])}`, `grid-template-columns: ${tracks()}`];
  const add = (chance, name, value) => some(chance) && own.push(`${name}: ${value()}`);
  add(content ? 0.5 : 0.8, "height", () => px(360));
  add(0.6, "grid-template-rows", tracks);
  add(0.4, "grid-auto-rows", () => (content ? track() : pick([fr, () => px(60)])()));
  add(0.6, "gap", () => (some(0.7) ? gap() : `${gap()} ${gap()}`));
  add(0.3, "justify-content", () => pick(spread));
  add(0.3, "align-content", () => pick(spread));
  if (content) { add(0.2, "justify-items", () => pick(align)); add(0.2, "align-items", () => pick(align)); add(0.15, "padding", () => px(20)); }
  let items = "";
  for (let n = whole(1, 9); n > 0; n--) {
    const it = ["box-sizing: border-box"];
    const put = (chance, name, value) => some(chance) && it.push(`${name}: ${value()}`);
    if (content) { put(0.6, "width", () => px(90)); put(0.6, "height", () => px(60)); put(0.1, "margin", () => px(9)); put(0.1, "justify-self", () => pick(align)); put(0.1, "align-self", () => pick(align)); }
    if (layer === "spans") { put(0.4, "grid-column", places); put(0.3, "grid-row", places); }
    items += `<div style="${it.join("; ")}"></div>`;
  }
  return `<div style="${own.join("; ")}">${items}</div>`;
}
// Contents as people write them.
const texts = ["word", "The river keeps its own time", "Ada", "a b c d", "Total revenue", "12,345", "and the ferry waits"];
const share = () => pick(["100%", "50%", "33.3%"]);
const amount = () => pick(["20px", "40.5px", "77px", "120px"]);
const limited = () => Array.from({ length: whole(1, 3) }, () => (some(0.7) ? `minmax(auto, ${some(0.6) ? px(90) : `${whole(2, 30)}%`})` : pick(["1fr", "auto", "40px"]))).join(" ");
// A text, sometimes in a box that asks for the size of the container.
const heights = ["height: 50cqh", "height: 30cqb; width: 20px", "min-height: 80cqh", "padding-top: 10cqh", "height: 100cqh"];
const said = () => layer === "tall" && some(0.7) ? `<div style="box-sizing: border-box; ${pick(heights)}"></div>` : layer === "asked" && some(0.5) ? `<div style="box-sizing: border-box; ${pick(["width: 40cqw", "padding: 3cqw", "margin-left: 10cqi; height: 20cqw", "font-size: 5cqi", "width: 70cqw; padding: 5px 2cqi"])}">${pick(texts)}</div>` : pick(texts);
const usual = () => layer === "limits" ? limited() : pick([
  () => `repeat(${whole(1, 4)}, minmax(0, 1fr))`, () => pick(["2fr 1fr", "1fr 2fr", "1fr 1fr", "1fr 1fr 1fr"]), () => pick(["auto 1fr", "1fr auto", "auto auto", "auto", "auto 1fr auto"]),
  () => `${amount()} 1fr`, () => pick(["max-content 1fr", "min-content auto", "min-content", "fit"]).replace("fit", "minmax(60px, 1fr) 2fr"), () => Array.from({ length: whole(1, 4) }, track).join(" "),
])();
const rowsOf = () => layer === "limits" ? limited() : pick(["auto auto", "1fr 1fr", "min-content", "40px 1fr", "auto 1fr", "minmax(0, 1fr)", "50% 50%", "25% auto"]);
function inside(depth) {
  const out = ["box-sizing: border-box"];
  const add = (chance, name, value) => some(chance) && out.push(`${name}: ${value()}`);
  add(0.2, "width", () => pick([amount, share])()); add(0.2, "height", () => pick([amount, amount, share])());
  add(0.25, "padding", () => pick(["4px", "8px 12px", "3.3px", "5%"])); add(0.12, "margin", () => pick(["4px", "0 auto", "auto", "auto 0 0", "2.5px 7px", "5%"])); add(0.12, "border", () => "1px solid #000");
  add(0.08, "min-width", () => pick(["0", "50px", "100%"])); add(layer === "tall" ? 0.45 : 0.08, "min-height", () => pick(layer === "tall" ? ["40px", "50px", "120px"] : ["0", "50px"])); add(0.06, "max-width", () => pick(["50px", "80%"])); add(0.05, "max-height", () => "30px"); add(tight ? 0.6 : 0.15, "overflow", () => "hidden");
  add(0.12, "justify-self", () => pick(align)); add(0.12, "align-self", () => pick(align));
  add(0.2, "grid-column", () => pick(["span 2 / span 2", "1 / -1", "span 2", "2"])); add(0.1, "grid-row", () => pick(["span 2 / span 2", "1 / -1", "2"])); if (some(0.04)) out.push("grid-area: 1/1");
  if (layer === "moved") { add(0.6, "position", () => "relative"); for (const side of ["left", "top", "right", "bottom"]) add(0.3, side, () => pick(["10%", "50%", "-25%", "33.3%", "7px", "auto"])); }
  add(0.08, "position", () => "relative");
  if (container) add(0.4, "container-type", () => container);
  const kind = next();
  if (kind < (layer === "limits" ? 0.6 : 0.45) || depth > 2) return `<div style="${out.join("; ")}">${some(0.9) ? said() : ""}</div>`;
  if (kind < 0.6) { const img = pick(["", "width: 100%", "height: 100%", "width: 100%; height: 100%", "width: 50px", "height: 30px", "max-width: 100%"]); return some(0.5) ? `<img src="lantern.png" style="${[...out.filter((v) => !v.startsWith("width") && !v.startsWith("height") && !v.startsWith("container")), img].filter(Boolean).join("; ")}" />` : `<div style="${out.join("; ")}"><img src="lantern.png" style="display: block; box-sizing: border-box; ${img}" /></div>`; }
  if (kind < 0.75) { out.push("display: flex", ...(some(0.4) ? ["flex-direction: column"] : []), ...(some(0.5) ? ["align-items: center"] : []), ...(some(0.4) ? ["justify-content: center"] : []), "gap: 6px"); return `<div style="${out.join("; ")}"><div style="flex: 1">${pick(texts)}</div><div style="height: ${pick(["20px", "50%"])}">${pick(texts)}</div></div>`; }
  if (kind < 0.88) return `<div style="${out.join("; ")}"><div style="margin: 5px 0">${pick(texts)}</div><div style="height: ${pick(["20px", "50%", "100%"])}; width: ${pick(["auto", "50%", "60px"])}"></div></div>`;
  return held(depth + 1, out);
}
function held(depth, out = ["box-sizing: border-box"]) {
  out.push(`display: ${pick(["grid", "grid", "grid", "grid", "inline-grid"])}`);
  const add = (chance, name, value) => some(chance) && out.push(`${name}: ${value()}`);
  if (container === "inline-size" && !out.some((v) => v.startsWith("container"))) add(0.4, "container-type", () => container);
  add(0.8, "grid-template-columns", usual); add(0.35, "grid-template-rows", tight ? () => pick(["minmax(20px, 100px) auto", "auto minmax(0, 70px)", "minmax(10px, max-content)", "auto auto", "minmax(0, auto) 1fr"]) : rowsOf); add(0.3, "grid-auto-rows", () => pick(["min-content", "50px", "1fr", "minmax(0, 1fr)", "auto"]));
  add(0.6, "gap", () => pick(["8px", "16px", "4px 12px", "2%"])); add(0.25, "place-items", () => pick(["center", "start", "end center", "stretch"])); add(0.15, "align-content", () => pick(spread)); add(0.15, "justify-content", () => pick(spread));
  return `<div style="${out.join("; ")}">${Array.from({ length: whole(1, 5) }, () => inside(depth)).join("")}</div>`;
}
// A card with a header: a title, a line below it, and often a button in a second column over both rows.
function card(own, text) {
  const button = some(0.6) ? `<div style="grid-column-start: 2; grid-row: span 2 / span 2; grid-row-start: 1; align-self: start; justify-self: end">${pick(texts)}</div>` : "";
  const head = ["box-sizing: border-box", ...(container === "size" ? [] : [`container-type: ${container}`]), "display: grid", "grid-auto-rows: min-content", "grid-template-rows: auto auto", "align-items: start", `gap: ${pick(["6px", "8px"])}`, "padding: 0 24px", ...(button ? ["grid-template-columns: 1fr auto"] : [])];
  const title = `<div${some(0.3) ? ` style="container-type: ${container}"` : ""}>${pick(texts)}</div>`;
  return `<div style="position: relative; width: 640px; height: 360px; ${text}; ${pick(["", "display: flex; align-items: center; justify-content: center", "display: grid; place-items: center"])}"><div style="${own.join("; ")}; display: flex; flex-direction: column; gap: 24px; padding: 24px 0; border: 1px solid #000"><div style="${head.join("; ")}">${title}${some(0.8) ? `<div>${pick(texts)}</div>` : ""}${button}</div>${some(0.7) ? `<div style="padding: 0 24px">${pick(texts)}</div>` : ""}</div></div>`;
}
function scene() {
  const own = ["box-sizing: border-box"];
  if (some(0.6)) own.push(`width: ${pick(["300px", "411.3px", "640px", "150px", "80%"])}`);
  if (some(0.35)) own.push(`height: ${pick(["200px", "123.4px", "100%"])}`);
  if (some(0.2)) own.push("padding: 10px");
  if (some(0.08)) own.push("position: absolute; left: 10px; top: 5px");
  if (tight) {
    if (some(0.6)) own.push(`row-gap: ${pick(["2%", "5%", "12.5%", "0.3%"])}`);
    if (some(0.6)) own.push(`max-height: ${pick(["40px", "80px", "133.3px", "200px", "30%", "55%"])}`);
    if (some(0.5)) own.push(`min-height: ${pick(["60px", "120px", "150px", "20%", "50%"])}`);
    if (some(0.3) && !own.some((v) => v.startsWith("height"))) own.push(`height: ${pick(["25%", "50%", "90%"])}`);
  }
  if (some(0.1)) own.push(pick(["min-height: 150px", "max-width: 200px", "max-height: 80px"]));
  const inner = held(0, own), text = `font-family: 'PT Serif'; font-size: ${pick(["16px", "20px", "13.3px"])}; line-height: ${pick(["1.3", "24px"])}`;
  if (container && some(0.15)) return card(own, text);
  const around = pick(["", "", "", "display: flex", "display: flex; flex-direction: column; align-items: center", "display: flex; align-items: center; justify-content: center", "display: flex; align-items: baseline"]);
  const beside = some(0.3) ? `<div>${pick(texts)}</div>` : "";
  return `<div style="position: relative; width: 640px; height: 360px; ${text}; ${around}">${beside}${inner}</div>`;
}
// The item is in the last track, or in the first one before the named ones.
function shared() {
  const list = (most) => Array.from({ length: whole(1, most) }, () => whole(0, 90)), named = list(4), more = list(3);
  const [rows, before, extra] = [some(0.5), some(0.5), some(0.2) ? 0 : whole(1, 6)];
  const text = (limits) => limits.map((v) => `minmax(0, ${v}px)`).join(" "), sum = (limits) => limits.reduce((a, b) => a + b, 0);
  const room = whole(10, sum(named) + Math.ceil(extra / more.length) * sum(more) + 20), at = extra === 0 ? 1 : before ? -(named.length + 1 + extra) : named.length + extra;
  const [way, other] = rows ? ["row", "column"] : ["column", "row"];
  // One track in the other direction, and an item in each of the first tracks to show where they start.
  const items = Array.from({ length: named.length }, (_, i) => `<div style="grid-${way}: ${i + 1}; grid-${other}: 1; min-width: 0; min-height: 0"></div>`).join("");
  return `<div style="display: grid; align-content: start; justify-content: start; width: ${rows ? 50 : room}px; height: ${rows ? room : 50}px; grid-template-${way}s: ${text(named)}; grid-auto-${way}s: ${text(more)}">${items}<div style="grid-${way}: ${at}; grid-${other}: 1; min-width: 0; min-height: 0"></div></div>`;
}
function images() {
  const one = () => `<img src="${pick(["lantern.png", "../title-card/public/river.png"])}" style="${[pick(["width: 300px", "width: 120px", "width: 50%", "width: 100%", ""]), pick(["overflow: hidden", "min-height: 0", "min-height: 20px", ""]), pick(["", "", "align-self: stretch", "align-self: start", "height: 100%", "max-height: 100%", "height: 80px"])].filter(Boolean).join("; ")}">`;
  const item = () => pick([() => `<div style="height: ${whole(10, 150)}px"></div>`, () => `<div style="overflow: hidden"><div style="height: ${whole(10, 150)}px"></div></div>`, one, one, () => `<div style="overflow: hidden">${one()}</div>`, () => `<div style="overflow: hidden; display: flex">${one()}</div>`])();
  const own = ["display: grid", `width: ${pick([600, 333])}px`, `grid-template-columns: ${pick(["1fr", "1fr 1fr", "auto", "auto 1fr", "40.5px 1fr", "minmax(0, 1fr)", "repeat(2, minmax(0, 1fr))", "100px 200px", "min-content"])}`];
  if (some(0.5)) own.push("place-items: stretch");
  if (some(0.3)) own.push(`grid-auto-rows: ${pick(["minmax(0, auto)", "min-content", "minmax(20px, max-content)", "1fr"])}`);
  if (some(0.8)) own.push(pick(["max-height: 200px", "max-height: 90px", "max-height: 400px", "max-height: 40%", "height: 200px"]));
  if (some(0.25)) own.push(pick(["min-height: 150px", "min-height: 300px"]));
  return `<div style="position: relative; width: 640px; height: 360px"><div style="${own.join("; ")}">${Array.from({ length: whole(1, 4) }, item).join("")}</div></div>`;
}
const make = layer === "images" ? images : layer === "shared" ? shared : ["items", "limits", "moved", "pressed", "contained", "sized", "asked", "tall"].includes(layer) ? scene : grid;
const grids = Array.from({ length: count }, make);
const browser = await launch();
const lines = new Array(count);
let at = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href);
  await page.evaluate(() => document.fonts.load("400 16px 'PT Serif'"));
  while (at < count) {
    const from = at; at += 100;
    const got = await page.evaluate(async (list) => { const out = []; for (const html of list) {
      document.body.innerHTML = html;
      await Promise.all([...document.images].map((i) => i.decode()));
      out.push([...document.body.querySelectorAll("*")].map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(","); }).join(" "));
    } return out; }, grids.slice(from, from + 100));
    got.forEach((boxes, i) => { lines[from + i] = `${grids[from + i]}\n${boxes}`; });
  }
}));
await browser.close();
console.log(lines.join("\n"));
