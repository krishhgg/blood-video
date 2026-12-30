// Records what style sheets do to the page around a video: the boxes of its elements and of a small video, and the
// colours in the picture, 10 px apart.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_outside.mjs > pkg/scene/testdata/outside.jsonl
//   node pkg/scene/testdata/record_outside.mjs 7 400 content > pkg/scene/testdata/outside-content.jsonl
//   node pkg/scene/testdata/record_outside.mjs 7 5000 > new.jsonl
//
// With "content", many sizes are `fit-content`, `min-content` or `max-content`.
//
// The elements, their ids and styles are recorded from the output of an installed copy, version 4.0.550, on Linux x64
// with Chromium 158: also the empty ones beside the video.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = Number(process.argv[2] ?? 1);
const count = Number(process.argv[3] ?? 300);
const some = (chance) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32 < chance;
};
const random = () => {
  some(0);
  return state / 2 ** 32;
};
const pick = (list) => list[Math.floor(random() * list.length)];

const SELECTORS = ["html", "body", "body", "#video-container", "#video-container", "#remotion-canvas", "#remotion-canvas", "#remotion-canvas > div", "body > div", "div", "*", "div:empty"];
const length = () => pick(["0", "10px", "20px", "35px", "5%"]);
const CONTENT = process.argv[4] === "content" ? ["fit-content", "min-content", "max-content"] : [];
const size = () => pick([...CONTENT, ...CONTENT.slice(0, 1), "100px", "300px", "50%", "100%", "auto", "500px"]);
const DECLARATIONS = [
  () => `position: ${pick(["relative", "relative", "absolute", "static"])}`, () => `position: ${pick(["relative", "absolute"])}`,
  () => `margin: ${pick([length(), "auto", "-15px", `${length()} ${length()}`, "0 auto"])}`, () => `margin-top: ${pick([length(), "-15px"])}`, () => `padding: ${length()}`,
  () => `width: ${size()}`, () => `height: ${size()}`, () => `min-height: ${size()}`, () => `max-width: ${pick(["200px", "50%", ...CONTENT])}`,
  () => `display: ${pick(["flex", "flex", "block"])}`, () => (some(0.1) ? "display: none" : "display: flex"), () => (some(0.2) ? "display: inline" : "display: block"),
  () => `flex-direction: ${pick(["column", "row", "row-reverse", "column-reverse"])}`, () => `justify-content: ${pick(["center", "flex-end", "space-between", "space-around"])}`,
  () => `align-items: ${pick(["center", "flex-end", "flex-start"])}`, () => "flex: 1", () => "gap: 10px", () => "overflow: hidden", () => "overflow: hidden",
  () => `top: ${length()}`, () => `left: ${length()}`, () => `inset: ${pick(["0", "10px", "auto"])}`, () => `z-index: ${pick(["-1", "0", "1"])}`,
  () => (some(0.2) ? "opacity: 0" : "opacity: 1"), () => `transform: ${pick(["none", "translate(0)", "rotate(0deg)"])}`, () => "box-sizing: content-box",
];
/// For the colours of the picture. `.` is clear.
const LETTERS = { "0,0,0,0": ".", "0,0,200,255": "b", "200,200,0,255": "y", "200,0,0,255": "r", "0,200,0,255": "g", "200,0,200,255": "m", "90,90,90,255": "k" };
const COLORS = ["rgb(200, 0, 0)", "rgb(0, 200, 0)", "rgb(200, 0, 200)", "rgb(90, 90, 90)"];
function sheet() {
  const rules = [];
  for (let n = 1 + Math.floor(random() * 4); n > 0; n--) {
    const selector = pick(SELECTORS);
    const declarations = Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(DECLARATIONS)());
    if (some(selector === "html" || selector === "body" || selector === "*" ? 0.05 : 0.4)) declarations.push(`background-color: ${pick(COLORS)}`);
    if (some(selector === "*" ? 0.05 : 0.15)) declarations.push(`border: ${pick(["3px", "10px"])} solid ${pick(COLORS)}`);
    rules.push(`${selector} { ${declarations.map((d) => d + (some(0.4) ? " !important" : "")).join("; ")} }`);
  }
  return rules.join(" ");
}
/// Sheets that once went wrong, or that need a rule which the random ones seldom need.
const CHOSEN = [
  "script { display: block }", "div:empty { background-color: rgb(200, 0, 0); left: 0; right: 0; bottom: 0 }", "div:empty { background-color: rgb(200, 0, 0); padding: 20px; top: 20px !important }",
  "body { position: relative } div:empty { overflow: hidden } #remotion-canvas { margin: 35px }", "body { display: flex } #video-container { background-color: rgb(200, 0, 0) } body > div { width: 500px }",
  "#remotion-canvas { display: flex !important; background-color: rgb(200, 0, 200) } div:empty { display: inline; border: 10px solid rgb(200, 0, 200) }", "html { display: flex; width: 300px } body { position: relative; overflow: hidden }",
  "#remotion-canvas > div { display: inline !important; position: relative !important } #remotion-canvas { position: relative; display: block !important; background-color: rgb(0, 200, 0) }",
  "html { border: 10px solid rgb(200, 0, 0) } #remotion-canvas > div { z-index: -1; background-color: rgb(0, 200, 0) }", "* { overflow: hidden } div:empty { margin-top: -15px } #video-container { background-color: rgb(0, 200, 0) }",
  "#remotion-canvas { position: absolute; background-color: rgb(200, 0, 200) } div:empty { margin-top: -15px }", "div { height: 100px !important; background-color: rgb(0, 200, 0) !important }", "div { padding: 10px; background-color: rgb(200, 0, 0) }",
  "html { margin: 20px; background-color: rgb(0, 200, 0) }", "body { margin: 20px; background: rgb(0, 200, 0) !important }", "html { transform: translate(0); width: 300px } #remotion-canvas > div { left: 50%; border: 10px solid rgb(200, 0, 0) }",
];
const FILL = "box-sizing: border-box; position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; display: flex; flex-direction: column";
const VIDEO = `<div style="${FILL}"><div style="box-sizing: border-box; width: 50%; height: 50%; background: rgb(0, 0, 200)"></div></div><section style="box-sizing: border-box; height: 30px; background: rgb(200, 200, 0)"></section>`;
const beside = ["__remotion-studio-container", "remotion-error-overlay", "server-disconnected-overlay", ...Array.from({ length: 6 }, (_, i) => `menuportal-${i}`)].map((id) => `<div id="${id}"></div>`).join("");
const page_ = (css) => `<!doctype html><html lang="en"><head><style>:where(*) { box-sizing: border-box } :where(body) { margin: 0 }</style><style>${css}</style></head><body style="background: transparent"><script></script><div id="video-container"><div id="remotion-canvas" style="width: 640px; height: 360px; display: flex; background-color: var(--none)"><div style="position: absolute; inset: 0px; width: 100%; height: 100%; display: flex; flex-direction: column">${VIDEO}</div></div></div>${beside}<script></script><div style="position: fixed; top: -999999px"></div></body></html>`;

