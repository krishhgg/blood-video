// Records text of a font with colour pictures. Usage: node capture_pictures.mjs FONTS OUT
// FONTS has the files of pictures_font.py. OUT gets one PNG for each case of pictures_cases.json, and rows.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { environment, launch } from "../../../tools/reference/lib/browser.mjs";

const [fonts, out] = process.argv.slice(2);
const cases = JSON.parse(readFileSync(new URL("pictures_cases.json", import.meta.url), "utf8"));
mkdirSync(out, { recursive: true });
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 640 }, deviceScaleFactor: 1 });
const faces = ["one", "off", "two"].map((n) => `@font-face{font-family:${n};src:url(data:font/ttf;base64,${readFileSync(`${fonts}/${n}.ttf`).toString("base64")})}`);
await page.setContent(`<!doctype html><style>${faces.join("")}body{margin:0;background:white}#a{position:absolute;white-space:nowrap}#i{display:inline-block;width:0;height:0}</style><div id="a"><i id="i"></i><span id="s"></span></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const rows = [];
for (const [n, c] of cases.entries()) {
  const row = await page.evaluate(async (c) => {
    const [a, s, i] = ["a", "s", "i"].map((id) => document.getElementById(id));
    const at = `left:${c.x}px;top:${c.y - c.ascent}px;font:${c.size}px/${c.line}px ${c.font};transform-origin:0 ${c.ascent}px;`;
    s.textContent = c.text;
    a.style.cssText = at;
    // Without the transform: where the text begins, its baseline and its width.
    const place = [s.getBoundingClientRect().left, i.getBoundingClientRect().bottom, s.getBoundingClientRect().width];
    a.style.cssText = at + c.css;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return place;
  }, c);
  await page.screenshot({ path: `${out}/${n}.png` });
  rows.push(row);
}
writeFileSync(`${out}/rows.json`, JSON.stringify({ environment: await environment(browser), rows }));
await browser.close();
