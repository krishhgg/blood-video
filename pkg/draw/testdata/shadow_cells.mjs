// What the recordings of outer and of inset shadows share: random numbers, and how each drawing becomes a page of its
// own and then a cell of one picture. A drawing is written as capture_shadows.mjs says. An inset shadow is like the outer
// one, but `inset` is its first word, and the background is always drawn:
//
//   inset x y w h color radius dx dy blur spread [background]
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata";
const [WIDE, HIGH, COLUMNS] = [160, 120, 12];

// The same numbers in each run.
export function numbers(seed) {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low, high, digits = 0) => +(low + random() * (high - low)).toFixed(digits);
  const one = (...list) => list[Math.floor(random() * list.length)];
  return { between, one };
}

const lengths = (r) => String(r).split(",").map((v) => `${v}px`).join(" ");
const radius = (r) => String(r).split("/").map(lengths).join(" / ");
const ground = (color) => (color === undefined ? "" : color === "text" ? ";background:#fff;background-clip:text" : `;background:rgba(${color})`);
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const html = (drawing) => drawing.split(";").map((part) => {
  const [kind, ...v] = part.split(" ");
  switch (kind) {
    case "shadow": return box(...v.slice(0, 4), `border-radius:${radius(v[5])};box-shadow:${v[6]}px ${v[7]}px ${v[8]}px ${v[9]}px rgba(${v[4]})${ground(v[10])}`, "</div>");
    case "inset": return box(...v.slice(0, 4), `border-radius:${radius(v[5])};box-shadow:inset ${v[6]}px ${v[7]}px ${v[8]}px ${v[9]}px rgba(${v[4]})${ground(v[10])}`, "</div>");
    case "fill": return box(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${radius(v[5])}`, "</div>");
    case "group": return box(0, 0, 0, 0, `opacity:${v[0]}`);
    case "move": return box(0, 0, 0, 0, `transform-origin:0 0;transform:matrix(${v})`);
    // The second box moves what is inside back to where it was.
    case "clip": return `${box(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`)}${box(-v[0], -v[1], 0, 0, "")}`;
    default: return "</div>";
  }
}).join("");

// A clip is two boxes, so its end closes two.
const close = (drawing) => {
  const open = [];
  return drawing.split(";").flatMap((part) => {
    const kind = part.split(" ")[0];
    if (["group", "move", "clip"].includes(kind)) open.push(kind);
    return kind === "end" && open.pop() === "clip" ? ["end", "end"] : [part];
  }).join(";");
};

// Writes NAME.png with a cell for each case, and NAME.tsv with its name and drawing.
export async function record(name, cases) {
  const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
  sheet.data.fill(255);
  const browser = await chromium.launch({ headless: true, args: FLAGS });
  const shoot = async ([i, [, drawing]]) => {
    const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
    await page.setContent(`<style>body{margin:0;background:#f6f1e7;overflow:hidden}div{position:absolute}</style>${html(close(drawing))}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
    await page.close();
  };
  const left = [...cases.entries()];
  await Promise.all([1, 2, 3, 4].map(async () => { while (left.length > 0) await shoot(left.shift()); }));
  writeFileSync(`${FOLDER}/${name}.png`, PNG.sync.write(sheet, { colorType: 2 }));
  writeFileSync(`${FOLDER}/${name}.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
  await browser.close();
}
