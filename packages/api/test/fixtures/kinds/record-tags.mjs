// Compares src/tag-classes.ts, which was written from the standards, with the classes that Chrome has.
//   node packages/api/test/fixtures/kinds/record-tags.mjs path/to/chrome
// The page has nothing in it but this script. No package is loaded, and nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classOfTag, tagClasses } from "../../../src/tag-classes.ts";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const { html, svg } = tagClasses();
const tags = [...[...html.byTag.keys(), "my-box", "a-b-c", "DIV"].map((tag) => [tag, false]), ...[...svg.byTag.keys()].map((tag) => [tag, true])];
/** From the class of the tag up to the one that all elements of its kind have. */
function wanted([tag, isSvg]) {
  const chain = [];
  for (let one = classOfTag(tag, isSvg); one !== undefined; one = (isSvg ? svg : html).parents.get(one)) chain.push(one);
  return [`[object ${chain[0]}]`, ...chain];
}
function inPage(tags) {
  const answers = tags.map(([tag, isSvg]) => {
    const element = document.createElementNS(isSvg ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", isSvg ? tag : tag.toLowerCase());
    const answer = [Object.prototype.toString.call(element)];
    for (let one = Object.getPrototypeOf(element); one !== Element.prototype; one = Object.getPrototypeOf(one)) answer.push(one.constructor.name);
    return answer;
  });
  document.body.textContent = btoa(JSON.stringify(answers));
}
const folder = mkdtempSync(join(tmpdir(), "blood-video-tags-"));
try {
  writeFileSync(join(folder, "page.html"), `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inPage})(${JSON.stringify(tags)})</script>`);
  const run = (...options) => execFileSync(chrome, options, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const shown = run("--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${join(folder, "page.html")}`);
  const answers = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(shown)[1], "base64").toString());
  const wrong = tags.flatMap((tag, at) => (answers[at].join() === wanted(tag).join() ? [] : [`${tag[1] ? "svg " : ""}${tag[0]}: expected ${wanted(tag).join(" ")}, got ${answers[at].join(" ")}`]));
  console.log(`${run("--version").trim()} on ${process.platform} ${process.arch}: ${tags.length - wrong.length} of ${tags.length} as expected`, ...wrong.map((line) => `\n${line}`));
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
