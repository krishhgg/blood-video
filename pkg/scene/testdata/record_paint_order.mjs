// Records the values of `paint-order`, for stroke_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_paint_order.mjs > pkg/scene/testdata/paint-order.tsv
//
// Each row: a value, what the element computes with it, or nothing if the browser does not take the value, and what a child computes.
import { launch } from "../../../tools/reference/lib/browser.mjs";
const browser = await launch(), page = await browser.newPage();
await page.setContent(`<div id="outer"><div id="box"><span id="text">H</span></div></div>`);
const words = ["normal", "fill", "stroke", "markers"], values = ["", "auto", "none", "0", "fill, stroke", "STROKE Fill", "stroke/fill", "fill stroke markers fill", "normal normal"];
for (const a of words) { values.push(a); for (const b of words) { values.push(`${a} ${b}`); for (const c of words) values.push(`${a} ${b} ${c}`); } }
console.log(`# ${await browser.version()}`);
for (const value of values) {
  const got = await page.evaluate((value) => {
    const box = document.getElementById("box"); box.style.cssText = ""; box.style.setProperty("paint-order", value);
    const read = (id) => getComputedStyle(document.getElementById(id)).paintOrder;
    return box.style.length ? [read("box"), read("text")] : ["", ""];
  }, value);
  console.log([value, ...got].join("\t"));
}
await browser.close();
