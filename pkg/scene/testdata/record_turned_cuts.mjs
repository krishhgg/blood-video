// Records pictures of Chromium of turned and skewed cards, pictures and texts that leave a box with `overflow: hidden` or the
// frame, to compare the pictures of this repository with them.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_turned_cuts.mjs <seed> <count> <folder>
//
// Prints one line per page of 320 by 180 px with its kind and its HTML, and writes the picture of page n as <n>.png into the
// folder. The kinds go around. "inside" and "frame without a clip" show what is off without any clip.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [seed = "20261231", count = "350", folder = "turned-cuts"] = process.argv.slice(2);
let state = Number(seed);
const below = (n) => {
  state = Number((BigInt(state) * 48271n) % 2147483647n);
  return state % n;
};
const pick = (list) => list[below(list.length)];
const color = (least, most) => `rgb(${least + below(most - least)}, ${least + below(most - least)}, ${least + below(most - least)})`;
const words = (n) => Array.from({ length: n }, () => pick(["frame", "Video", "of", "one", "quick", "gy", "River"])).join(" ");
const angle = () => pick(["1deg", "-2deg", "3deg", "5deg", "-6deg", "8deg", "12deg", "-15deg", "20deg", "-30deg", "45deg", "70deg", "0.1rad"]);
const transform = () => pick([`rotate(${angle()})`, `rotate(${angle()})`, `rotate(${angle()})`, `scale(${pick(["1.2", "0.8", "1.05"])}) rotate(${angle()})`, `translate(${below(9)}px, ${below(9)}.5px) rotate(${angle()})`, `skewX(${angle()})`]);

const CONTENTS = {
  card: (at) => `<div style="${at}; width: 110px; height: 70px; box-sizing: border-box; padding: 8px; line-height: 1.3; background-color: ${color(0, 256)}; color: ${pick(["#fff", "#111"])}; font-size: 14px">${words(5)}</div>`,
  "round card": (at) => `<div style="${at}; width: 110px; height: 70px; box-sizing: border-box; padding: 8px; line-height: 1.3; border-radius: ${pick([6, 12, 20])}px; background-color: ${color(0, 256)}; color: ${pick(["#fff", "#111"])}; font-size: 14px${pick(["", "; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4)"])}">${words(5)}</div>`,
  picture: (at) => `<img src="lantern.png" style="${at}; width: ${pick([120, 140, 160])}px; height: 90px; object-fit: cover" />`,
  "round picture": (at) => `<img src="lantern.png" style="${at}; width: ${pick([120, 140, 160])}px; height: 90px; object-fit: cover; border-radius: ${pick([8, 16])}px" />`,
  text: (at) => `<div style="${at}; width: 150px; color: ${color(0, 120)}; font-size: ${pick([18, 24, 32])}px; line-height: 1.2">${words(3)}</div>`,
};
// Where the clip is, and where the contents go so that they lie over one of its edges or corners.
const over = (x, y, w, h) => {
  const [side, down] = pick([[0, 1], [2, 1], [1, 0], [1, 2], [0, 0], [2, 2]]);
  return `position: absolute; left: ${[x - 60, x + w / 2 - 60, x + w - 60][side] + below(21) - 10}px; top: ${[y - 40, y + h / 2 - 40, y + h - 40][down] + below(21) - 10}px`;
};
const back = () => color(200, 256);
const PLACES = {
  "frame with a clip": (make) => `<div style="position: absolute; inset: 0; overflow: hidden; background-color: ${back()}">${make(over(0, 0, 320, 180))}</div>`,
  "in a card over the edge": (make) => `<div style="position: absolute; inset: 0; overflow: hidden; background-color: ${back()}"><div style="${over(0, 0, 320, 180)}; width: 150px; height: 100px; background-color: ${color(0, 256)}">${make(`position: absolute; left: ${below(30)}px; top: ${below(20)}px`)}</div></div>`,
  "smaller clip": (make) => `<div style="position: absolute; left: 60px; top: 40px; width: 200px; height: 100px; overflow: hidden; background-color: ${back()}">${make(over(0, 0, 200, 100))}</div>`,
  "round clip": (make) => `<div style="position: absolute; left: 60px; top: 40px; width: 200px; height: 100px; overflow: hidden; border-radius: ${pick([10, 24])}px; background-color: ${back()}">${make(over(0, 0, 200, 100))}</div>`,
  "frame without a clip": (make) => `<div style="position: absolute; inset: 0; background-color: ${back()}">${make(over(0, 0, 320, 180))}</div>`,
  inside: (make) => `<div style="position: absolute; inset: 0; overflow: hidden; background-color: ${back()}">${make(`position: absolute; left: ${90 + below(31)}px; top: ${40 + below(21)}px`)}</div>`,
};
const KINDS = Object.keys(PLACES).flatMap((place) => Object.keys(CONTENTS).map((what) => [place, what]));

mkdirSync(folder, { recursive: true });
const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url)).toString("base64");
const lantern = `data:image/png;base64,${readFileSync(new URL("../../../fixtures/layout/lantern.png", import.meta.url)).toString("base64")}`;
const browser = await launch();
for (let n = 0; n < Number(count); n++) {
  const [place, what] = KINDS[n % KINDS.length];
  const html = `<div id="root" style="position: relative; width: 320px; height: 180px; background-color: #fff; font-family: Poppins">${PLACES[place]((at) => CONTENTS[what](`${at}; transform: ${transform()}`))}</div>`;
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${font}) } body { margin: 0 }</style><body>${html.replaceAll("lantern.png", lantern)}</body></html>`);
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((e) => e.decode())]));
  writeFileSync(`${folder}/${n}.png`, await page.screenshot());
  await page.close();
  console.log(JSON.stringify({ kind: `${place}, ${what}`, html }));
}
await browser.close();
