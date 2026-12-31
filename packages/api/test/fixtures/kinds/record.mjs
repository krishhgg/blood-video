// Asks Chrome what is in questions.mjs, and says what is not as expected.
//   node packages/api/test/fixtures/kinds/record.mjs path/to/chrome
// The page has nothing in it but this script. No package is loaded, and nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_MORE_NAMES, OWNERS, QUESTIONS, TREE } from "./questions.mjs";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");

function inPage(codes, tree) {
  const answers = codes.map((code) => (0, eval)(`"use strict"; ${code}`));
  const owners = [];
  const all = [];
  const make = (parent, [tag, id, children = []]) => {
    const element = parent.appendChild(document.createElementNS(tag === "div" ? "http://www.w3.org/1999/xhtml" : "http://www.w3.org/2000/svg", tag));
    element.id = id;
    all.push(element);
    for (const child of children) make(element, child);
  };
  make(document.body, tree);
  for (const one of all) owners.push([one.id, "ownerSVGElement" in one ? (one.ownerSVGElement?.id ?? null) : "undefined"]);
  document.body.textContent = btoa(JSON.stringify({ answers, owners }));
}
const folder = mkdtempSync(join(tmpdir(), "blood-video-kinds-"));
try {
  const codes = [...QUESTIONS.map(([code]) => code), NO_MORE_NAMES];
  writeFileSync(join(folder, "page.html"), `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inPage})(${JSON.stringify(codes)}, ${JSON.stringify(TREE)})</script>`);
  const run = (...options) => execFileSync(chrome, options, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const shown = run("--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${join(folder, "page.html")}`);
  const { answers, owners } = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(shown)[1], "base64").toString());
  const wanted = [
    ...QUESTIONS.map(([code, answer], at) => [code, answer, answers[at]]),
    [NO_MORE_NAMES, [[], [], [], []], answers.at(-1)],
    ...owners.map(([id, owner]) => [`the owner of ${id}`, OWNERS[id] === undefined ? "undefined" : OWNERS[id], owner]),
  ];
  const wrong = wanted.filter(([, expected, answer]) => JSON.stringify(expected) !== JSON.stringify(answer));
  console.log(`${run("--version").trim()} on ${process.platform} ${process.arch}: ${wanted.length - wrong.length} of ${wanted.length} as expected`);
  for (const [code, expected, answer] of wrong) console.log(`${code}\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(answer)}`);
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