const browser = await launch();
const cases = [...CHOSEN, ...Array.from({ length: count }, sheet)];
const lines = new Array(cases.length);
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  while (next < cases.length) {
    const i = next++;
    await page.setContent(page_(cases[i]));
    const picture = (await page.screenshot({ omitBackground: true })).toString("base64");
    lines[i] = await page.evaluate(async ([css, picture, letters]) => {
      const container = document.getElementById("video-container");
      const boxes = [document.documentElement, document.body, container, ...container.querySelectorAll("*")].map((e) => {
        if (e.getClientRects().length === 0) return "-";
        const b = e.getBoundingClientRect();
        return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(",");
      }).join(" ");
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = new OffscreenCanvas(640, 360).getContext("2d");
      canvas.drawImage(image, 0, 0);
      const data = canvas.getImageData(0, 0, 640, 360).data;
      // Each row, with a letter for each point.
      const rows = [];
      for (let y = 5; y < 360; y += 10) {
        let row = "";
        for (let x = 5; x < 640; x += 10) {
          const color = [...data.slice(4 * (640 * y + x), 4 * (640 * y + x) + 4)].join(",");
          // Others are from texts, such as that of the scripts.
          row += letters[color] ?? "x";
        }
        rows.push(row);
      }
      return JSON.stringify({ css, boxes, rows: rows.map((row, i) => (row === rows[i - 1] ? "" : row.replace(/(.)\1*/g, (run) => run.length + run[0]))).join("/") });
    }, [cases[i], picture, LETTERS]);
  }
}));
await browser.close();
process.stdout.write(`${lines.join("\n")}\n`);
