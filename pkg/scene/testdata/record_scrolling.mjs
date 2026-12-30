// Compares `overflow: hidden` with `auto` and `scroll` in the browser of the reference pages, which hides scroll bars. Written down before the
// first run: every box and every pixel is the same, because all three make a box that scrolls (CSS Overflow 3, section 3.1), and nobody scrolls it.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_scrolling.mjs [every which layout has a picture, 6 if not given]
//
// Takes the layouts of the files below that have `overflow: hidden`, as they are and with words in the empty boxes, and then the ones of CHOSEN.
// It writes no file. Each line is a difference, and the last ones have the counts.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { decode } from "../../../tools/reference/lib/compare.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const FILES = ["blocks", "flex", "words", "sums", "buttons", "page", "reduced", "lines"];
const VARIANTS = ["auto", "scroll", "hidden auto", "scroll hidden", "auto visible", "visible scroll", "clip auto"];
const box = (style, inside) => `<div style="overflow: hidden; ${style}">${inside}</div>`;
const big = '<div style="width: 300px; height: 400px; flex: none"></div>';
const CHOSEN = {
  "larger in both directions": box("width: 120px; height: 80px", big),
  "sides with round corners": box("width: 120px; height: 80px; border: 7px solid; border-radius: 30px; padding: 9px", big),
  "a part of a pixel": box("width: 120.4px; height: 80.3px; margin: 7.3px 9.6px; border: 2px solid; border-radius: 11px", `Words between two pixels ${big}`),
  "a reversed column": box("width: 120px; height: 80px; display: flex; flex-direction: column-reverse", `<div>One</div>${big}<div>Two</div>`),
  "a reversed row": box("width: 120px; height: 80px; display: flex; flex-direction: row-reverse", `<div>One</div>${big}<div>Two</div>`),
  "ends that stick out": box("width: 120px; height: 80px; display: flex; flex-direction: column; justify-content: flex-end", `${big}<div>Two</div>`),
  "centred and larger": box("width: 120px; height: 80px; display: flex; align-items: center; justify-content: center", big),
  "out at the top and left": box("width: 120px; height: 80px; position: relative", '<div style="position: absolute; left: -30px; top: -20px; width: 90px; height: 70px"></div>'),
  "out at the bottom": box("width: 120px; height: 80px; position: relative; padding: 10px", '<div style="position: absolute; left: 30px; bottom: -20px; width: 90px; height: 70px"></div>'),
  "a height in %": box("width: 120px; height: 80px", '<div style="height: 50%"><div style="height: 50%"></div></div>'),
  "a height in % in a flex item": `<div style="display: flex; height: 90px">${box("flex: 1", '<div style="height: 50%; width: 30px"></div>')}</div>`,
  "a height in % in a column": `<div style="display: flex; flex-direction: column; height: 90px">${box("flex: 1 1 auto", '<div style="height: 150%; width: 30px"></div>')}<div style="height: 30px"></div></div>`,
  "a height in % in a stretched item": `<div style="display: flex"><div style="height: 70px; width: 9px"></div>${box("width: 50px", '<div style="height: 100%; width: 30px"></div>')}</div>`,
  "an automatic height with %": box("width: 120px; max-height: 60px", '<div style="height: 50%">Text</div><div style="height: 90px"></div>'),
  "a narrow item in a row": `<div style="display: flex; width: 100px">${box("", "Unbreakablewordhere")}<div>Neighbour</div></div>`,
  "a low item in a column": `<div style="display: flex; flex-direction: column; height: 50px">${box("", big)}<div>Neighbour</div></div>`,
  "beside words": `<div>Before ${box("display: inline-block; width: 60px; height: 30px", "Inside it")} after</div>`,
  "on the baseline": `<div style="display: flex; align-items: baseline"><div style="font-size: 40px">Big</div>${box("height: 30px; width: 90px", "<div>One</div><div>Two</div><div>Three</div>")}</div>`,
  "beside a float of margins": `<div>${box("margin: 20px 0", '<div style="margin: 15px 0; height: 20px"></div>')}<div style="margin: 9px 0; height: 20px"></div></div>`,
  "a grid": box("display: grid; row-gap: 4px; width: 200px; height: 50px", "<div>One</div><div>Two</div><div>Three</div><div>Four</div>"),
  "in a grid": `<div style="display: grid; grid-template-columns: 1fr 1fr; width: 200px">${box("", "Unbreakablewordherethatislong")}<div>Two</div></div>`,
  "room for scroll bars": box("width: 120px; height: 80px; scrollbar-gutter: stable both-edges", big),
  "thin scroll bars": box("width: 120px; height: 80px; scrollbar-width: thin", big),
  "coloured scroll bars": box("width: 120px; height: 80px; scrollbar-color: red blue", big),
  "scroll bars with a size": `<style>::-webkit-scrollbar { width: 20px; height: 10px } ::-webkit-scrollbar-thumb { background: red }</style>${box("width: 120px; height: 80px", big)}`,
  "in a moved box": `<div style="transform: translate(3.4px, 5.7px) scale(1.3) rotate(4deg); transform-origin: 0 0; width: 200px">${box("width: 120px; height: 80px; border-radius: 9px", `Words ${big}`)}</div>`,
  "in a translucent box": `<div style="opacity: 0.6">${box("width: 120px; height: 80px", `Words ${big}`)}</div>`,
  "in each other": box("width: 200px; height: 90px; padding: 5px", box("width: 150px; height: 70px", `Words ${big}`) + big),
  "an ellipsis": box("width: 60px; white-space: nowrap; text-overflow: ellipsis", "Words that do not fit"),
  "words that do not fit": box("width: 60px; height: 33px; line-height: 1.35", "Words that do not fit into this box at all"),
  "a table": box("width: 100px; height: 50px", '<div style="min-width: 100%; display: table"><div style="display: flex; flex-direction: column; gap: 3px"><div>One</div><div>Two</div><div>Three</div></div></div>'),
};

