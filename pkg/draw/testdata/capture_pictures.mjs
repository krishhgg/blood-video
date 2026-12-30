// Records elements that are finished pictures of their own in Chromium, because an animation runs on them.
//   node pkg/draw/testdata/capture_pictures.mjs            chosen drawings: pictures.png and pictures.tsv
//   node pkg/draw/testdata/capture_pictures.mjs SEED       400 random ones: pictures-SEED.png and pictures-SEED.tsv. With TURN=1 they are turned, with TURN=half every second one
//   OPAQUE=1 with a seed has images over a coloured box, whose files have an alpha channel or not, and which cover the element or not
//   AGAIN=1 with a seed has other ones: boxes over a text, turned pictures with a whole number of pixels, and turned opaque ones with a text that are cut
// OUT is the folder to write to. The parts of a drawing are those of capture_filters.mjs, and this one:
//   picture X Y WIDTH HEIGHT KIND WAY LEFT TOP ACROSS DOWN    the box around all boxes in the element, the kind of the contract, the animated
//   property, and the box of the element itself
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(path.resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const [WIDE, HIGH, COLUMNS] = [56, 44, 10];
const FOLDER = "pkg/draw/testdata";
const OUT = process.env.OUT ?? FOLDER;

// The box of a text has the ascent and the descent of the font, which are whole pixels, and the width of the letters.
const WIDTHS = { H: 0.692, Ha: 1.368 };
const rows = (size) => [Math.round(1.05 * size), Math.round(0.35 * size)];
const around = (at, inside) => {
  let [left, top, right, bottom] = [at[0], at[1], at[0] + at[2], at[1] + at[3]];
  for (const part of inside) {
    if (part === "end") continue;
    const [kind, ...v] = part.split(" "), [x, y, w, h] = v.map(Number), [up, down] = kind === "text" ? rows(w) : [0, h];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y - up), Math.max(right, Math.ceil(x + (kind === "text" ? WIDTHS[v[4]] * w : w))), Math.max(bottom, y + down)];
  }
  return [left, top, right - left, bottom - top];
};
// The space of the element is that of the page, so `T` is the matrix that the display list has.
const element = ({ scale = 1, turn = 0, x = 0, y = 0, at, way, opacity = 1, own = "", inside = [], outside = "" }) => {
  const kind = way === "filter" ? "filter" : way === "transform" && x === 0 && y === 0 ? "still" : "layer";
  // The angle and the scale are written once more, because the matrix is rounded.
  const [cos, sin] = [Math.cos, Math.sin].map((f) => +(f((turn * Math.PI) / 180) * scale).toFixed(9));
  const open = [outside, scale !== 1 || turn || x || y ? `move ${cos} ${sin} ${-sin} ${cos} ${x} ${y} ${turn} ${scale}` : "", opacity < 1 ? `group ${opacity}` : "", `picture ${around(at, inside).join(" ")} ${kind} ${way} ${at.join(" ")}`].filter(Boolean);
  return [...open, own && `fill ${at.join(" ")} ${own}`, ...inside, ...open.map(() => "end")].filter(Boolean).join(";");
};

