// Captures every page in fixtures/layout with the pinned browser.
//
//   node tools/reference/capture-layout.mjs [--out DIR] [--only NAME]
//
// --out must be new or empty. Without it, the script takes a new folder in out/. Writes NAME.json (boxes, lines, glyph positions) and NAME.png for each page, plus
// environment.json and SHA256SUMS. The same machine must give the same bytes every time.
import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { environment, launch } from "./lib/browser.mjs";
import { checkFonts } from "./lib/fonts.mjs";
import { finishFolder, hashList, listFiles, outputFolder, REPO, save, sha256 } from "./lib/files.mjs";
import { measure } from "./lib/measure.mjs";
import { hideUntilSettled, settle } from "./lib/settle.mjs";

const { values: args } = parseArgs({ options: { out: { type: "string" }, only: { type: "string" } } });
const source = join(REPO, "fixtures/layout");
const names = readdirSync(source)
  .filter((f) => f.endsWith(".html"))
  .map((f) => basename(f, ".html"))
  .filter((name) => !args.only || name === args.only)
  .sort();
if (names.length === 0) throw new Error(`No layout page named ${args.only}`);
const out = outputFolder(args.out, join(REPO, "out/layout"));

const browser = await launch();
try {
  save(join(out, "environment.json"), {
    command: "node tools/reference/capture-layout.mjs",
    ...(await environment(browser)),
  });
  for (const name of names) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await hideUntilSettled(page);
    await page.goto(pathToFileURL(join(source, `${name}.html`)).href);
    const size = await settle(page);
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
finishFolder(out);
save(join(out, "SHA256SUMS"), hashList(out, listFiles(out)));
console.log(`${names.length} pages written to ${out}`);
