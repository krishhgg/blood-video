// Records boxes with `overflow: auto`, `scroll` or two values against the same page with `overflow: hidden`, for scrolling_tests.blood: chosen
// layouts, and contents of 14 kinds in boxes with 13 styles under 6 elements around them.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_scroll_pairs.mjs [every, 1 if not given] > pkg/scene/testdata/scroll-pairs.jsonl
//
// Each line is as in scrolled.jsonl. `same_size` says whether every element has the same place and size with `hidden`, and nothing is scrolled.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { compareBox } from "../../../tools/reference/lib/compare.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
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

const words = "Words of many letters";
const plain = (style) => `<div style="background: #27a8; ${style}">${words}</div>${big}`;
const above = '<div style="background: #fc3; height: 30px; width: 40px"></div>';
const INSIDE = {
  words, moved: plain("transform: translate(3.4px, 5.7px)"), turned: plain("transform: rotate(5deg)"), scaled: plain("transform: scale(1.4)"),
  faint: plain("opacity: 0.4"), blurred: plain("filter: blur(3px)"), masked: plain("mask-image: linear-gradient(red, transparent)"),
  "blurred behind": above + plain("backdrop-filter: blur(3px); margin-top: -20px"), blended: above + plain("mix-blend-mode: multiply; margin-top: -20px"),
  image: `<img src="lantern.png" style="width: 133.3px; height: 77.7px; border-radius: 9px">${big}`,
  gradient: `<div style="background: linear-gradient(30deg, red, blue 40%, #fc3); height: 77.7px; margin: 3.3px"></div>${big}`,
  shadow: `<div style="box-shadow: 3px 4px 9px #000; height: 40px; margin: 12.6px; border-radius: 9px"></div>${big}`,
  "a layer": plain("will-change: transform"), absolute: plain("position: absolute; top: 12.3px; left: 14.6px"),
};
const OWN = ["", "position: relative", "margin: 7.3px 9.6px", "border-radius: 20px", "opacity: 0.5", "transform: translate(3px, 4px)", "will-change: transform", "filter: blur(2px)", "mask-image: linear-gradient(red, transparent)", "background: linear-gradient(red, blue)", "transform: translate(3.5px, 4.2px)", "transform: scale(1.3)", "transform: rotate(5deg)"];
const AROUND = ["", "transform: translate(3px, 5px)", "transform: translateZ(0)", "will-change: transform; margin: 3.3px 4.6px", "transform: translate(3.4px, 5.7px)", "transform: scale(1.3)"];

const cases = [];
for (const [name, html] of Object.entries(CHOSEN)) for (const variant of VARIANTS) cases.push([name, html, variant]);
for (const around of AROUND) for (const own of OWN) for (const [name, content] of Object.entries(INSIDE)) {
  cases.push([name, `<div style="padding: 20px; ${around}"><div style="width: 120px; height: 80px; ${own ? `${own}; ` : ""}overflow: hidden">${content}</div></div>`, cases.length % 2 ? "auto" : "scroll"]);
}

const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url)).toString("base64");
const lantern = `data:image/png;base64,${readFileSync(new URL("../../../fixtures/layout/lantern.png", import.meta.url)).toString("base64")}`;
const browser = await launch();
// The lowest SSIM of a block of 32 by 32 pixels, at every 8th pixel.
const worstBlock = (a, b) => {
  let worst = 1;
  for (let y = 0; y + 32 <= a.height; y += 8) for (let x = 0; x + 32 <= a.width; x += 8) worst = Math.min(worst, compareBox(a, b, { x, y, width: 32, height: 32 }).ssim);
  return Math.round(worst * 10000) / 10000;
};
// A new page for each picture: after a change of the style Chromium keeps parts of the picture before.
const look = async (html) => {
  const page = await browser.newPage({ viewport: { width: 240, height: 160 } });
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${font}) } body { margin: 0; font: 12px Poppins } * { box-sizing: border-box }</style><body>${html.replaceAll("lantern.png", lantern)}</body></html>`);
  const [scrolls, places] = await page.evaluate(async () => {
    await Promise.all([document.fonts.ready, ...[...document.images].map((e) => e.decode())]);
    const all = [...document.body.querySelectorAll("*:not(style)")];
    const e = all.find((d) => d.style.overflow !== "");
    const s = getComputedStyle(e);
    const can = (value) => value === "auto" || value === "scroll";
    return [[can(s.overflowX) && e.scrollWidth > e.clientWidth, can(s.overflowY) && e.scrollHeight > e.clientHeight], JSON.stringify(all.map((one) => { const r = one.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, one.clientWidth, one.clientHeight, one.scrollTop, one.scrollLeft]; }))];
  });
  const picture = PNG.sync.read(await page.screenshot());
  await page.close();
  return { scrolls, places, picture };
};
const step = Number(process.argv[2] ?? "1");
const lines = [];
let next = 0;
await Promise.all([0, 1, 2, 3].map(async () => {
  while (next < cases.length) {
    const i = next++;
    if (i % step !== 0) continue;
    const [kind, hidden, variant] = cases[i];
    const html = hidden.replaceAll("overflow: hidden", `overflow: ${variant}`);
    const [one, two] = [await look(html), await look(hidden)];
    let [most, pixels, clear] = [0, 0, 0];
    for (let k = 0; k < one.picture.data.length; k += 4) {
      const off = Math.max(...[0, 1, 2].map((c) => Math.abs(one.picture.data[k + c] - two.picture.data[k + c])));
      most = Math.max(most, off);
      if (off > 0) pixels++;
      if (off > 2) clear++;
    }
    lines[i] = JSON.stringify({ kind, html, scrolls: one.scrolls, same_size: one.places === two.places, most, pixels, clear, block: most > 2 ? worstBlock(one.picture, two.picture) : 1 });
  }
}));
console.log(lines.filter((line) => line).join("\n"));
await browser.close();
