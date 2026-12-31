// What the objects of a page say about themselves, if the time follows the video. What Chrome answers is in fixtures/kinds/page-questions.mjs,
// and recorded there. Every name that Chrome has in one of them is there here too, or an error with its name, and never just undefined.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { KIND_NAMES } from "../src/kind-names.ts";
import { tagClasses } from "../src/tag-classes.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { EXCEPTIONS, NAMES_IN, NOT_THESE, OBJECTS, PROTOTYPES } from "./fixtures/kinds/page-questions.mjs";

const folder = mkdtempSync(join(tmpdir(), "blood-video-kinds-"));
const script = await (async () => {
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.jsx"), `import { createElement as h } from "react"; import { Composition, registerRoot } from "remotion";
      registerRoot(() => h(Composition, { id: "a", component: () => null, width: 6, height: 4, fps: 30, durationInFrames: 2 }));`);
    return await bundled(join(folder, "index.jsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
})();
const FOLLOWS = 'globalThis.bloodVideo = { time: "video" };\n';
const quickjs = await quickJsRealm();
await load(quickjs, FOLLOWS + script);
const bare = bareRealm();
await load(bare, FOLLOWS + script);
const realms = { quickjs, bare };
const ask = (realm: { run(code: string): string }, code: string): unknown => JSON.parse(realm.run(`JSON.stringify((0, eval)(${JSON.stringify(`"use strict"; (${code})`)}))`));
/** The answer, or the text of the error. */
const attempt = (code: string) => `(() => { try { return ${code}; } catch (error) { return "error: " + error.message; } })()`;

test("exceptions are those of Chrome", () => {
  for (const [name, realm] of Object.entries(realms)) for (const [code, answer] of EXCEPTIONS) assert.deepEqual(ask(realm, code), answer, `${name}: ${code}`);
});

test("an object is one of its classes, and of no other", () => {
  for (const [name, realm] of Object.entries(realms)) {
    for (const [code, list] of Object.values(OBJECTS)) {
      const classes = list.split(" ");
      const said = ask(realm, `((object) => [${classes.map((one) => `object instanceof ${one}`).join(", ")}, object instanceof Object, [${NOT_THESE.join(", ")}].filter((one) => object instanceof one).length])(${code})`);
      assert.deepEqual(said, [...classes.map(() => true), true, 0], `${name}: ${code}`);
    }
  }
});

test("an object says the name of its class", () => {
  const own = Object.entries(OBJECTS).filter(([id]) => !id.endsWith("Prototype")).map(([, [code, list]]) => [code, list.split(" ")[0]!] as const);
  for (const [name, realm] of Object.entries(realms)) {
    const said = own.map(([code, first]) => ask(realm, attempt(`((object) => [Object.prototype.toString.call(object), object.constructor === ${first}, object.constructor.name])(${code})`)));
    assert.deepEqual(said, own.map(([, first]) => [`[object ${first}]`, true, first]), name);
  }
});

test("an element is one of the class of its tag, of all that this comes from, and of no other", () => {
  const { html, svg } = tagClasses();
  const chainOf = (parents: ReadonlyMap<string, string>, name: string | undefined): string[] => (name === undefined ? [] : [name, ...chainOf(parents, parents.get(name))]);
  // Asked at once, because there are many.
  const all = [...new Set([...html.parents.keys(), ...svg.parents.keys(), "HTMLElement", "SVGElement"])];
  const code = `((tags, all) => tags.map(([tag, isSvg]) => {
    const element = isSvg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
    return [Object.prototype.toString.call(element), element.constructor.name, element.constructor === globalThis[element.constructor.name], all.filter((name) => element instanceof globalThis[name]).sort()];
  }))`;
  const tags = [...[...html.byTag].map(([tag, name]) => [tag, false, name] as const), ...[...svg.byTag].map(([tag, name]) => [tag, true, name] as const), ["my-box", false, "HTMLElement"] as const, ["DIV", false, "HTMLDivElement"] as const];
  const wanted = tags.map(([, isSvg, name]) => [`[object ${name}]`, name, true, chainOf((isSvg ? svg : html).parents, name).sort()]);
  for (const [realmName, realm] of Object.entries(realms)) assert.deepEqual(ask(realm, `${code}(${JSON.stringify(tags)}, ${JSON.stringify(all)})`), wanted, realmName);
});

test("a tag without a known class is reported when code asks for the class", () => {
  for (const realm of Object.values(realms)) {
    for (const code of ["Object.prototype.toString.call(e)", "e.constructor", "e instanceof HTMLDivElement"]) assert.match(String(ask(realm, attempt(`((e) => ${code})(document.createElement("nope"))`))), /^error: /, code);
    assert.equal(ask(realm, 'document.createElement("nope") instanceof HTMLElement'), true);
  }
});

test("a name is there if Chrome has it", () => {
  for (const realm of Object.values(realms)) {
    for (const [id, names] of Object.entries(NAMES_IN)) for (const [name, isThere] of Object.entries(names)) assert.equal(ask(realm, `${JSON.stringify(name)} in ${OBJECTS[id]![0]}`), isThere, `${name} in ${id}`);
  }
});

test("a prototype can be asked as in Chrome", () => {
  for (const [name, realm] of Object.entries(realms)) for (const [code, answer] of PROTOTYPES) assert.deepEqual(ask(realm, attempt(code as string)), answer, `${name}: ${code}`);
});

test("what is found in a prototype is reported when it is used", () => {
  const LINE = 'document.createElementNS("http://www.w3.org/2000/svg", "line")';
  const wanted: Record<string, string> = {
    "Element.prototype.matches.call(document.createElement('div'), 'a')": "Element.prototype.matches",
    "HTMLDivElement.prototype.closest('a')": "Element.prototype.closest",
    "SVGPathElement.prototype.getTotalLength()": "SVGGeometryElement.prototype.getTotalLength",
    "HTMLElement.prototype.inert": "HTMLElement.prototype.inert",
    "HTMLInputElement.prototype.value": "HTMLInputElement.prototype.value",
    "(HTMLElement.prototype.mine = 1)": "HTMLElement.prototype.mine =",
    "Object.keys(Element.prototype)": "Element.prototype",
    "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get.call(document.createElement('input'))": "HTMLInputElement.prototype.value",
    "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(document.createElement('input'), 'a')": "HTMLInputElement.prototype.value",
    [`Object.getOwnPropertyDescriptor(Object.getPrototypeOf(${LINE}), 'x1').get.call(${LINE})`]: "SVGLineElement.prototype.x1",
  };
  for (const realm of Object.values(realms)) for (const [code, part] of Object.entries(wanted)) assert.match(String(ask(realm, attempt(code))), new RegExp(`^error: .*${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), code);
});

