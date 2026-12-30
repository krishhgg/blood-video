// Writes ../../../src/window-names.ts, the names that Chrome has in `window`, after it has checked questions.ts there.
//   node packages/api/test/fixtures/window/record.mjs path/to/chrome [--check]
// The page has nothing in it but this script. No package is loaded, and nothing of ours is measured. --check only compares.
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import * as asked from "./questions.ts";

const { HEARD, LOADING } = asked;
const QUESTIONS = [...asked.QUESTIONS, ...asked.ABORTING, ...asked.DETACHED, ...asked.IN_BODY, ...asked.CODING];

const [chrome, check] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const target = join(import.meta.dirname, "../../../src/window-names.ts");

function inPage(questions, loading) {
  const heard = [];
  const nameOf = (target) => (target === window ? "window" : target === document ? "document" : "other");
  for (const type of loading) for (const target of [window, document]) target.addEventListener(type, (event) => heard.push(`${event.type} ${nameOf(event.target)} ${nameOf(event.currentTarget)}`));
  const documentMethods = [];
  for (let from = document; from !== Object.prototype; from = Object.getPrototypeOf(from)) {
    for (const name of Object.getOwnPropertyNames(from)) if (name !== "constructor" && typeof Object.getOwnPropertyDescriptor(from, name).value === "function") documentMethods.push(name);
  }
  // Before the questions, because they change something. Without the names that every object has.
  const kinds = { functions: [], values: [], attributes: [], readOnly: [] };
  for (let from = window; from !== Object.prototype; from = Object.getPrototypeOf(from)) {
    for (const name of Object.getOwnPropertyNames(from)) {
      const property = Object.getOwnPropertyDescriptor(from, name);
      if (name !== "constructor") kinds["value" in property ? (typeof property.value === "function" ? "functions" : "values") : property.set ? "attributes" : "readOnly"].push(name);
    }
  }
  const answers = questions.map(([code]) => (0, eval)(`"use strict"; ${code}`));
  for (const list of [...Object.values(kinds), documentMethods]) list.sort();
  const facts = { isSecure: isSecureContext, answers, documentMethods, ...kinds };
  window.addEventListener("pageshow", () => void (document.body.textContent = btoa(JSON.stringify({ ...facts, heard }).replace(/[^\0-\x7f]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`))));
}
const html = `<!doctype html><meta charset="utf-8"><style>body { margin: 0; height: 100vh; overflow: hidden }</style><body><script>"use strict";(${inPage})(${JSON.stringify(QUESTIONS)}, ${JSON.stringify(LOADING)})</script>`;
// From a server on this machine, as in a render, because a file has fewer names: https://w3c.github.io/webappsec-secure-contexts/#is-origin-trustworthy
const server = createServer((_, response) => response.setHeader("content-type", "text/html").end(html)).listen(0, "127.0.0.1");
await new Promise((resolve) => server.on("listening", resolve));
const profile = mkdtempSync(join(tmpdir(), "blood-video-window-"));
try {
  const { stdout } = await promisify(execFile)(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${profile}`, "--dump-dom", `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 1 << 26 });
  const facts = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(stdout)[1], "base64").toString());
  if (!facts.isSecure) throw new Error("The page is not a secure context");
  const wrong = QUESTIONS.flatMap(([code, expected], at) => (JSON.stringify(facts.answers[at]) === JSON.stringify(expected) ? [] : [`${code}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(facts.answers[at])}`]));
  if (JSON.stringify(facts.heard) !== JSON.stringify(HEARD)) wrong.push(`while the page loads: expected ${JSON.stringify(HEARD)}, got ${JSON.stringify(facts.heard)}`);
  console.log(`${QUESTIONS.length + 1 - wrong.length} of ${QUESTIONS.length + 1} as expected`, ...wrong.map((line) => `\n${line}`));
  const version = execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim();
  const lines = (names) => names.join(" ").replace(/(.{1,150})(?: |$)/g, "$1\n").trimEnd();
  const text = `// Written by test/fixtures/window/record.mjs, from ${version} on ${process.platform} ${process.arch}. Do not change it by hand.
// The names that a page has in \`window\`, also those of the language.

/** Functions and classes. A page may put something else in their place, and also in the place of WINDOW_VALUES. */
export const WINDOW_FUNCTIONS = \`
${lines(facts.functions)}\`;
export const WINDOW_VALUES = \`
${lines(facts.values)}\`;
/** The browser reads and writes these itself. */
export const WINDOW_ATTRIBUTES = \`
${lines(facts.attributes)}\`;
/** Writing to these is an error in strict code, and does nothing in other code. */
export const WINDOW_READ_ONLY = \`
${lines(facts.readOnly)}\`;
/** The functions of \`document\`. The renderer takes some of these names for code that makes style sheets, so they have a dot in them here. */
export const DOCUMENT_METHODS = \`
${lines(facts.documentMethods).replace(/create(?=Element)|getElements(?=ByTagName)|query(?=Selector)/g, "$&.")}\`;
`;
  if (check === "--check") {
    const names = (source) => new Set(source.replace(/^\/\/.*$|\/\*\*.*$|\./gm, "").match(/[\w$]+/g));
    const [ours, theirs] = [names(readFileSync(target, "utf8")), names(text)];
    console.log(version, process.platform, process.arch, "only in the file:", [...ours].filter((name) => !theirs.has(name)), "only here:", [...theirs].filter((name) => !ours.has(name)));
  } else writeFileSync(target, text);
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
