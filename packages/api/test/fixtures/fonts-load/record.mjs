// Asks Chrome what document.fonts.load() gives for cases.mjs, and writes ../../observed-fonts-load.json: the places of the faces for each ask, and
// whether all of them were loaded.
//   node packages/api/test/fixtures/fonts-load/record.mjs path/to/chrome path/to/font.ttf
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CASES } from "./cases.mjs";

const [chrome, font] = process.argv.slice(2);
if (font === undefined) throw new Error("Give the paths of Chrome and of a font");
const inPage = async (cases, url) => {
  const answers = [];
  for (const { faces, asks } of cases) {
    const found = [];
    for (const [text, given] of asks) {
      const sample = given ?? undefined; // JSON made it null.
      // New ones for each ask, so that none is loaded before.
      const made = faces.map(([family, weight, style, unicodeRange]) => new FontFace(family, `url(${url})`, { weight, style, ...(unicodeRange && { unicodeRange }) }));
      for (const face of made) document.fonts.add(face);
      const got = await (sample === undefined ? document.fonts.load(text) : document.fonts.load(text, sample)).then((list) => list, (error) => error.name);
      found.push(typeof got === "string" ? got : { places: got.map((face) => made.indexOf(face)), isLoaded: got.every((face) => face.status === "loaded") });
      for (const face of made) document.fonts.delete(face);
    }
    answers.push(found);
  }
  document.body.textContent = btoa(JSON.stringify(answers));
};
const folder = mkdtempSync(join(tmpdir(), "blood-video-fonts-"));
try {
  const url = `data:font/ttf;base64,${readFileSync(font).toString("base64")}`;
  writeFileSync(join(folder, "page.html"), `<!doctype html><meta charset="utf-8"><body><script>(${inPage})(${JSON.stringify(CASES)}, ${JSON.stringify(url)})</script>`);
  const html = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", "--virtual-time-budget=20000", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${folder}/page.html`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 });
  const answers = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(html)[1], "base64").toString());
  const browser = `${execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim()} on ${process.platform} ${process.arch}`;
  writeFileSync(join(import.meta.dirname, "../../observed-fonts-load.json"), `${JSON.stringify({ browser, answers }, null, 1)}\n`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
