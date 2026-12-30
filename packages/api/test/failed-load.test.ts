// A project that throws while its bundle loads. The host here is a stand-in written from "After an error" in pkg/js/README.md.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Diagnostic } from "../src/problem.ts";
import { bareRealm, bundled, quickJsRealm } from "./bundle-host.ts";

const HOST = "globalThis.setTimeout = () => {}; globalThis.bloodVideo = { connect() {}, onFailedLoad: (explain) => void (globalThis.__explain = explain) };";
// What the project may have changed must not reach the answer, so the test takes what it needs before.
const ASK = `{
  const { stringify } = JSON;
  globalThis.__ask = (code) => {
    try { (0, eval)(code); return "loaded" } catch (error) {
      const { diagnostics, explained } = __explain(error);
      const { ran } = globalThis;
      let all = "";
      const last = diagnostics.length === 0 ? undefined : diagnostics[diagnostics.length - 1].message;
      for (let i = 0; i < diagnostics.length; i++) { const { code, severity, feature } = diagnostics[i]; all += stringify({ __proto__: null, code, severity, feature }) + "\\n"; }
      return stringify({ __proto__: null, all, explained, ran, last, error: String(error) });
    }
  };
}`;

interface Said {
  explained: boolean;
  error: string;
  /** How often functions of the project ran, if it counts them, until the answer was there. */
  ran: number | undefined;
  /** The message of the last diagnostic. */
  last: string | undefined;
  found: Pick<Diagnostic, "code" | "severity" | "feature">[];
}

/** `early` is a module that the project imports before "remotion". `installed` is the code of the npm package "kit". */
async function failing(early: string, installed = ""): Promise<Said[]> {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  const quickjs = await quickJsRealm();
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    mkdirSync(join(folder, "node_modules/kit"), { recursive: true });
    writeFileSync(join(folder, "node_modules/kit/package.json"), '{ "name": "kit", "version": "1.0.0" }');
    writeFileSync(join(folder, "node_modules/kit/index.js"), installed);
    writeFileSync(join(folder, "early.ts"), `// @ts-nocheck\nexport {};\n${early}`);
    writeFileSync(join(folder, "index.ts"), `import "./early";\nimport { registerRoot } from "remotion";\nregisterRoot(() => null);`);
    const script = await bundled(join(folder, "index.ts"));
    return [bareRealm(), quickjs].map((realm) => {
      realm.run(`${HOST}${ASK}""`);
      const { all, explained, error, ran, last } = JSON.parse(realm.run(`__ask(${JSON.stringify(script)})`)) as { all: string; explained: boolean; error: string; ran?: number; last?: string };
      return { explained, error, ran, last, found: all.split("\n").filter(Boolean).map((line) => JSON.parse(line) as Diagnostic) };
    });
  } finally {
    quickjs.dispose();
    rmSync(folder, { recursive: true, force: true });
  }
}
const features = ({ found }: Said) => found.map(({ feature }) => feature);
const PLURALS = "new Intl.PluralRules();";
const UPPER = '"a".toLocaleUpperCase();';

test("a refusal at the top of a module comes with its own code, also before remotion is imported", async () => {
  for (const said of await failing(PLURALS)) {
    assert.equal(said.explained, true);
    assert.deepEqual(said.found, [{ code: "BV3007", severity: "error", feature: "Intl.PluralRules" }]);
  }
});

test("a caught refusal stays in the list, and another error is not explained by it", async () => {
  for (const said of await failing(`try { ${PLURALS} } catch {} throw new Error("other");`)) {
    assert.equal(said.explained, false);
    assert.deepEqual(features(said), ["Intl.PluralRules"]);
    assert.equal(said.error, "Error: other");
  }
});

test("a refusal that is caught and thrown again later is explained, and it is the last", async () => {
  for (const said of await failing(`let kept; try { ${PLURALS} } catch (e) { kept = e } try { ${UPPER} } catch {} try { ${PLURALS} } catch {} throw kept;`)) {
    assert.equal(said.explained, true);
    assert.equal(features(said).length, 2, "each once");
    assert.equal(features(said).at(-1), "Intl.PluralRules");
  }
});

test("changed built-in objects and an imitated refusal do not change the answer", async () => {
  const changes = `Object.defineProperty(Array.prototype, "0", { set() {}, configurable: true }); Array.prototype.toJSON = () => []; JSON.stringify = () => ""; Array.prototype[Symbol.iterator] = function* () {};`;
  for (const said of await failing(`${changes} let kept; try { ${PLURALS} } catch (e) { kept = e } throw kept;`)) {
    assert.equal(said.explained, true);
    assert.deepEqual(features(said), ["Intl.PluralRules"]);
  }
  for (const said of await failing(`let kept; try { ${PLURALS} } catch (e) { kept = e } throw Object.create(kept);`)) assert.equal(said.explained, false);
});

