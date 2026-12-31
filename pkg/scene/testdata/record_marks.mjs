// Records which letters Chromium makes from a letter and a mark, for text_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_marks.mjs > pkg/scene/testdata/marks.txt
//
// Each line is about one letter in the family "Marks", after an "n". The "n" comes from marks_cut.ttf, which
// has five marks, too. A letter with one glyph is "whole", with more it is "made", and one that another font
// sets is "missing".
//
// U+1EFA to U+1EFF are left out. If no font of the computer has such a letter, Chromium draws the
// empty box of Bebas Neue, which looks like a whole letter here.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const letters = [];
for (const [from, to] of [[0xc0, 0x24f], [0x1e00, 0x1ef9]]) for (let c = from; c <= to; c++) letters.push(c);

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/pkg/scene/testdata/ranges/fonts.html`).href);
await page.evaluate(async (letters) => {
  await Promise.all([...document.fonts].map((f) => f.load()));
  document.body.innerHTML = letters.map((c) => `<p style="font-family: 'Marks'">n${String.fromCodePoint(c)}</p>`).join("");
  // The browser knows the glyphs only after it has drawn the page.
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
}, letters);
const session = await page.context().newCDPSession(page);
await session.send("DOM.enable");
await session.send("CSS.enable");
const { root } = await session.send("DOM.getDocument");
const { nodeIds } = await session.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "p" });
for (const [i, nodeId] of nodeIds.entries()) {
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  if (fonts.length === 0) throw new Error("Chromium has not drawn the text yet");
  const count = fonts.reduce((sum, f) => sum + f.glyphCount, 0);
  const kind = fonts.some((f) => !["Bebas Neue", "Marks Cut"].includes(f.familyName)) ? "missing" : count > 2 ? "made" : "whole";
  console.log(`${String.fromCodePoint(letters[i])} ${kind}`);
}
await browser.close();