const every = Number(process.argv[2] ?? 6);
const layouts = [];
for (const name of FILES) {
  readFileSync(new URL(`${name}.txt`, import.meta.url), "utf8").split("\n").forEach((line, at) => {
    if (!line.includes("overflow: hidden") || !line.startsWith("<")) return;
    layouts.push([`${name}.txt:${at + 1}`, line], [`${name}.txt:${at + 1} with words`, line.replace(/><\/div>/g, ">Ag jx</div>")]);
  });
}
for (const [name, html] of Object.entries(CHOSEN)) layouts.push([name, html]);

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
// For its fonts, and for the same rules as in the other recordings.
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
await page.addStyleTag({ content: "body { margin: 0; font: 15px/1.4 Poppins } * { box-sizing: border-box }" });
const show = (html) =>
  page.evaluate(async (html) => {
    document.body.innerHTML = html;
    await Promise.all([...document.images].map((one) => one.decode()));
    const all = [...document.body.querySelectorAll("*:not(style)")];
    // Each box has a colour of its own, and those under it show through.
    all.forEach((one, at) => (one.style.backgroundColor = `hsl(${(at * 67) % 360} 80% 50% / 0.5)`));
    return JSON.stringify(all.map((one) => { const r = one.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, one.clientWidth, one.clientHeight, one.scrollTop, one.scrollLeft]; }));
  }, html);
const picture = async () => decode(await page.screenshot({ animations: "disabled" })).data;