test("an error that the project makes with the class of a refusal is its own", async () => {
  const made = `{ code: "X", severity: "error", feature: "other", message: "m", fix: "", source: null }`;
  for (const said of await failing(`try { ${PLURALS} } catch (e) { throw new e.constructor(${made}); }`)) {
    assert.equal(said.explained, false);
    assert.deepEqual(said.found, [{ code: "BV3007", severity: "error", feature: "Intl.PluralRules" }]);
  }
});

test("nothing that can be reached from a refusal decides the answer", async () => {
  // Every function on the way up from the error, and the class, get a replacement that would find nothing.
  const replace = `globalThis.ran = 0;
    const instead = () => { ran++; return null };
    let kept; try { ${PLURALS} } catch (e) { kept = e }
    kept.constructor.found = instead;
    Object.defineProperty(kept.constructor, Symbol.hasInstance, { value: instead });
    for (const name of ["get", "set", "has"]) WeakMap.prototype[name] = instead;
    Function.prototype.call = Function.prototype.apply = Reflect.apply = instead;`;
  for (const said of await failing(`${replace} throw kept;`)) {
    assert.equal(said.explained, true);
    assert.deepEqual(features(said), ["Intl.PluralRules"]);
    assert.equal(said.ran, 0);
  }
});

test("functions of arrays, objects and strings that the project has replaced are not used for the answer", async () => {
  const replace = `globalThis.ran = 0;
    const instead = function () { ran++; return [{ code: "X", severity: "error", feature: "other", message: "m", fix: "", source: null }] };
    for (const name of ["push", "concat", "map", "filter", "find", "some", "every", "slice", "includes", "indexOf", "forEach", "values"]) Array.prototype[name] = instead;
    for (const name of ["replace", "toWellFormed"]) String.prototype[name] = instead;
    Object.defineProperty = Object.assign = instead;
    Array.prototype.toJSON = Object.prototype.toJSON = String.prototype.toJSON = instead;
    Array.prototype[Symbol.iterator] = function* () { ran++; yield* { [Symbol.iterator]: () => ({ next: () => ({ done: true }) }) } };
    WeakMap.prototype.set = WeakMap.prototype.get = instead;`;
  // Before the warning and the refusal are made, so that making and keeping them is covered too.
  for (const said of await failing(`${replace} Date.now(); Math.random(); ${PLURALS}`)) {
    assert.equal(said.explained, true);
    assert.deepEqual(features(said), ["Date.now()", "Math.random()", "Intl.PluralRules"]);
    assert.equal(said.ran, 0);
  }
});

test("a loadFont() that is refused at the top of a module is explained too", async () => {
  for (const said of await failing(`import { loadFont } from "@remotion/google-fonts/TitanOne"; loadFont();`)) {
    assert.equal(said.explained, true);
    assert.equal(features(said).at(-1), "loadFont() of @remotion/google-fonts/TitanOne");
    assert.match(said.error, /^Refusal: loadFont\(\)/);
  }
});

const HERE = "this part of the browser does not exist here";
test("a missing part of the browser at the top of a module is explained, with who uses it, and the error keeps its text", async () => {
  for (const [early, installed, who] of [["navigator.userAgent;", "", "the project's own code"], ['import "kit";', "navigator.userAgent;", 'the npm package "kit"']] as const) {
    for (const said of await failing(early, installed)) {
      assert.equal(said.explained, true);
      assert.deepEqual(said.found, [{ code: "BV3007", severity: "error", feature: "navigator" }]);
      assert.equal(said.last, `${HERE}, and ${who} uses it`);
      assert.match(said.error, /^ReferenceError: '?navigator'? is not defined$/);
    }
  }
  for (const said of await failing("navigatr.userAgent;")) assert.deepEqual([said.explained, said.found], [false, []]);
});

test("a refusal names the package that caused it, once", async () => {
  for (const said of await failing('import "kit";', `try { ${UPPER} } catch {} ${PLURALS}`)) {
    assert.equal(said.explained, true);
    assert.deepEqual(features(said), ["String.toLocaleUpperCase()", "Intl.PluralRules"]);
    assert.match(said.last!, /, and the npm package "kit" uses it$/);
  }
});

test("functions that the project has replaced are not used to find a missing part and its package", async () => {
  const replace = `globalThis.ran = 0;
    const instead = () => { ran++; return null };
    for (const kind of [Array, String, RegExp, Map]) for (const name of Object.getOwnPropertyNames(kind.prototype)) if (name !== "constructor" && typeof Object.getOwnPropertyDescriptor(kind.prototype, name).value === "function") kind.prototype[name] = instead;
    Array.prototype[Symbol.iterator] = instead;
    globalThis.String = globalThis.Number = Object.hasOwn = Object.defineProperty = Reflect.apply = Reflect.set = instead;`;
  for (const said of await failing('import "kit";', `${replace}\nnavigator.userAgent;`)) {
    assert.deepEqual([said.explained, features(said), said.last, said.ran], [true, ["navigator"], `${HERE}, and the npm package "kit" uses it`, 0]);
  }
});
