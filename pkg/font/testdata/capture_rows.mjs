// Records rows of colour pictures. Usage: node capture_rows.mjs FONTS OUT
// FONTS has the files of pictures_font.py. OUT gets one PNG for each case of rows_cases.json, and rows.json with the widths.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { environment, launch } from "../../../tools/reference/lib/browser.mjs";

const [fonts, out] = process.argv.slice(2);
const cases = JSON.parse(readFileSync(new URL("rows_cases.json", import.meta.url), "utf8"));
const poppins = new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url);
const face = (name, file) => `@font-face{font-family:${name};src:url(data:font/ttf;base64,${readFileSync(file).toString("base64")})}`;
mkdirSync(out, { recursive: true });
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 640 }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><html lang="en"><style>${face("one", `${fonts}/mixed.ttf`)}${face("Poppins", poppins)}body{margin:0;background:white}</style><div id="a"></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const widths = [];
for (const [n, c] of cases.entries()) {
  widths.push(await page.evaluate(async (c) => {
    const a = document.getElementById("a");
    a.textContent = c.text;
    a.style.cssText = `position:absolute;left:${c.x}px;top:${c.y}px;white-space:nowrap;font-family:one,Poppins;font-size:${c.size}px;line-height:${c.line}px;transform-origin:0 0;`;
    a.style.cssText += c.css.startsWith("transform") ? "" : c.css;
    const width = a.getBoundingClientRect().width;
    a.style.cssText += c.css;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return width;
  }, c));
  await page.screenshot({ path: `${out}/${n}.png` });
}
writeFileSync(`${out}/rows.json`, JSON.stringify({ environment: await environment(browser), widths }));
await browser.close();
