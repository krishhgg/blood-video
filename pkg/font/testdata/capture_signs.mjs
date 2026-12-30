// Records which font sets ✔ ❤ ☀ alone, with U+FE0F and with U+FE0E. Usage: node capture_signs.mjs FONTS OUT NAME
//
// Fonts of our own (pictures_font.py): "signs" has the three as colour pictures, "plain" as boxes. Poppins has none of them.
//
// Expected, written before the recording:
// 1. Alone, and with U+FE0F: "signs" sets it wherever it stands in the list, if "plain" is not in the list. With U+FE0F it does
//    so too if "plain" stands before it (CSS Fonts 4, "Font matching for emoji": an emoji presentation asks for a colour font).
// 2. Alone, "plain" sets it if it stands before "signs", and "signs" if that one stands before "plain": the order of the list.
// 3. With U+FE0E, "plain" sets it wherever it stands. Unsure: without "plain" a browser may take "signs" or a font of the computer.
// 4. A selector has no width of its own.
// 5. If no named font has it, the answer depends on the fonts of the computer: with U+FE0F the colour font if there is one. Alone:
//    unsure. Whatever comes out is no rule for a font without a selector if it changes with the fonts of the computer.
//
// For a font of the computer only yes or no and the width are written, and no picture.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { environment, launch } from "../../../tools/reference/lib/browser.mjs";

const [fonts, out, name] = process.argv.slice(2);
const poppins = new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url);
const face = (family, file) => `@font-face{font-family:${family};src:url(data:font/ttf;base64,${readFileSync(file).toString("base64")})}`;
const lists = ["signs, Poppins", "Poppins, signs", "Poppins, signs, plain", "Poppins, plain, signs", "Poppins, plain", "Poppins"];
const texts = [0x2714, 0x2764, 0x2600].flatMap((c) => [[c], [c, 0xfe0f], [c, 0xfe0e]]);
const cases = lists.flatMap((family) => (family === "Poppins" ? [...texts, [0x1f600], [0x1f44b]] : texts).map((codes) => ({ family, codes })));
mkdirSync(out, { recursive: true });
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 100, height: 100 }, deviceScaleFactor: 1 });
const rows = [];
for (const [n, c] of cases.entries()) {
  await page.setContent(`<!doctype html><html lang="en"><style>${face("signs", `${fonts}/signs.ttf`)}${face("plain", `${fonts}/plain.ttf`)}${face("Poppins", poppins)}body{margin:0;background:white}span{font:40px/80px ${c.family}}</style><span>${String.fromCodePoint(...c.codes)}</span>`);
  const width = await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((f) => f.load()));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return document.querySelector("span").getBoundingClientRect().width;
  });
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: "span" });
  const used = (await session.send("CSS.getPlatformFontsForNode", { nodeId })).fonts;
  await session.detach();
  const isOwn = used.length > 0 && used.every((f) => f.isCustomFont);
  rows.push({ ...c, width, own: used.filter((f) => f.isCustomFont).map((f) => f.familyName), fromComputer: used.some((f) => !f.isCustomFont), colourOfComputer: used.some((f) => !f.isCustomFont && /color emoji/i.test(f.familyName)) });
  if (isOwn && name === "all") await page.screenshot({ path: `${out}/${name}-${n}.png` });
}
writeFileSync(`${out}/${name}.json`, `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
writeFileSync(`${out}/${name}-environment.json`, JSON.stringify(await environment(browser)));
await browser.close();
