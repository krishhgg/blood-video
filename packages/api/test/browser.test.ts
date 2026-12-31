// Code that needs a browser. fixtures/browser has one composition for each case, and modules that stop while they load.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer } from "./engine-host.ts";
import { BROWSER_NAMES, MISSING_NAMES } from "../src/browser-names.ts";

const entry = (name: string) => bundled(join(import.meta.dirname, "fixtures/browser/src", name));
const script = await entry("index.jsx");

type Realm = ReturnType<typeof bareRealm>;
async function inBoth(run: (realm: Realm, engine: "V8" | "QuickJS") => Promise<void> | void): Promise<void> {
  await run(bareRealm(), "V8");
  const quickjs = await quickJsRealm();
  try {
    await run(quickjs, "QuickJS");
  } finally {
    quickjs.dispose();
  }
}
/** The text of the only element, or null if there is no picture, and what is reported. */
async function viewer(realm: Realm, code = script) {
  const host = await load(realm, code);
  const replayer = new Replayer();
  return async (composition: string) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame: 0 });
    const text = result.status === "frame" ? (replayer.apply(result.bytes).tree()[0]?.children?.[0]?.text ?? null) : null;
    return { text, said: result.diagnostics.map(({ severity, code, feature, message, fix }) => ({ code: `${severity} ${code} ${feature}`, message, fix })), stack: result.status === "failed" ? result.stack : null };
  };
}
const HERE = "this part of the browser does not exist here";
const OF_PROJECT = `${HERE}, and the project's own code uses it`;
const OF_PACKAGE = `${HERE}, and the npm package "test-page" uses it`;

test("a missing part of the browser is named, with who uses it", () =>
  inBoth(async (realm) => {
    const show = await viewer(realm);
    const cases = { Agent: ["navigator", OF_PACKAGE], Own: ["window", OF_PROJECT], OwnClass: ["HTMLElement", OF_PROJECT], OwnWrites: ["localStorage", OF_PROJECT], OwnEffect: ["fetch", OF_PROJECT], OwnEval: ["navigator", HERE], OwnReference: ["navigator", OF_PROJECT] } as const;
    for (const [scene, [name, message]] of Object.entries(cases)) {
      const { text, said, stack } = await show(scene);
      assert.deepEqual([text, said.map(({ code, message }) => [code, message])], [null, [[`error BV3007 ${name}`, message]]], scene);
      assert.match(said[0]!.fix, message === OF_PACKAGE ? /version of the package/ : new RegExp(`^Remove the code that needs it, or pass the value in as a prop\\. A check such as typeof ${name} only hides this`));
      assert.match(stack!, /:\d+:\d+/);
    }
  }));

test("an error whose stack cannot be read keeps its own text", async () => {
  await inBoth((realm) => assert.throws(() => realm.run(`globalThis.stopsLoading = true; ${script}`), (error: Error) => error.message.startsWith(`BV3007: window: ${HERE}. `)));
  await inBoth(async (realm) => {
    const { text, said, stack } = await (await viewer(realm))("OwnStack");
    assert.deepEqual([text, said.map(({ code, message }) => [code, message]), stack], [null, [["error BV3007 window", HERE]], null]);
  });
});

test("for code that moves by real time, the report shows how to calculate with the frame", () =>
  inBoth(async (realm) => {
    const { said } = await (await viewer(realm))("OwnMoves");
    assert.deepEqual(said.map(({ code }) => code), ["error BV3007 requestAnimationFrame"]);
    assert.match(said[0]!.fix, /interpolate\(frame, \[0, 30\], \[0, 1\]\), and frame from useCurrentFrame\(\)/);
  }));

test("for code that follows scrolling, the report says that a video does not scroll", () =>
  inBoth(async (realm) => {
    const show = await viewer(realm);
    const { said } = await show("OwnScrolls");
    assert.deepEqual(said.map(({ code, message }) => [code, message]), [["error BV3007 ViewTimeline", "it follows the scrolling of a page, and a video does not scroll, and the project's own code uses it"]]);
    assert.match(said[0]!.fix, /^Calculate the progress from the frame, .* from useCurrentFrame\(\)\.$/);
    assert.deepEqual(await show("LooksForTimelines"), { text: "undefined,undefined,false", said: [], stack: null });
  }));

