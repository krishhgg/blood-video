// Records where Chromium puts the boxes of `<table>` elements whose rows are no table rows, for table_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_table_tags.mjs <kind> <seed> <count>
//
// Kinds: "calendar" has tables like those of a calendar for React: `width: 100%` and `border-collapse: collapse` in a flex
// column, with rows that are flex boxes. "any" has tables in more places, with other widths, margins, sections and rows, a
// fifth of them made of <div>s, and some that we do not support.
// `table-tags.txt` has 8 of `any 12 3000` that were once wrong, the first 120 of `any 32 500` and the first 12 of `calendar 31 60`.
// "blocks" has <div>s with `display: table` around blocks and rows without a group.
// Two lines per layout: the HTML, and for each element x,y,width,height in 1/64 px, or - for one without a box.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
const [kind, seed, count] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
let state = seed >>> 0;
const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;
const whole = (from, to) => from + Math.floor(next() * (to - from + 1));
const el = (tag, style, inner) => `<${tag}${style.length ? ` style="${style.join("; ")}"` : ""}>${inner}</${tag}>`;
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join("");
const isAny = kind !== "calendar";
const maybe = (chance, name, values) => (some(chance) ? [`${name}: ${pick(values)}`] : []);
const texts = ["Su", "Mo", "We", "1", "14", "28", "Total", "The river keeps", "a b c", ""];
const block = () => el("div", ["height: " + pick(["9px", "20px", "33.3px"]), ...maybe(0.5, "width", ["30px", "50%", "100%", "77.7px"]), ...maybe(0.3, "margin", ["3px", "0 auto", "8px 0 0"])], "");

