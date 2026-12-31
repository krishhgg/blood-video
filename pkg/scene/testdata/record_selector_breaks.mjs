// Records where a line may break in texts with U+FE0F and U+FE0E, for break_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_selector_breaks.mjs [seed] > pkg/scene/testdata/selector-breaks.tsv
//
// Each line: the text, and the places where its lines start in a box without width, counted in code points.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const bases = [..."❤👋✔⚠☝⚙▶"], others = [..."Aaя1 -()“”!,.…/→$%👋❤★—:'"], selectors = ["\uFE0F", "\uFE0E"];
let state = Number(process.argv[2] ?? 1) * 7919;
const below = (n) => (state = (state * 16807) % 2147483647) % n, pick = (list) => list[below(list.length)];
const texts = [];
for (const base of bases) {
  for (const s of selectors) {
    const c = base + s;
    for (const o of others) texts.push(`A${c}${o}A`, `A${o}${c}A`, `${o}${c}${o}`);
    for (const other of bases) texts.push(c + other + pick(selectors));
  }
}
while (texts.length < 2000) texts.push(Array.from({ length: 3 + below(5) }, () => (below(2) ? pick(others) : pick(bases) + pick(selectors))).join(""));

const browser = await launch(), page = await browser.newPage();
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const rows = await page.evaluate((texts) => {
  document.documentElement.lang = "en";
  const box = document.createElement("div"), range = document.createRange();
  box.style.cssText = "position: absolute; width: 0; font: 20px/20px Poppins; font-kerning: none";
  document.body.replaceChildren(box);
  return texts.map((text) => {
    box.textContent = text;
    const starts = [];
    let [at, n, y] = [0, 0, null];
    for (const c of text) {
      range.setStart(box.firstChild, at);
      range.setEnd(box.firstChild, (at += c.length));
      const rect = [...range.getClientRects()].filter((r) => r.width > 0).at(-1);
      if (rect && c !== " ") {
        if (y !== null && rect.y > y + 1) starts.push(n);
        y = rect.y;
      }
      n += 1;
    }
    return `${text}\t${starts.join(",")}`;
  });
}, texts.filter((text) => text === text.trim()));
console.log(rows.join("\n"));
await browser.close();