const count = { layouts: layouts.length, compared: 0, "other boxes": 0, pictures: 0, "other pictures": 0, "more than 2 of 255 off": 0 };
for (const [at, [name, html]] of layouts.entries()) {
  const isChosen = name in CHOSEN;
  const hasPicture = isChosen || at % every === 0;
  const boxes = await show(html);
  const drawn = hasPicture ? await picture() : null;
  for (const [n, variant] of VARIANTS.entries()) {
    const other = html.replaceAll("overflow: hidden", `overflow: ${variant}`);
    count.compared++;
    const same = (await show(other)) === boxes;
    if (!same) { count["other boxes"]++; console.log(`boxes\t${name}\t${variant}`); }
    // All of them for the chosen ones, and else one of the first two.
    if (drawn === null || !(isChosen || n === (at / every) % 2)) continue;
    count.pictures++;
    const now = await picture();
    let [most, pixels] = [0, 0];
    for (let i = 0; i < now.length; i += 4) {
      const off = Math.max(Math.abs(now[i] - drawn[i]), Math.abs(now[i + 1] - drawn[i + 1]), Math.abs(now[i + 2] - drawn[i + 2]));
      if (off > 0) pixels++;
      most = Math.max(most, off);
    }
    if (most > 0) { count["other pictures"]++; console.log(`picture\t${name}\t${variant}\t${pixels} pixels, up to ${most}`); }
    if (most > 2) count["more than 2 of 255 off"]++;
  }
}
// What is drawn inside, by what moves the box. Only a box that is moved by a part of a pixel, scaled or turned may differ.
const words = "Words of many letters";
const plain = (style) => `<div style="background: #27a8; ${style}">${words}</div>${big}`;
const above = '<div style="background: #fc3; height: 30px; width: 40px"></div>';
const INSIDE = {
  words, moved: plain("transform: translate(3.4px, 5.7px)"), turned: plain("transform: rotate(5deg)"), scaled: plain("transform: scale(1.4)"),
  faint: plain("opacity: 0.4"), blurred: plain("filter: blur(3px)"), masked: plain("mask-image: linear-gradient(red, transparent)"),
  "blurred behind": above + plain("backdrop-filter: blur(3px); margin-top: -20px"), blended: above + plain("mix-blend-mode: multiply; margin-top: -20px"),
  image: `<img src="../title-card/public/river.png" style="width: 133.3px; height: 77.7px; border-radius: 9px">${big}`,
  gradient: `<div style="background: linear-gradient(30deg, red, blue 40%, #fc3); height: 77.7px; margin: 3.3px"></div>${big}`,
  shadow: `<div style="box-shadow: 3px 4px 9px #000; height: 40px; margin: 12.6px; border-radius: 9px"></div>${big}`,
  "a layer": plain("will-change: transform"), absolute: plain("position: absolute; top: 12.3px; left: 14.6px"),
};
const OWN = ["", "position: relative", "margin: 7.3px 9.6px", "border-radius: 20px", "opacity: 0.5", "transform: translate(3px, 4px)", "will-change: transform", "filter: blur(2px)", "mask-image: linear-gradient(red, transparent)", "background: linear-gradient(red, blue)", "transform: translate(3.5px, 4.2px)", "transform: scale(1.3)", "transform: rotate(5deg)"];
const AROUND = ["", "transform: translate(3px, 5px)", "transform: translateZ(0)", "will-change: transform; margin: 3.3px 4.6px", "transform: translate(3.4px, 5.7px)", "transform: scale(1.3)"];
const isPart = (style) => /^transform: .*(\d\.\d|rotate)/.test(style);
const inside = { "moved by whole pixels": [0, 0, 0], "moved by parts, scaled or turned": [0, 0, 0] };
for (const around of AROUND) for (const own of OWN) for (const [name, content] of Object.entries(INSIDE)) {
  const html = (overflow) => `<div style="padding: 20px; ${around}"><div style="width: 120px; height: 80px; ${own}; overflow: ${overflow}">${content}</div></div>`;
  const drawn = [];
  for (const overflow of ["hidden", "auto", "scroll"]) {
    await page.evaluate(async (html) => { document.body.innerHTML = html; await Promise.all([...document.images].map((one) => one.decode())); }, html(overflow));
    drawn.push(await picture());
  }
  const counts = inside[isPart(around) || isPart(own) ? "moved by parts, scaled or turned" : "moved by whole pixels"];
  for (const now of drawn.slice(1)) {
    let [most, bytes] = [0, 0];
    for (let i = 0; i < now.length; i++) { const off = Math.abs(now[i] - drawn[0][i]); most = Math.max(most, off); if (off > 2) bytes++; }
    counts[0]++;
    if (most > 2) counts[1]++;
    counts[2] = Math.max(counts[2], most);
    if (most > 20 && counts === inside["moved by whole pixels"]) console.log(`inside\t${name}\t${around}\t${own}\t${bytes} bytes, up to ${most}`);
  }
}
for (const [what, [pictures, other, most]] of Object.entries(inside)) console.log(`inside: ${what}\t${pictures} pictures, ${other} with more than 2 of 255 off, up to ${most}`);

// Where it starts, if it has places to stop at.
const places = new Set();
for (const overflow of ["hidden", "auto", "scroll"]) for (const type of ["none", "x mandatory", "y mandatory", "both mandatory", "x proximity"]) for (const align of ["none", "start", "center", "end"]) {
  places.add(await page.evaluate(([overflow, type, align]) => {
    const item = `<div style="flex: none; width: 140px; height: 90px; scroll-snap-align: ${align}"></div>`;
    document.body.innerHTML = `<div style="overflow: ${overflow}; scroll-snap-type: ${type}; width: 100px; height: 60px; display: flex">${item}${item}</div>`;
    const box = document.body.firstChild;
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(`${box.scrollLeft},${box.scrollTop}`))));
  }, [overflow, type, align]));
}
console.log("starts at", [...places].join(" "));
console.log(browser.version(), process.platform, process.arch, JSON.stringify(count));
await browser.close();
