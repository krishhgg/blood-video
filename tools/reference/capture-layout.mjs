// Captures every page in fixtures/layout with the pinned browser.
//
//   node tools/reference/capture-layout.mjs [--out DIR] [--only NAME]
//
// Writes NAME.json (boxes, lines, glyph positions) and NAME.png for each page, plus
// environment.json and SHA256SUMS. The same machine must give the same bytes every time.
import { readdirSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { environment, launch } from "./lib/browser.mjs";
import { hashList, listFiles, REPO, save, sha256 } from "./lib/files.mjs";
import { measure } from "./lib/measure.mjs";

const { values: args } = parseArgs({ options: { out: { type: "string" }, only: { type: "string" } } });
const source = join(REPO, "fixtures/layout");
const out = resolve(args.out ?? join(REPO, "out/layout"));
const names = readdirSync(source)
  .filter((f) => f.endsWith(".html"))
  .map((f) => basename(f, ".html"))
  .filter((name) => !args.only || name === args.only)
  .sort();
if (names.length === 0) throw new Error(`No layout page named ${args.only}`);

const FAMILIES = ["Poppins", "PT Serif"];

/** Fails unless every piece of text on the page used one of our font files. */
async function checkFonts(page, name) {
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument", { depth: -1 });
  const { nodeIds } = await session.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "#root, #root *" });
  for (const nodeId of nodeIds) {
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    for (const font of fonts) {
      if (!font.isCustomFont || !FAMILIES.includes(font.familyName)) {
        throw new Error(`${name}: text was drawn with ${font.familyName}, which is not one of our font files`);
      }
    }
  }
  await session.detach();
}

const browser = await launch();
try {
  save(join(out, "environment.json"), {
    command: "node tools/reference/capture-layout.mjs",
    ...(await environment(browser)),
  });
  for (const name of names) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(join(source, `${name}.html`)).href);
    const size = await page.evaluate(async () => {
      await Promise.all([...document.fonts].map((face) => face.load()));
      const { width, height } = document.getElementById("root").getBoundingClientRect();
      return { width, height };
    });
    await page.setViewportSize(size);
    await checkFonts(page, name);

    const png = await page.screenshot({ animations: "disabled", scale: "css" });
    const elements = await page.evaluate(measure);
    const again = await page.screenshot({ animations: "disabled", scale: "css" });
    if (sha256(png) !== sha256(again)) throw new Error(`${name}: measuring changed the picture`);

    save(join(out, `${name}.png`), png);
    save(join(out, `${name}.json`), { name, ...size, elements });
    await page.close();
    console.log(name);
  }
} finally {
  await browser.close();
}
rmSync(join(out, "SHA256SUMS"), { force: true });
save(join(out, "SHA256SUMS"), hashList(out, listFiles(out)));
console.log(`${names.length} pages written to ${out}`);