const WAYS = ["opacity", "transform", "filter"];
const chosen = () => {
  const at = [10, 8, 32, 24];
  const moves = { "moved": { x: 0.3, y: 0.6 }, "smaller": { scale: 0.87, x: 3, y: 2 }, "larger": { scale: 1.13, x: -3, y: -2 }, "larger, moved": { scale: 1.13, x: -3.3, y: -2.4 }, "larger, no move": { scale: 1.13 }, "turned": { turn: 4, x: 2, y: -2 }, "turned, larger": { turn: 20, scale: 1.13, x: 9.3, y: -11.4 }, "turned back": { turn: 180, x: 52, y: 40 }, "a quarter turn": { turn: 90, x: 46.3, y: -5 } };
  const looks = {
    "opaque": { own: "40,90,200,1 0" }, "opaque, box": { own: "40,90,200,1 0", inside: ["fill 14 12 10 9 250,240,60,1 0"] }, "translucent": { own: "40,90,200,0.5 0" }, "translucent, box": { own: "40,90,200,0.5 0", inside: ["fill 14 12 10 9 250,240,60,1 0"] },
    "round": { own: "40,90,200,1 7", inside: ["fill 18 14 10 9 250,240,60,1 0"] }, "box": { inside: ["fill 14 12 20 13 250,240,60,1 0"] }, "reaches out": { inside: ["fill 6 12 20 25 250,240,60,1 0", "fill 20 14 28 9 200,40,90,0.7 0"] },
    "opaque, reaches out": { own: "40,90,200,1 0", inside: ["fill 30 14 18 9 250,240,60,1 0"] }, "text": { inside: ["text 13 25 14 255,255,255,1 Ha"] }, "text, reaches out": { inside: ["text 12 27 20 255,255,255,1 Ha"] }, "round, text": { own: "40,90,200,1 7", inside: ["text 14 27 20 255,255,255,1 H"] }, "opaque, text": { own: "40,90,200,1 0", inside: ["text 14 25 14 255,255,255,1 H"] }, "opaque, text reaches out": { own: "40,90,200,1 0", inside: ["text 14 27 20 255,255,255,1 H"] },
    "image": { inside: ["image 12 10 24 18 even"] }, "faint": { opacity: 0.6, own: "40,90,200,1 0", inside: ["fill 14 12 10 9 250,240,60,1 0"] }, "in a clip": { outside: "clip 14 12 24 16 0", own: "40,90,200,1 0", inside: ["fill 20 14 10 9 250,240,60,1 0"] }, "in a group": { outside: "group 0.6", inside: ["fill 14 12 20 13 250,240,60,1 0"] },
  };
  return Object.entries(moves).flatMap(([how, move]) => Object.entries(looks).flatMap(([what, look]) => WAYS.filter((way) => !(way !== "opacity" && look.opacity)).map((way) => [`${how}, ${what}, ${way}`, element({ ...move, ...look, at, way })])));
};