test("any other error stays as it was, such as that of a misspelled variable", () =>
  inBoth(async (realm) => {
    const show = await viewer(realm);
    const cases = { WrongName: "navigatr", OwnMisspelled: "widnow", OwnForgotten: "status", OwnComponent: "Text", OwnLate: "", OwnThrows: "navigator is not defined", OwnSays: "document is not defined" };
    for (const [scene, name] of Object.entries(cases)) {
      const { said } = await show(scene);
      assert.deepEqual(said.map(({ code }) => code), ["error BV3001 component"], scene);
      assert.ok(said[0]!.message.startsWith(`it threw an error: ${scene === "OwnThrows" ? "TypeError" : "ReferenceError"}: `) && said[0]!.message.includes(name), said[0]!.message);
    }
  }));

test("code that looks for a browser, or that catches the error, works and is not reported", () =>
  inBoth(async (realm) => {
    const show = await viewer(realm);
    for (const [scene, text] of [["Looks", "undefined,undefined,undefined,undefined"], ["Catches", "no storage"], ["Caught", "caught"]] as const) assert.deepEqual(await show(scene), { text, said: [], stack: null }, scene);
  }));

test("a part that the engine has is not missing", () =>
  inBoth(async (realm, engine) => {
    const { text, said } = await (await viewer(realm))("Assembly");
    if (engine === "V8") assert.match(text!, /native code/);
    else assert.deepEqual(said.map(({ code }) => code), ["error BV3007 WebAssembly"]);
  }));

test("a timer that needs the browser while the project loads is reported with every frame", () =>
  inBoth(async (realm) => {
    const show = await viewer(realm, `globalThis.timerAsks = true; ${script}`);
    for (let count = 0; count < 2; count++) assert.deepEqual((await show("Looks")).said.map(({ code, message }) => [code, message]), [["error BV3007 navigator", OF_PROJECT]]);
  }));

const loadCases = { package: ["HTMLElement", OF_PACKAGE], loose: ["navigator", OF_PACKAGE], own: ["window", OF_PROJECT] } as const;
for (const [name, [part, message]] of Object.entries(loadCases)) {
  test(`a module that stops the bundle while it loads names what is missing: ${name}`, async () => {
    const stopped = await entry(`load-${name}.js`);
    await inBoth((realm) => assert.throws(() => realm.run(stopped), (error: Error) => error.name === "ReferenceError" && error.message.startsWith(`BV3007: ${part}: ${message}. `)));
  });
}
test("a part that we refuse is named in the same form, with the package", async () => {
  const stopped = await entry("load-refused.js");
  await inBoth((realm) => assert.throws(() => realm.run(stopped), (error: Error) => /^BV3007: Intl\.Segmenter: .*, and the npm package "test-page" uses it\. /.test(error.message)));
});
test("a misspelled variable stops the bundle with the error of the engine", async () => {
  const stopped = await entry("load-misspelled.js");
  await inBoth((realm) => assert.throws(() => realm.run(stopped), /ReferenceError: '?windw'? is not defined/));
});

test("what the bundle calls after an error is gone before the project's first job", () =>
  inBoth(async (realm) => {
    await load(realm, `${script}\nvar seen; Promise.resolve().then(() => { seen = "__bloodVideoLoadFailed" in globalThis; });`);
    assert.equal(realm.run("String(seen)"), "false");
  }));

test("we put none of the names there that the bundler warns about", async () => {
  const quickjs = await quickJsRealm();
  await load(quickjs, script);
  const there = JSON.parse(quickjs.run(`JSON.stringify(${JSON.stringify(BROWSER_NAMES)}.filter((name) => name in globalThis))`)) as string[];
  quickjs.dispose();
  assert.ok(there.includes("document"));
  assert.deepEqual(there.filter((name) => MISSING_NAMES.includes(name)), []);
});
