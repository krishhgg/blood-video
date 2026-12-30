// Records how Chromium draws lines under text, and the gaps that it leaves around letters.
// Run it from the root of the repository, after `npm --prefix tools/reference ci`:
//   node pkg/scene/testdata/record_underlines.mjs FOLDER SEED PAGES
// It writes the pages and their screenshots, with three texts on each. But for the kind `seen` the letters are transparent.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(pathToFileURL(`${process.cwd()}/tools/reference/package.json`));
const { chromium } = require("playwright");
const [folder, seed, count] = process.argv.slice(2);
const out = `${process.cwd()}/${folder}`;
mkdirSync(out, { recursive: true });
let state = Number(seed);
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(random() * list.length)];
const int = (a, b) => a + Math.floor(random() * (b - a + 1));

const FONTS = [["Poppins", 400, "poppins/Poppins-Regular"], ["Poppins", 700, "poppins/Poppins-Bold"], ["PT Serif", 400, "ptserif/PT_Serif-Web-Regular"], ["PT Serif", 700, "ptserif/PT_Serif-Web-Bold"]];
const KINDS = ["plain", "gap", "gap", "nested", "wrapped", "center", "scaled", "moved", "twice", "seen"];
// Without "f": PT Serif replaces "fi" and "fl" with ligatures, and we refuse those (docs/reference-lab.md).
const HIGH = "HnxaeEikztR", LOW = "gjpqy,;(Q)[]", ANY = "abcdeghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:;!?()[]{}/_-+*#%$@|";
const word = (letters, n) => Array.from({ length: n }, () => pick([...letters])).join("");
const gapWord = (n) => Array.from({ length: n }, () => pick([...pick([HIGH, HIGH, LOW, ANY])])).join("");
const text = (n) => Array.from({ length: n }, () => gapWord(int(2, 6))).join(" ");
const safe = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const cell = (kind, row) => {
  const [family, weight] = pick(FONTS);
  const small = kind === "wrapped" || kind === "center" ? 22 : 60;
  const size = pick([9, 10, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 24, 26.4, 28, 30, 31, 33.5, 36, 40, 45, 48, 52, 60].filter((s) => s <= small));
  const x = 10 + pick([0, 0, 0.25, 0.4, 0.5, 0.7]), y = 120 * row + 8 + pick([0, 0, 0.3, 0.5, 0.75]);
  const scale = kind === "scaled" ? pick([0.5, 0.75, 0.9, 1.1, 1.25, 1.5]) : 1;
  const [mx, my] = [int(0, 1000) / 100, int(0, 800) / 100];
  // About as many letters as fit into the page.
  const fit = Math.max(3, Math.floor(400 / (size * 0.62 * scale)));
  const color = pick(["#000", "#000", "#c2104f", "rgba(0, 0, 0, 0.5)", "rgba(11, 122, 75, 0.7)"]);
  const line = `text-decoration: underline; text-decoration-color: ${color}`;
  const spacing = pick([0, 0, 0, 1, 2.5]);
  const other = weight === 400 ? 700 : 400;
  const base = (kind === "plain" ? word(HIGH, Math.min(fit, 14)) : text(20).slice(0, Math.min(fit, 24))).trim();
  const [i, j] = [Math.max(1, Math.floor(base.length / 3)), Math.max(2, Math.floor((2 * base.length) / 3))];
  const parts = [base.slice(0, i), base.slice(i, j), base.slice(j)].map(safe);
  let inner = safe(base), own = line, width = "white-space: nowrap";
  if (kind === "nested") inner = `${parts[0]}<span style="font-weight: ${other}">${parts[1]}</span>${parts[2]}`;
  if (kind === "twice") inner = `${parts[0]}<u style="text-decoration-color: ${pick(["#0000ff", "rgba(255, 0, 0, 0.5)"])}">${parts[1]}</u>${parts[2]}`;
  if (kind === "wrapped" || kind === "center") {
    width = `width: ${int(180, 380)}px${kind === "center" ? "; text-align: center" : ""}`;
    inner = safe(text(9).slice(0, 50).trim());
  }
  // A link in a text, with the colours that a page gives it.
  if (kind === "seen") {
    own = `color: ${pick(["#222222", "#0b7a4b"])}`;
    inner = `${parts[0]} <a href="#a" style="color: ${pick(["#c2104f", "#0000ee"])}">${parts[1]}</a> ${parts[2]}`;
  }
  const move = kind === "scaled" ? `; transform-origin: 0 0; transform: scale(${scale})` : kind === "moved" ? `; transform: translate(${mx}px, ${my}px)` : "";
  const style = `position: absolute; left: ${x}px; top: ${y}px; ${width}; font-family: '${family}'; font-weight: ${weight}; font-size: ${size}px; line-height: 1.4; letter-spacing: ${spacing}px; ${kind === "seen" ? "" : "color: transparent; "}${own}${move}`;
  return { kind, html: `<div style="${style}">${inner}</div>` };
};
const css = FONTS.map(([family, weight, file]) => `@font-face { font-family: '${family}'; font-weight: ${weight}; src: url(${pathToFileURL(`${process.cwd()}/fixtures/fonts/${file}.ttf`).href}) }`).join("\n");
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ["--font-render-hinting=none", "--force-color-profile=srgb", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
const rows = [];
let n = 0;
for (let i = 0; i < Number(count); i++) {
  const cells = [0, 1, 2].map((k) => cell(KINDS[n++ % KINDS.length], k));
  const html = `<div id="root" style="position: relative; width: 480px; height: 360px; background-color: #ffffff; overflow: hidden">\n${cells.map((c) => c.html).join("\n")}\n</div>`;
  writeFileSync(`${out}/${i}.html`, `<!doctype html>\n<meta charset="utf-8" />\n<style>body { margin: 0 }</style>\n<body>\n${html}\n</body>\n`);
  await page.goto(pathToFileURL(`${out}/${i}.html`).href, { waitUntil: "load" });
  await page.addStyleTag({ content: css });
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(`${out}/page${i}.png`, await page.screenshot());
  cells.forEach((c, k) => rows.push([i, c.kind, k].join("\t")));
}
writeFileSync(`${out}/cells.tsv`, `${rows.join("\n")}\n`);
console.log(browser.version(), process.arch, rows.length, "texts");
await browser.close();