const random = (seed) => {
  let s = seed >>> 0;
  const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
  const pick = (a) => a[below(a.length)];
  const color = () => `${below(256)},${below(256)},${below(256)},${pick([1, 1, 1, 0.75, 0.4])}`;
  const part = (from, to) => +(from + (below(1001) / 1000) * (to - from)).toFixed(2);
  return Array.from({ length: 400 }, (_, i) => {
    const turned = process.env.TURN === "half" ? i % 2 === 1 : !!process.env.TURN;
    const at = [6 + below(8), 5 + below(6), 24 + below(16), 20 + below(10)], [x, y, w, h] = at, how = turned ? pick(["moved", "both"]) : pick(["moved", "scaled", "both"]), way = pick(WAYS);
    const inside = Array.from({ length: below(4) }, () => {
      const [a, b] = [5 + below(w), 5 + below(h)], [left, top] = below(3) ? [x + below(Math.max(w - a, 0) + 1), y + below(Math.max(h - b, 0) + 1)] : [x - 5 + below(w), y - 4 + below(h)], r = `${left} ${top} ${Math.min(a, 56)} ${b}`;
      return pick([`fill ${r} ${color()} 0`, `fill ${r} ${color()} 0`, `fill ${r} ${color()} ${pick([2, 2.5])}`, `run ${r} ${color()} ${color()}`, `image ${r} even`, `text ${x + 2} ${y + 15 + below(8)} ${pick([14, 14, 20])} ${color()} ${pick(["H", "Ha"])}`]);
    });
    if (process.env.OPAQUE) {
      const what = ["whole", "whole", "fit", "parts", "over", "channel", "alpha", "round", "short", "none"][(i >> 1) % 10], all = at.join(" "), [w, h] = [at[2], at[3]];
      const under = () => pick([`fill ${all} ${color().replace(/[^,]*$/, "0.75")} 0`, `fill ${all} ${color().replace(/[^,]*$/, "1")} 7`, `fill ${x} ${y} ${w - 3 - below(6)} ${h} ${color().replace(/[^,]*$/, "1")} 0`]);
      const high = Math.min(36, (48 * h) / w), wide = (high * w) / h, first = Math.ceil(w / 2);
      const image = {
        fit: [`crop ${all} ${(48 - wide) / 2} ${(36 - high) / 2} ${wide} ${high} even`], parts: [`image ${x} ${y} ${first} ${h} even`, `fill ${x + first} ${y} ${w - first} ${h} ${color().replace(/[^,]*$/, "1")} 0`],
        over: [`image ${all} even`, pick([`text ${x + 3} ${y + 17} 14 ${color()} Ha`, `fill ${x + 4} ${y + 3} 9 8 ${color()} 0`])], channel: [`image ${all} channel`], alpha: [`image ${all} alpha`],
        round: [`clip ${all} 6`, `image ${all} even`, "end"], short: [`image ${x} ${y} ${w - 1} ${h} even`],
      }[what] ?? [`image ${all} even`];
      return [`${what} ${seed} ${i}`, element({ at, way: pick(WAYS), turn: turned ? part(-30, 30) : 0, scale: below(3) ? part(0.8, 1.3) : 1, x: part(-4, 4), y: part(-3, 3), own: "", inside: [what === "none" ? `fill ${x + 2} ${y + 2} 9 9 ${color()} 0` : under(), ...image] })];
    }
    if (process.env.AGAIN) {
      const [own, turn, scale, text] = [`${color().replace(/[^,]*$/, "1")} 0`, below(2) ? part(-30, 30) : 0, part(0.8, 1.3), `text ${x + 2} ${y + 17} 14 ${color()} ${pick(["H", "Ha"])}`];
      if (i % 3 === 0) return [`cover ${seed} ${i}`, element({ at, way, turn, scale, x: part(-4, 4), y: part(-3, 3), inside: [text, ...inside, `fill ${at.join(" ")} ${own}`].filter((p) => i % 2 || !p.startsWith("image")) })];
      const [grown, side] = pick([[1.2, 20], [1.05, 20], [0.9, 20], [1.08, 25], [1.1, 20]]), away = part(-30, 30) || 7;
      if (i % 3 === 1) return [`whole ${seed} ${i}`, element({ at: [x, y, side, side], way, turn: away, scale: grown, x: part(-4, 4), y: part(-3, 3), own, inside: below(2) ? [`fill ${x + 3} ${y + 4} 8 9 ${color()} 0`] : [] })];
      return [`cut ${seed} ${i}`, element({ at, way: pick(["opacity", "transform"]), turn: away, scale, x: part(-16, 16), y: part(-16, 16), own, inside: [text] })];
    }
    return [`random ${seed} ${i}`, element({
      at, way, inside, turn: turned ? part(-30, 30) : 0, scale: how === "moved" ? 1 : part(0.8, 1.3), x: how === "scaled" ? pick([0, 0, below(5) - 2]) : part(-4, 4), y: how === "scaled" ? pick([0, 0, below(5) - 2]) : part(-3, 3),
      own: pick(["", `${color()} 0`, `${color()} 0`, `${color()} ${pick([4, 7])}`]), opacity: way === "opacity" ? pick([1, 0.8, 0.35]) : 1,
      outside: pick(["", "", "", `group 0.${1 + below(9)}`, `clip ${2 + below(12)} ${2 + below(9)} ${24 + below(20)} ${20 + below(14)} ${pick([0, 0, 7])}`]),
    })];
  });
};

