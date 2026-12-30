// Records what `will-change` with each property of Chromium does to a box and to an inline element, and `isolation`.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_will_change.mjs > pkg/scene/testdata/will-change.tsv
//
// Each line: the declaration, then for a <div> and for a <span> with it five letters, y or n:
//   whether an absolute box in it counts from it, whether a fixed one does, whether it is the offsetParent of a plain
//   element in it, whether it is painted above a later element that it overlaps, and whether an element with
//   `z-index: -1` in it stays above what is before it, as in a stacking context. The fourth is "-" for a <span>, because
//   this picture does not tell it there.
import { launch } from "../../../tools/reference/lib/browser.mjs";
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent("<!doctype html><style>* { box-sizing: border-box } body { margin: 0; font-size: 0 }</style><body></body>");
const names = await page.evaluate(() => [...getComputedStyle(document.body)].concat("all", "inset", "margin", "border", "background", "font", "flex", "gap", "mask", "transition", "animation", "offset", "overflow", "border-radius", "-webkit-transform", "-webkit-mask", "-webkit-filter", "-webkit-perspective", "-webkit-box-reflect", "-webkit-opacity", "-webkit-clip-path", "--own", "nothing"));
const values = ["auto", "contents", "scroll-position", "transform, opacity", "scroll-position, transform", "left, top", "background-position", ...[...new Set(names)].sort()];
const declarations = ["", "transform: translate(0)", "opacity: 0.99", "isolation: auto", "isolation: isolate", ...values.map((v) => `will-change: ${v}`)];
const RED = "background: rgb(255, 0, 0)", GREEN = "background: rgb(0, 255, 0)", BLUE = "background: rgb(0, 0, 255)";
const lines = [];
for (const css of declarations) {
  const out = [css];
  for (const tag of ["div", "span"]) {
    // The element starts at 100,100, in blocks of 100 px next to each other for the pictures.
    const e = (inner, own = "") => `<${tag} class="e" style="${css}; ${own}">${inner}</${tag}>`;
    const pad = `<img style="display: inline-block; width: 40px; height: 40px" />`;
    await page.evaluate((html) => { document.body.innerHTML = html; }, `
      <div style="position: absolute; left: 100px; top: 100px; width: 100px; height: 100px">${e(`${pad}<i id="a" style="position: absolute; left: 3px; top: 0; width: 5px; height: 5px"></i><i id="f" style="position: fixed; left: 3px; top: 0; width: 5px; height: 5px"></i><b id="p">${pad}</b>`)}</div>
      <div style="position: absolute; z-index: 0; left: 300px; top: 0; width: 40px; height: 80px">${tag === "div" ? e("", `height: 40px; ${RED}`) : `<div style="height: 40px">${e(pad, RED)}</div>`}<div style="height: 40px; margin-top: -40px; ${GREEN}"></div></div>
      <div style="position: absolute; z-index: 0; left: 400px; top: 0; width: 40px; height: 80px"><div style="height: 40px; ${GREEN}"></div><div style="margin-top: -40px">${e(`<div style="position: relative; z-index: -1; height: 40px; ${BLUE}; ${tag === "span" ? "display: inline-block; width: 40px" : ""}"></div>`)}</div></div>`);
    const [counts, inner, computed] = await page.evaluate(() => {
      const e = document.querySelector(".e");
      const [counts, computed] = [document.getElementById("p").offsetParent === e, getComputedStyle(e).willChange];
      // So that it does not start where the box around it does.
      e.style.marginLeft = "20px";
      const from = e.getBoundingClientRect().x;
      return [counts, ["a", "f"].map((id) => document.getElementById(id).getBoundingClientRect().x === from + 3), computed];
    });
    const shot = (await page.screenshot({ clip: { x: 300, y: 0, width: 140, height: 40 } })).toString("base64");
    const [first, second] = await page.evaluate(async (data) => {
      const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
      const c = new OffscreenCanvas(140, 40).getContext("2d"); c.drawImage(image, 0, 0);
      return [20, 120].map((x) => [...c.getImageData(x, 20, 1, 1).data].slice(0, 3).map((v) => (v > 128 ? 1 : 0)).join(""));
    }, shot);
    const y = (b) => (b ? "y" : "n");
    out.push(y(inner[0]) + y(inner[1]) + y(counts) + (tag === "div" ? y(first === "100") : "-") + y(second === "001"));
    if (tag === "div") out.push(computed);
  }
  lines.push(out.join("\t"));
}
await browser.close();
console.log(lines.join("\n"));
