// Asks Chrome what it makes of the texts in fonts.mjs, and writes ../../observed-canvas-fonts.json: what `font` gives after each was written, or
// null if it was left out.
//   node packages/api/test/fixtures/canvas/record-fonts.mjs path/to/chrome
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REFUSED, TAKEN } from "./fonts.mjs";

const chrome = process.argv[2];
if (chrome === undefined) throw new Error("Give the path of Chrome");
const inPage = (texts) => {
  const context = document.createElement("canvas").getContext("2d");
  const answers = texts.map((text) => ["11px first", "13px other"].map((before) => ((context.font = before), (context.font = text), context.font === before ? null : context.font))).map(([a, b]) => a ?? b);
  document.body.textContent = btoa(JSON.stringify(answers).replace(/[^\0-\x7f]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`));
};
const folder = mkdtempSync(join(tmpdir(), "blood-video-fonts-"));
try {
  writeFileSync(join(folder, "page.html"), `<!doctype html><meta charset="utf-8"><body><script>(${inPage})(${JSON.stringify([...TAKEN, ...REFUSED])})</script>`);
  const html = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${folder}/page.html`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const answers = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(html)[1], "base64").toString());
  const pairs = (texts, from) => Object.fromEntries(texts.map((text, at) => [text, answers[from + at]]));
  const browser = `${execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim()} on ${process.platform} ${process.arch}`;
  writeFileSync(join(import.meta.dirname, "../../observed-canvas-fonts.json"), `${JSON.stringify({ browser, taken: pairs(TAKEN, 0), refused: pairs(REFUSED, TAKEN.length) }, null, 1)}\n`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