/** In Chrome too: it hides that it has the first one, and the second one is empty until the signal aborts. */
const UNDEFINED: Record<string, string[]> = { document: ["all"], signal: ["reason"] };
test("no name of Chrome is just undefined", () => {
  const namesOf = (kind: string | null): string[] => (kind === null ? [] : [...KIND_NAMES[kind]![1].replaceAll(".", "").trim().split(/\s+/).map((name) => name.replace(/\(\)$|[=#]$/, "")), ...namesOf(KIND_NAMES[kind]![0])]);
  let count = 0;
  for (const realm of Object.values(realms)) {
    for (const [id, [code, list]] of Object.entries(OBJECTS)) {
      const [kind] = list.split(" ") as [string];
      if (!Object.hasOwn(KIND_NAMES, kind) || id.endsWith("Prototype")) continue;
      const names = namesOf(kind);
      count += names.length;
      const missing = ask(realm, `((object, names) => names.filter((name) => { try { return object[name] === undefined; } catch { return false; } }))(${code}, ${JSON.stringify(names)})`);
      const without = ask(realm, `((object, names) => names.filter((name) => { try { return !(name in object); } catch { return false; } }))(${code}, ${JSON.stringify(names)})`);
      assert.deepEqual([missing, without], [UNDEFINED[id] ?? [], []], id);
    }
  }
  assert.ok(count > 2000, String(count));
});

test("what is not known is an error with its name", () => {
  const wanted: Record<string, string> = {
    "'x' in getComputedStyle(document.body)": '"x" in',
    "matchMedia('(min-width: 6px)').media": "matchMedia",
    "document.childNodes[0]": "document.childNodes.0",
    "document.fonts.onloading": "document.fonts.onloading",
    "new FontFace('A', 'url(/a.woff2)').ascentOverride": "FontFace.ascentOverride",
    "new AbortController().signal.when": "AbortSignal.when",
    "new MessageChannel().port1.when": "MessagePort.when",
    "new VTTCue(0, 1, '').when": "VTTCue.when",
    "OffscreenCanvas.prototype.convertToBlob": "OffscreenCanvas.prototype.convertToBlob",
    "document.createElement('div').style.epubTextTransform": "style.epubTextTransform",
    "performance.memory": "performance.memory",
    "performance.getEntries()": "performance.getEntries()",
    "performance.mark('a').startTime": "PerformanceMark",
    "performance.measure('a', 'nope')": "performance.measure()",
    "performance.mark('a') instanceof PerformanceEntry": "instanceof PerformanceEntry",
    "new DOMException('', 'QuotaExceededError').code": "QuotaExceededError",
  };
  for (const realm of Object.values(realms)) for (const [code, part] of Object.entries(wanted)) assert.match(String(ask(realm, attempt(code))), new RegExp(`^error: .*${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), code);
});

test("a package may mark a point in time", () => {
  for (const realm of Object.values(realms)) {
    assert.deepEqual(ask(realm, "[typeof performance.mark('b'), typeof performance.measure('c', 'b'), performance.clearMarks() ?? 0, performance.clearMeasures() ?? 0, typeof performance.now(), typeof performance.getEntries]"), ["object", "object", 0, 0, "number", "function"]);
    assert.equal(ask(realm, "((face) => { face.display = 'swap'; return face.display; })(new FontFace('A', 'url(/a.woff2)'))"), "swap");
    assert.equal(ask(realm, "((face) => face.family + face.weight)(new FontFace('A', 'url(/a.woff2)', { weight: '700' }))"), "A700");
  }
});

test("without the time of the video, `in` knows only our own parts, as before", async () => {
  const realm = bareRealm();
  await load(realm, script);
  assert.deepEqual(ask(realm, "['fonts' in document, 'startViewTransition' in document, 'animate' in document.documentElement]"), [true, false, false]);
});
test.after(() => quickjs.dispose());
