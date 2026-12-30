// Asks Chrome what the searches of questions.ts find, and writes the answers of the random ones into searches.json.
//   node packages/api/test/fixtures/search/record.mjs path/to/chrome
// The page has only this script and the elements. No package is loaded, and nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomSearches, SEARCHES, TREE } from "./questions.ts";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
function inPage(tree, searches) {
  const build = ([tag, attributes, ...inside], isSvg) => {
    const own = isSvg || tag === "svg";
    const element = document.createElementNS(own ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    element.append(...inside.map((one) => (typeof one === "string" ? one : build(one, own))));
    return element;
  };
  const around = document.createElement("div");
  around.append(build(tree, false));
  document.body.append(around);
  const found = searches.map((search) => {
    const [, from, text] = /^(?:\*(\d+) )?(.*)$/s.exec(search);
    const all = [...(from === undefined ? document : document.querySelector(`[n="${from}"]`)).querySelectorAll(text)];
    return all.map((one) => Number(one.getAttribute("n")));
  });
  document.body.textContent = btoa(JSON.stringify(found));
}
const random = randomSearches(1500);
const folder = mkdtempSync(join(tmpdir(), "blood-video-search-"));
try {
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inPage})(${JSON.stringify(TREE)}, ${JSON.stringify([...SEARCHES.map(([search]) => search), ...random]).replaceAll("<", "\\u003c")})</script>`);
  const stdout = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const found = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(stdout)[1], "base64").toString());
  const wrong = SEARCHES.flatMap(([search, expected], at) => (JSON.stringify(found[at]) === JSON.stringify(expected) ? [] : [`${search}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(found[at])}`]));
  console.log(`${SEARCHES.length - wrong.length} of ${SEARCHES.length} as expected`, ...wrong.map((line) => `\n${line}`));
  const version = execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim();
  const own = found.slice(SEARCHES.length);
  console.log(`${own.filter((one) => one.length > 0).length} of ${own.length} random ones find something`);
  writeFileSync(join(import.meta.dirname, "searches.json"), `{\n"browser": ${JSON.stringify(`${version} on ${process.platform} ${process.arch}`)},\n"found": [\n${own.map((one) => JSON.stringify(one)).join(",\n")}\n]\n}\n`);
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
