// Writes ../../../src/window-names.ts, the names that Chrome has in `window`, and ../../../src/navigator-parts.ts, after it has checked questions.ts there.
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
const QUESTIONS = [...asked.QUESTIONS, ...asked.ABORTING, ...asked.DETACHED, ...asked.IN_BODY, ...asked.CODING, ...asked.LISTS, ...asked.CUES, ...asked.NAMES, ...asked.NOT_THERE, ...asked.CLONES];

const [chrome, check] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const target = join(import.meta.dirname, "../../../src/window-names.ts");
const navigatorTarget = join(import.meta.dirname, "../../../src/navigator-parts.ts");

function inPage(questions, loading) {
  /** https://webidl.spec.whatwg.org/#js-iterator: the classes that go through their numbers like an array. */
  const kindsOfLists = () => Object.getOwnPropertyNames(window).filter((name) => /^[A-Z]/.test(name) && !(name in Object.prototype) && typeof window[name] === "function" && !["Array"].includes(name) && window[name].prototype?.[Symbol.iterator] === Array.prototype.values).sort();
  const heard = [];
  const nameOf = (target) => (target === window ? "window" : target === document ? "document" : "other");
  for (const type of loading) for (const target of [window, document]) target.addEventListener(type, (event) => heard.push(`${event.type} ${nameOf(event.target)} ${nameOf(event.currentTarget)}`));
  const documentMethods = [];
  const documentValues = [];
  for (let from = document; from !== Object.prototype; from = Object.getPrototypeOf(from)) {
    for (const name of Object.getOwnPropertyNames(from)) if (name !== "constructor") (typeof Object.getOwnPropertyDescriptor(from, name).value === "function" ? documentMethods : documentValues).push(name);
  }
  // What each object of `navigator` has itself, and null for a function.
  const inNavigator = {};
  for (const name of Object.getOwnPropertyNames(Object.getPrototypeOf(navigator))) {
    const value = navigator[name];
    inNavigator[name] = typeof value === "object" && value !== null ? Object.getOwnPropertyNames(Object.getPrototypeOf(value)).filter((part) => part !== "constructor").sort() : null;
  }
  const lists = kindsOfLists();
  const iterable = lists.filter((name) => window[name].prototype.values === Array.prototype.values);
  const statics = new Set();
  for (const name of Object.getOwnPropertyNames(window)) if (typeof window[name] === "function") for (const part of Object.getOwnPropertyNames(window[name])) statics.add(part);
  // Before the questions, because they change something. Without the names that every object has.
  const kinds = { functions: [], values: [], attributes: [], readOnly: [] };
  for (let from = window; from !== Object.prototype; from = Object.getPrototypeOf(from)) {
    for (const name of Object.getOwnPropertyNames(from)) {
      const property = Object.getOwnPropertyDescriptor(from, name);
      if (name !== "constructor") kinds["value" in property ? (typeof property.value === "function" ? "functions" : "values") : property.set ? "attributes" : "readOnly"].push(name);
    }
  }
  const inherited = [...new Set([...kinds.functions, ...kinds.values, ...kinds.attributes, ...kinds.readOnly])].filter((name) => !Object.hasOwn(window, name)).sort();
  const answers = questions.map(([code]) => (0, eval)(`"use strict"; ${code}`));
  for (const list of [...Object.values(kinds), documentMethods, documentValues]) list.sort();
  const facts = { isSecure: isSecureContext, answers, documentMethods, documentValues, inNavigator, lists, iterable, statics: [...statics].filter((part) => /^[a-z]\w*$/.test(part) && !(part in Function.prototype)).sort(), inherited, ...kinds };
  window.addEventListener("pageshow", () => void (document.body.textContent = btoa(JSON.stringify({ ...facts, heard }).replace(/[^\0-\x7f]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`))));
}
/** In a second page, which is no secure context. */
function inOpenPage(questions) {
  const parts = {};
  for (let from = navigator; from !== Object.prototype; from = Object.getPrototypeOf(from)) {
    for (const name of Object.getOwnPropertyNames(from)) {
      const value = navigator[name];
      if (name !== "constructor") parts[name] = typeof value === "function" ? { is: "function" } : typeof value === "object" && value !== null && !Array.isArray(value) ? { is: "object" } : { value };
    }
  }
  const answers = questions.map(([code]) => (0, eval)(`"use strict"; ${code}`));
  document.body.textContent = btoa(JSON.stringify({ isSecure: isSecureContext, parts, answers }));
}
/** In a third page. Each question has 60 ms, one after the other, ten times. */
async function inMessagePage(questions) {
  const ask = (code) =>
    new Promise((answer) => {
      const logged = [];
      const channel = new MessageChannel();
      const run = (0, eval)(`"use strict"; (a, b, channel, log) => { ${code} }`);
      requestAnimationFrame(() => {
        run(channel.port1, channel.port2, channel, (...values) => void logged.push(...values));
        setTimeout(() => answer(logged), 60);
      });
    });
  const all = [];
  for (const [code] of questions) all.push([]);
  for (let round = 0; round < 10; round++) for (const [at, [code]] of questions.entries()) all[at].push(await ask(code));
  await fetch("/answer", { method: "POST", body: JSON.stringify(all) });
}
const messageHtml = `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inMessagePage})(${JSON.stringify(asked.MESSAGES)})</script>`;
const html = `<!doctype html><meta charset="utf-8"><style>body { margin: 0; height: 100vh; overflow: hidden }</style><body><script>"use strict";(${inPage})(${JSON.stringify(QUESTIONS)}, ${JSON.stringify(LOADING)})</script>`;
// From a server on this machine, as in a render, because a file has fewer names: https://w3c.github.io/webappsec-secure-contexts/#is-origin-trustworthy
const openHtml = `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inOpenPage})(${JSON.stringify(asked.NAVIGATOR)})</script>`;
let told;
const server = createServer((request, response) => {
  const { url } = request;
  if (url === "/answer") return void request.setEncoding("utf8").toArray().then((parts) => told(parts.join("")));
  response.setHeader("content-type", "text/html").end(url === "/open" ? openHtml : url === "/messages" ? messageHtml : html);
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.on("listening", resolve));
const profile = mkdtempSync(join(tmpdir(), "blood-video-window-"));
/** `more` are flags of the browser. */
async function look(address, ...more) {
  const { stdout } = await promisify(execFile)(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${profile}`, ...more, "--dump-dom", address], { maxBuffer: 1 << 26 });
  return JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(stdout)[1], "base64").toString());
}
/** For a page that needs animation frames, and sends its answers when it is done. */
async function watch(address) {
  const answer = new Promise((resolve) => (told = resolve));
  const running = execFile(chrome, ["--headless", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${profile}`, address]);
  const ended = new Promise((resolve) => running.on("exit", resolve));
  try {
    return JSON.parse(await Promise.race([answer, ended.then(() => "null")]));
  } finally {
    running.kill();
    await ended;
  }
}
try {
  const { port } = server.address();
  const facts = await look(`http://127.0.0.1:${port}/`);
  const open = await look(`http://page.test:${port}/open`, "--host-resolver-rules=MAP page.test 127.0.0.1");
  const messages = await watch(`http://127.0.0.1:${port}/messages`);
  if (!facts.isSecure || open.isSecure) throw new Error("The first page is not a secure context, or the second one is");
  const wrong = QUESTIONS.flatMap(([code, expected], at) => (JSON.stringify(facts.answers[at]) === JSON.stringify(expected) ? [] : [`${code}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(facts.answers[at])}`]));
  asked.NAVIGATOR.forEach(([code, expected], at) => {
    if (JSON.stringify(open.answers[at]) !== JSON.stringify(expected)) wrong.push(`${code}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(open.answers[at])}`);
  });
  asked.MESSAGES.forEach(([code, expected], at) => {
    const others = messages[at].map((answer) => JSON.stringify(answer)).filter((answer) => answer !== JSON.stringify(expected));
    if (others.length > 0) wrong.push(`${code}: expected ${JSON.stringify(expected)}, got ${others.length} of 10 times something else: ${[...new Set(others)].join(" or ")}`);
  });
  if (JSON.stringify(facts.heard) !== JSON.stringify(HEARD)) wrong.push(`while the page loads: expected ${JSON.stringify(HEARD)}, got ${JSON.stringify(facts.heard)}`);
  console.log(`${asked.MESSAGES.length + QUESTIONS.length + asked.NAVIGATOR.length + 1 - wrong.length} of ${asked.MESSAGES.length + QUESTIONS.length + asked.NAVIGATOR.length + 1} as expected`, ...wrong.map((line) => `\n${line}`));
  const version = execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim();
  const lines = (names) => names.join(" ").replace(/(.{1,150})(?: |$)/g, "$1\n").trimEnd();
  /** Without the names that the renderer takes for code that makes style sheets. */
  const dotted = (names) => lines(names).replace(/create(?=Element)|getElements(?=ByTagName)|query(?=Selector)|[sS]tyle(?=Sheets)|parse(?=HTML)/g, "$&.");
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
/** These are not in the window itself, but in what it inherits from. */
export const WINDOW_INHERITED = \`
${lines(facts.inherited)}\`;
/** Classes whose prototype has the iterator of an array. */
export const WINDOW_LISTS = \`
${lines(facts.lists)}\`;
/** Those of them that also have \`keys\`, \`values\`, \`entries\` and \`forEach\`. The others have none of the four. */
export const WINDOW_ITERABLE = \`
${lines(facts.iterable)}\`;
/** What the functions and classes have themselves, all together: only names that begin with a small letter, and without what every function has. */
export const WINDOW_STATICS = \`
${dotted(facts.statics)}\`;
/** The functions of \`document\`. The renderer takes some names here for code that makes style sheets, so they have a dot in them, also in the other lists. */
export const DOCUMENT_METHODS = \`
${dotted(facts.documentMethods)}\`;
/** What else \`document\` has. */
export const DOCUMENT_VALUES = \`
${dotted([...new Set(facts.documentValues)])}\`;
`;
  const of = (is) => Object.keys(open.parts).filter((name) => open.parts[name].is === is).sort();
  // Not the number of cores, because navigator.ts has one of our own.
  const valued = Object.keys(open.parts).filter((name) => "value" in open.parts[name] && name !== "hardwareConcurrency").sort();
  const parts = `// Written by test/fixtures/window/record.mjs, from ${version} on ${process.platform} ${process.arch}. Do not change it by hand.
// What \`navigator\` has in a page that is no secure context. navigator.ts has the values that come from the computer.
export const NAVIGATOR_VALUES: Readonly<Record<string, unknown>> = {
${valued.map((name) => `  ${name}: ${open.parts[name].value === undefined ? "undefined" : JSON.stringify(open.parts[name].value)},`).join("\n")}
};
export const NAVIGATOR_OBJECTS = \`
${lines(of("object"))}\`;
export const NAVIGATOR_FUNCTIONS = \`
${lines(of("function"))}\`;
/** What is there only in a secure context, with the parts of each object. A function has none. */
export const NAVIGATOR_SECURE: Readonly<Record<string, string>> = {
${Object.keys(facts.inNavigator).filter((name) => !(name in open.parts)).sort().map((name) => `  ${name}: ${JSON.stringify((facts.inNavigator[name] ?? []).join(" "))},`).join("\n")}
};
`;
  if (check === "--check") {
    const names = (source) => new Set(source.replace(/^\/\/.*$|\/\*\*.*$|\./gm, "").match(/[\w$]+/g));
    const [ours, theirs] = [names(readFileSync(target, "utf8")), names(text)];
    console.log(version, process.platform, process.arch, "only in the file:", [...ours].filter((name) => !theirs.has(name)), "only here:", [...theirs].filter((name) => !ours.has(name)));
    // The numbers that come from the computer differ between two of them.
    const own = /^ {2}(deviceMemory|cpuPerformance): .*$|^\/\/ Written.*$/gm;
    console.log("navigator:", readFileSync(navigatorTarget, "utf8").replace(own, "") === parts.replace(own, "") ? "the same" : "not the same");
  } else {
    writeFileSync(target, text);
    writeFileSync(navigatorTarget, parts);
  }
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
