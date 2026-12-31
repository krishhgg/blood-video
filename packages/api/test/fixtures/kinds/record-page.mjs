// Asks Chrome what is in page-questions.mjs, says what is not as expected, and writes ../../../src/kind-names.ts: which names the objects of the
// page have.
//   node packages/api/test/fixtures/kinds/record-page.mjs path/to/chrome [--check]
// The page has nothing in it but this script. No package is loaded, and nothing of ours is measured. --check only compares.
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { tagClasses } from "../../../src/tag-classes.ts";
import { EXCEPTIONS, NAMES_IN, NOT_THESE, OBJECTS, PROTOTYPES } from "./page-questions.mjs";

const [chrome, check] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const target = join(import.meta.dirname, "../../../src/kind-names.ts");

const { html: ofHtml, svg: ofSvg } = tagClasses();
const TAGS = [...[...ofHtml.byTag.keys()].map((tag) => [tag, false]), ...[...ofSvg.byTag.keys()].map((tag) => [tag, true])];
const CODES = [...EXCEPTIONS, ...PROTOTYPES];

function inPage(codes, objects, notThese, namesIn, tags) {
  const run = (code) => (0, eval)(`"use strict"; (${code})`);
  const answers = codes.map(([code]) => run(code));
  const kinds = {};
  /** Behind a method there is `()`, behind what can be written `=`, and behind a constant `#`. */
  const marked = (from, name) => {
    const { value, set, writable } = Object.getOwnPropertyDescriptor(from, name) ?? {};
    return name + (typeof value === "function" ? "()" : set || writable ? "=" : writable === false ? "#" : "");
  };
  const namesOf = (from) => Object.getOwnPropertyNames(from).filter((name) => name !== "constructor" && !/^\d+$/.test(name)).map((name) => marked(from, name));
  /** The names of an object go to its class, and those of each prototype to the class of that. */
  const collect = (object, first) => {
    let to = first;
    for (let from = object; from !== null && from !== Object.prototype; from = Object.getPrototypeOf(from)) {
      const tag = from === object ? first : from.constructor.name;
      kinds[tag] ??= { after: null, names: [] };
      if (tag !== to) kinds[to].after = tag;
      to = tag;
      for (const name of namesOf(from)) if (!kinds[tag].names.includes(name)) kinds[tag].names.push(name);
    }
  };
  const found = {};
  for (const [id, [code, list]] of Object.entries(objects)) {
    const object = run(code);
    const classes = list.split(" ");
    found[id] = {
      is: classes.map((name) => object instanceof window[name]),
      isNot: notThese.filter((name) => object instanceof window[name]),
      isObject: object instanceof Object,
      // Of a prototype, these two are about its own class.
      ...(id.endsWith("Prototype") ? {} : { tag: Object.prototype.toString.call(object), made: object.constructor.name }),
      names: Object.entries(namesIn[id] ?? {}).map(([name]) => name in object),
    };
    if (id.endsWith("Prototype")) continue;
    collect(object, classes[0]);
  }
  for (const [tag, isSvg] of tags) {
    const element = document.createElementNS(isSvg ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", tag);
    collect(element, element.constructor.name);
  }
  kinds.Intl = { after: null, names: namesOf(Intl) };
  // Other files know the names of these two.
  delete kinds.CSSStyleDeclaration;
  delete kinds.Navigator;
  document.body.textContent = btoa(JSON.stringify({ isSecure: isSecureContext, answers, kinds, found }));
}
const html = `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inPage})(${[CODES, OBJECTS, NOT_THESE, NAMES_IN, TAGS].map((one) => JSON.stringify(one)).join(", ")})</script>`;
// From a server on this machine, as in a render, because a file has fewer names: https://w3c.github.io/webappsec-secure-contexts/#is-origin-trustworthy
const server = createServer((_, response) => response.setHeader("content-type", "text/html").end(html)).listen(0, "127.0.0.1");
await new Promise((resolve) => server.on("listening", resolve));
const profile = mkdtempSync(join(tmpdir(), "blood-video-kinds-"));
try {
  const { stdout } = await promisify(execFile)(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${profile}`, "--dump-dom", `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 1 << 26 });
  const { isSecure, answers, kinds, found } = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(stdout)[1], "base64").toString());
  if (!isSecure) throw new Error("The page is not a secure context");
  const wanted = [
    ...CODES.map(([code, answer], at) => [code, answer, answers[at]]),
    ...Object.entries(OBJECTS).map(([id, [code, list]]) => [code, { is: list.split(" ").map(() => true), isNot: [], isObject: true, ...(id.endsWith("Prototype") ? {} : { tag: `[object ${list.split(" ")[0]}]`, made: list.split(" ")[0] }), names: Object.values(NAMES_IN[id] ?? {}) }, found[id]]),
  ];
  const wrong = wanted.filter(([, expected, answer]) => JSON.stringify(expected) !== JSON.stringify(answer));
  const version = execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim();
  console.log(`${version} on ${process.platform} ${process.arch}: ${wanted.length - wrong.length} of ${wanted.length} as expected`);
  for (const [code, expected, answer] of wrong) console.log(`${code}\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(answer)}`);
  /** Without the names that the renderer takes for code that makes style sheets. */
  const dotted = (names) => names.map((name) => name.replace(/create(?=Element)|getElements(?=ByTagName)|query(?=Selector)|[sS]tyle(?=Sheets)|(?:parse|inner)(?=HTML)|insert(?=Rule)/g, "$&."));
  const lines = (names) => names.join(" ").replace(/(.{1,150})(?: |$)/g, "$1\n").trimEnd();
  const text = `// Written by test/fixtures/kinds/record-page.mjs, from ${version} on ${process.platform} ${process.arch}. Do not change it by hand.
// Every name that the objects of a page have, by class, without \`constructor\`. A class also has the names of the one that it comes from. Behind
// a method there is \`()\`, behind what can be written \`=\`, and behind a constant \`#\`. The
// renderer takes some names here for code that makes style sheets, so they have a dot in them.
export const KIND_NAMES: Readonly<Record<string, readonly [from: string | null, names: string]>> = {
${Object.keys(kinds).sort().map((name) => `  ${name}: [${JSON.stringify(kinds[name].after)}, \`\n${lines(dotted(kinds[name].names.sort()))}\`],`).join("\n")}
};
`;
  if (check === "--check") console.log("kind-names.ts:", readFileSync(target, "utf8").replace(/^.*\n/, "") === text.replace(/^.*\n/, "") ? "the same" : "not the same");
  else writeFileSync(target, text);
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
