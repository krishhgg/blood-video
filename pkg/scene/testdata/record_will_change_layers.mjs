// Records for each property that Chromium knows how an element with it in `will-change` is drawn: like one without, like
// one with `will-change: opacity`, or like one with `will-change: transform`. The pictures have a box and a text on whole
// pixels, between two pixels, scaled, turned, and moved by a transform that ends between two pixels, each as a static, a relative and an absolute box.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_will_change_layers.mjs > pkg/scene/testdata/will-change-layers.tsv
//
// Per property and place the names of those with the same picture, or ? if it is another one. Properties that change no
// picture are not listed.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
const browser = await launch(); const page = await browser.newPage({ viewport: { width: 300, height: 120 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href); await page.evaluate(() => document.fonts.ready);
const names = await page.evaluate(() => { const s = getComputedStyle(document.body), all = new Set(Array.from(s)); for (const n of Object.keys(CSSStyleDeclaration.prototype).concat(Object.getOwnPropertyNames(s))) all.add(n.replace(/^(webkit|moz)(?=[A-Z])/, "-$1").replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)); return [...all.add("inset").add("scroll-position").add("contents").add("--mine")].filter((n) => CSS.supports("will-change", n)).sort(); });
const places = { whole: "left: 0", parts: "left: 0.4px; margin: 0.3px 0 0 0.4px; padding: 0.3px", scaled: "transform: scale(0.93, 1.07)", turned: "transform: rotate(7deg)", moved: "transform: translate(0.3px, 0.6px)" };
const inner = ['<div style="background: #06c; width: 60.4px; height: 21px"></div>', "River keeps"];
const shot = async (will, place) => {
  const one = (position, i) => inner.map((what, j) => `<div style="position: absolute; left: ${10 + 95 * i}px; top: ${20 + 50 * j}px; width: 80px; height: 40px"><div style="position: ${position}; width: 70px; font: 15px/1.3 'PT Serif'; color: #000; ${places[place]}; will-change: ${will}">${what}</div></div>`).join("");
  await page.evaluate((h) => { document.body.innerHTML = h; }, ["static", "relative", "absolute"].map(one).join(""));
  return (await page.screenshot()).toString("base64");
};
const known = {};
for (const place of Object.keys(places)) known[place] = { auto: await shot("auto", place), opacity: await shot("opacity", place), transform: await shot("transform", place) };
console.log(["property", ...Object.keys(places)].join("\t"));
let same = 0;
for (const name of names) {
  const row = [];
  for (const place of Object.keys(places)) { const got = await shot(name, place); row.push(Object.keys(known[place]).filter((k) => known[place][k] === got).join(" ") || "?"); }
  if (row.some((r) => !r.startsWith("auto"))) console.log([name, ...row].join("\t")); else same++;
}
console.log(`# ${names.length} properties, ${same} without a difference`);
await browser.close();