const seed = process.argv[2], cases = seed ? random(Number(seed)) : chosen(), name = seed ? `pictures-${seed}` : "pictures";
const data = (type, file) => `url(data:${type};base64,${readFileSync(file).toString("base64")})`;
const picture = data("image/png", `${FOLDER}/noise-even.png`).slice(4, -1);
// `channel` has the pixels of `even`, and an alpha channel in which all are 255.
const files = { even: picture, alpha: data("image/png", `${FOLDER}/noise-alpha.png`).slice(4, -1), channel: `data:image/png;base64,${PNG.sync.write(PNG.sync.read(readFileSync(`${FOLDER}/noise-even.png`)), { colorType: 6 }).toString("base64")}` };
const box = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
// The transform and the opacity of an element are on itself, and not on boxes around it.
const html = (drawing) => {
  let [transform, own, inGroup] = ["none", 1, false];
  const ends = [];
  return drawing.split(";").map((p, i, all) => {
    const [kind, ...v] = p.split(" "), later = all.slice(i).some((q) => q.startsWith("picture "));
    if (kind === "move") { transform = `translate(${v[4]}px,${v[5]}px)${+v[6] ? ` rotate(${v[6]}deg)` : ""} scale(${v[7]})`; inGroup = true; ends.push(""); return ""; }
    if (kind === "group" && later && (inGroup || all[i + 1].startsWith("picture "))) { own = v[0]; ends.push(""); return ""; }
    if (kind === "group") { ends.push("</div>"); return box(0, 0, 0, 0, `opacity:${v[0]}`); }
    if (kind === "clip" && all[i + 1].startsWith(`image ${v.slice(0, 4).join(" ")} `)) { ends.push(""); return ""; }
    if (kind === "clip") { ends.push("</div></div>"); return box(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`, box(-v[0], -v[1], 0, 0, "")); }
    if (kind === "picture") {
      const [way, x, y, w, h] = v.slice(5), value = { opacity: own, transform, filter: "brightness(1)" }[way], [ground, color, radius] = /^fill/.test(all[i + 1]) && all[i + 1].startsWith(`fill ${x} ${y} ${w} ${h} `) ? ["own", ...all[i + 1].split(" ").slice(5)] : [];
      ends.push("</div></div>");
      return `<style>@keyframes run{from{${way}:${value}}to{${way}:${value}}}</style>${box(x, y, w, h, `transform-origin:${-x}px ${-y}px;transform:${transform};opacity:${own};animation:run 2s linear infinite;${ground ? `background:rgba(${color});border-radius:${radius}px` : ""}`, box(-x, -y, 0, 0, ""))}`;
    }
    if (kind === "fill") return i && all[i - 1].startsWith("picture ") && p.startsWith(`fill ${all[i - 1].split(" ").slice(7).join(" ")} `) ? "" : box(...v.slice(0, 4), `background:rgba(${v[4]});border-radius:${v[5]}px`, "</div>");
    if (kind === "run") return box(...v.slice(0, 4), `background:linear-gradient(90deg,rgba(${v[4]}),rgba(${v[5]}))`, "</div>");
    // An image that fills a round clip has the round corners itself, and a part of an image is that of `object-fit: cover`.
    const cut = i && all[i - 1].startsWith(`clip ${v.slice(0, 4).join(" ")} `) ? `;border-radius:${all[i - 1].split(" ")[5]}px` : "";
    if (kind === "image" || kind === "crop") return `<img src="${files[v.at(-1)]}" style="left:${v[0]}px;top:${v[1]}px;width:${v[2]}px;height:${v[3]}px${kind === "crop" ? ";object-fit:cover" : ""}${cut}">`;
    if (kind === "text") return box(v[0], v[1] - rows(+v[2])[0], 0, 0, `font:${v[2]}px/${rows(+v[2])[0] + rows(+v[2])[1]}px Poppins;color:rgba(${v[3]})`, `${v[4]}</div>`);
    return ends.pop();
  }).join("");
};

const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--disable-lcd-text", "--force-color-profile=srgb"] });
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
  for (let i = next++; i < cases.length; i = next++) {
    await page.setContent(`<style>@font-face{font-family:Poppins;src:${data("font/ttf", "fixtures/fonts/poppins/Poppins-Regular.ttf")}}body{margin:0;background:#0b1f24}div,img{position:absolute;white-space:pre}</style><img src="${picture}" style="left:4px;top:4px">${html(cases[i][1])}`);
    await page.evaluate(async () => { await document.fonts.load("20px Poppins"); await document.fonts.ready; await Promise.all([...document.images].map((image) => image.decode())); await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); });
    PNG.bitblt(PNG.sync.read(await page.screenshot({ animations: "allow" })), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
  }
}));
await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/${name}.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/${name}.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