let depth = 0;
function cell(tag, inFlex) {
  const style = [];
  if (!inFlex && some(0.97)) style.push("display: block");
  if (inFlex) style.push(...pick([["flex: 1"], ["flex: 1"], ["width: 100%", "height: 100%"], [], [`width: ${pick(["32px", "40.5px", "20%"])}`], ["flex: 1", "min-width: 0"]]));
  style.push(...maybe(0.5, "padding", ["0", "0", "4px", "2px 6.5px"]), ...maybe(0.3, "text-align", ["center", "left", "right"]));
  if (isAny) style.push(...maybe(0.08, "margin", ["2px", "0 4px"]), ...maybe(0.1, "font-weight", ["400"]), ...maybe(0.1, "position", ["relative"]), ...maybe(0.06, "border", ["1px solid #000"]));
  if (isAny && depth < 2 && some(0.02)) return el(tag, style, table());
  return el(tag, style, some(0.6) ? pick(texts) : some(0.7) ? el("div", ["display: flex", "align-items: center", "justify-content: center", `height: ${pick(["32px", "24px", "18.4px"])}`, ...maybe(0.5, "width", ["100%", "32px"])], pick(texts)) : block());
}
function row(tag, cells) {
  const way = isAny ? pick(["flex", "flex", "flex", "flex", "block", "grid"]) : "flex";
  const style = [`display: ${way}`];
  if (way === "grid") style.push(`grid-template-columns: ${pick(["repeat(3, minmax(0, 1fr))", "1fr 2fr 1fr", "40px 1fr 40px"])}`);
  style.push(...maybe(0.4, "margin-top", ["8px", "4px", "10.7px"]), ...maybe(0.4, "width", ["100%"]));
  if (isAny) style.push(...maybe(0.2, "gap", ["4px", "3.3px 7px"]), ...maybe(0.2, "padding", ["5px", "0 9px"]), ...maybe(0.15, "justify-content", ["space-between", "center"]), ...maybe(0.15, "align-items", ["center", "flex-start"]), ...maybe(0.1, "margin-bottom", ["6px"]), ...maybe(0.08, "border-bottom", ["1px solid #000"]), ...maybe(0.06, "flex-direction", ["column"]), ...maybe(0.06, "width", ["120%", "300px", "50%"]));
  return el("tr", style, times(cells, () => cell(tag, way !== "block")));
}
function section(tag, cells) {
  const rows = tag === "tbody" ? whole(1, 4) : 1;
  const style = isAny ? [...maybe(0.08, "text-align", ["center", "right", "start", "left"]), ...maybe(0.06, "font-size", ["12px"]), ...maybe(0.01, "padding", ["7px"]), ...maybe(0.01, "margin", ["7px"]), ...maybe(0.02, "display", ["block", "flex"])] : [];
  return el(tag, style, isAny && some(0.04) ? "" : times(rows, () => row(tag === "thead" ? "th" : pick(["td", "td", "td", "th"]), cells)));
}
function table() {
  const cells = isAny ? whole(1, 5) : 7;
  const style = kind === "calendar" ? ["width: 100%", "border-collapse: collapse"] : some(0.02) ? [] : pick([["border-collapse: collapse"], ["border-spacing: 0"], ["border-spacing: 0", "border-collapse: collapse"], ["border-spacing: 5px", "border-collapse: collapse"]]).slice();
  let tags = ["thead", "tbody"];
  if (isAny) {
    style.push(...maybe(0.6, "width", ["100%", "100%", "210px", "60%", "33.3%", "40px", "130%"]), ...maybe(0.15, "max-width", ["150px", "50%"]), ...maybe(0.15, "min-width", ["120px", "100%"]), ...maybe(0.25, "margin", ["10px", "0 auto", "12px 0", "0 7%", "auto"]), ...maybe(0.12, "padding", ["6px", "3px 11.3px"]), ...maybe(0.12, "text-align", ["center", "right", "start", "left"]), ...maybe(0.08, "font-size", ["12px", "0.8em"]), ...maybe(0.08, "position", ["relative"]), ...maybe(0.05, "box-sizing", ["content-box"]), ...maybe(0.05, "text-indent", ["0"]), ...maybe(0.04, "border", ["1px solid #000", "0 solid #000"]), ...maybe(0.05, "min-height", ["20px", "60px", "200px"]), ...maybe(0.04, "flex", ["1", "0 1 0px"]), ...maybe(0.04, "position", ["absolute"]));
    tags = pick([["tbody"], ["tbody"], ["thead", "tbody"], ["thead", "tbody"], ["thead", "tbody", "tfoot"], ["tbody", "tbody"], ["tbody", "tfoot"], ["tbody", "tbody", "tbody"], ["thead"], some(0.3) ? ["tfoot", "tbody"] : ["tfoot"]]);
  }
  depth++;
  const inner = tags.map((tag) => section(tag, cells));
  depth--;
  if (!depth && isDivs) for (let i = inner.length; i >= 0; i--) if (some(0.12)) inner.splice(i, 0, block());
  if (kind === "blocks") return el("table", style, times(whole(1, 3), () => (some(0.6) ? block() : row("td", cells))));
  return el("table", style, inner.join(""));
}
/** The same with <div>s that have the `display` of these tags. */
const parts = { table: "table", thead: "table-header-group", tbody: "table-row-group", tfoot: "table-footer-group" };
const asDivs = (html) => html.replace(/<(table|thead|tbody|tfoot|tr|t[dh])( style="([^"]*)")?>/g, (_, tag, own, style) => {
  const all = [...(parts[tag] ? [`display: ${parts[tag]}`] : []), ...(style ? [style] : [])];
  return `<div${all.length ? ` style="${all.join("; ")}"` : ""}>`;
}).replace(/<\/(table|thead|tbody|tfoot|tr|t[dh])>/g, "</div>");
let isDivs = false;
function scene() {
  const text = `position: relative; width: 640px; height: 360px; font-family: 'PT Serif'; font-size: ${pick(["16px", "14px", "13.3px"])}; line-height: ${pick(["1.3", "24px"])}`;
  const width = pick(["width: 300px", "width: 411.3px", "width: 256px", "width: 80%"]);
  const beside = () => el("div", ["height: 32px"], "");
  if (!isAny) {
    const column = el("div", ["display: flex", "flex-direction: column", "width: 100%", ...maybe(0.8, "gap", ["16px", "7.7px"])], (some(0.8) ? beside() : "") + table());
    const months = el("div", ["position: relative", "display: flex", `flex-direction: ${pick(["row", "row", "column"])}`, "gap: 16px"], column);
    return el("div", [text], some(0.7) ? el("div", [some(0.6) ? "width: fit-content" : width, "padding: 12px"], months) : el("div", ["position: absolute", "top: 40px", "right: 0", "padding: 12px"], months));
  }
  isDivs = kind === "blocks" || some(0.2);
  const inner = (some(0.4) ? beside() : "") + table() + (some(0.4) ? beside() : "");
  const align = maybe(0.35, "align-items", ["center", "flex-start", "flex-end", "stretch"]);
  const place = pick([
    [width], [width], [width], ["width: fit-content"],
    [width, "display: flex", "flex-direction: column", ...maybe(0.6, "gap", ["16px", "5.5px"]), ...align], [width, "display: flex", "flex-direction: column", ...align], ["width: fit-content", "display: flex", "flex-direction: column", ...align],
    [width, "display: flex", "flex-direction: column", `height: ${pick(["200px", "60px"])}`, ...align], ["position: absolute", `${pick(["left", "right"])}: ${pick(["0", "17px"])}`, "top: 9px", ...maybe(0.4, "width", ["200px", "60%"])],
    some(0.3) ? [width, "display: flex"] : [width], some(0.3) ? [width, "display: grid"] : ["width: fit-content"],
  ]);
  return el("div", [text], el("div", [...place, ...maybe(0.3, "padding", ["10px", "3.3px"])], isDivs ? asDivs(inner) : inner));
}
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href);
  await page.evaluate(() => Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 16px 'PT Serif'`))));
  const layouts = Array.from({ length: count }, scene);
  const boxes = await page.evaluate((layouts) => layouts.map((html) => {
    document.body.innerHTML = html;
    if (document.body.innerHTML !== html) throw new Error(`the browser reads it as another tree: ${html}\n${document.body.innerHTML}`);
    const all = [...document.body.querySelectorAll("*")];
    return all.map((e) => { const [b] = e.getClientRects(); return b ? [b.x, b.y, b.width, b.height].map((v) => v * 64).join(",") : "-"; }).join(" ");
  }), layouts);
  console.log(layouts.map((html, i) => `${html}\n${boxes[i]}`).join("\n"));
} finally { await browser.close(); }
