// What React 19 took away without an error. fixtures/react-19 has one composition for each case.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, shuffled } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/react-19/src/index.jsx"));
async function viewer(realm = bareRealm()) {
  const host = await load(realm, script);
  const replayer = new Replayer();
  return async (composition: string, frame = 0) => {
    const { diagnostics, ...result } = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const text = result.status === "frame" ? (replayer.apply(result.bytes).tree()[0]?.children?.[0]?.text ?? null) : null;
    return { text, said: diagnostics.map(({ severity, code, feature }) => `${severity} ${code} ${feature}`), found: diagnostics };
  };
}
/** What the renderer takes for code that makes style sheets while the video runs: MAKERS and others in pkg/scene/src/sheet.blood. */
const MAKES_SHEETS = [
  /styleSheets|StyleSheets|insertRule|addRule|appendRule|deleteRule|replaceSync|cssRules|selectorText|outerHTML|insertAdjacentHTML|createContextualFragment|parseFromString/,
  /parseHTMLUnsafe|setHTML|insertHTML|document\.write|transformToFragment|<style\b|<link\b|getElementsByTagName|querySelector|\.sheet\b|\[["'`]sheet\b/i,
  // In a text with other words around it, it means nothing.
  /(?<! )\binnerHTML\b|\binnerHTML\b(?! [a-z])/,
  // Of createElement, only a call of React's own is known, and giving it another value.
  /(?<!\bimport_react\d*(?:\.default)?\.|\bexports\.)createElement/,
];
test("our own code has nothing that the renderer takes for making style sheets, or every project would get the warning", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "index.jsx"), `import { Composition, registerRoot } from "remotion"; registerRoot(() => <Composition id="A" component={() => <p />} width={6} height={4} fps={30} durationInFrames={9} />);`);
  const empty = await bundled(join(folder, "index.jsx"));
  assert.ok(empty.includes("import_react.default.createElement = "));
  assert.deepEqual(empty.split("\n").filter((line) => MAKES_SHEETS.some((word) => word.test(line))), []);
});

async function inBoth(run: (show: Awaited<ReturnType<typeof viewer>>) => Promise<void>): Promise<void> {
  await run(await viewer());
  const quickjs = await quickJsRealm();
  try {
    await run(await viewer(quickjs));
  } finally {
    quickjs.dispose();
  }
}
const lost = (name: string) => `warning BV3019 <${name}> defaultProps`;
const CASES: Record<string, [text: string | null, ...said: string[]]> = {
  Missing: ["given undefined", lost("Plain")],
  Created: ["given 5"],
  Given: ["given 1"],
  Null: ["null 1"],
  Cloned: ["given 9"],
  CreatedMemo: ["undefined undefined", lost("Plain")],
  Named: ["undefined", lost("Named")],
  Remembered: ["undefined undefined", lost("Plain")],
  Outside: ["undefined", lost("Simple")],
  Compared: ["undefined", lost("Simple")],
  Children: ["many undefined", lost("Plain")],
  Breaks: [null, "error BV3001 component"],
  Late: ["late undefined", lost("Plain")],
  Whole: ["default"],
  Once: ["once undefined", lost("Plain")],
  Package: ["undefined", lost("Badge")],
  Context: [null, "warning BV3019 <Reads> contextTypes"],
  FunctionContext: ["undefined", "warning BV3019 <ReadsAsFunction> contextTypes"],
  MemoContext: ["undefined", "warning BV3019 <ReadsAsFunction> contextTypes"],
  Circle: ["undefined", lost("Circle")],
  OtherThrows: [null, "error BV3001 component"],
  SameThrows: [null, "error BV3001 component"],
  BadgeThrows: [null, "error BV3001 component"],
  SharedName: [null, "error BV3001 component"],
  SharedMemo: [null, "error BV3001 component"],
  SharedRef: [null, "error BV3001 component"],
  SharedLazy: [null, "error BV3001 component"],
  NoContext: ["undefined"],
  Caught: ["caught"],
  Crashes: [null, "error BV3001 component"],
};

test("a function component that needed its defaultProps gets a warning, and one that got every value does not", () =>
  inBoth(async (show) => {
    for (const [scene, [text, ...said]] of Object.entries(CASES)) for (const at of [0, 3]) assert.deepEqual(await show(scene, at).then(({ text, said }) => [text, ...said]), [text, ...said], `${scene} in frame ${at}`);
  }));

test("the first frame of a runtime says the same", async () => {
  for (const [scene, [text, ...said]] of Object.entries(CASES)) assert.deepEqual(await (await viewer())(scene, 2).then(({ text, said }) => [text, ...said]), [text, ...said], scene);
});

test("the list of compositions says it too", async () => {
  const list = async (code: string) => (await ask(await load(bareRealm(), code), { kind: "list" })).diagnostics.map(({ feature }) => feature);
  assert.deepEqual([await list(`globalThis.oldRoot = true; ${script}`), await list(script)], [["<Rows> defaultProps"], []]);
});

test("20,000 elements that lack the same give one warning", async () => {
  const { text, said } = await (await viewer())("Many");
  assert.deepEqual([text, said], ["many", [lost("Plain")]]);
});

test("a component that names itself as its inner one does not stop the search", () => {
  assert.doesNotThrow(() => bareRealm().run(`globalThis.oddMemo = true; ${script}`));
});

test("an error says the name of its component and blames nothing, whatever other frames had", async () => {
  // Two components are called Badge, and only one of them has defaults.
  const text = async (show: Awaited<ReturnType<typeof viewer>>, scene: string, frame = 0) => {
    const { found, said } = await show(scene, frame);
    return [said, found[0]!.message, found[0]!.fix, found[0]!.source];
  };
  const expected = (message: string, name: string) => [["error BV3001 component"], `it threw an error: ${message}`, `It happened in a component named ${name}.`, null];
  const another = expected("Error: another one", "Badge");
  const quickjs = await quickJsRealm();
  for (const realm of [bareRealm(), quickjs]) {
    const show = await viewer(realm);
    for (const scene of ["SharedName", "SharedMemo", "SharedRef", "SharedLazy"]) assert.deepEqual(await text(show, scene), another, scene);
  }
  quickjs.dispose();
  const show = await viewer();
  // The middle frame has the other one too.
  for (const scene of ["BadgeThrows", "SharedName", "BadgeThrows"]) assert.deepEqual((await text(show, scene))[0], ["error BV3001 component"], scene);
  assert.deepEqual(await text(show, "BadgeThrows"), await text(await viewer(), "BadgeThrows"));
  assert.deepEqual(await text(show, "SameThrows"), expected("Error: no such colour undefined", "Tag"));
});

test("the report says which values are missing, what to write, and where", async () => {
  const show = await viewer();
  const [found] = (await show("Remembered")).found;
  assert.equal(found!.message, "React 19 ignores defaultProps of a function component, so it got no text, size");
  assert.match(found!.fix, /default values in the parameters, such as \(\{ size = 10 \}\)/);
  assert.match(found!.source!.file, /src\/index\.jsx$/);
  assert.match((await show("Context")).found[0]!.message, /so it got no color$/);
});

test("1, 4 and 8 workers say the same in any order", async () => {
  const scenes = Object.entries(CASES);
  const jobs = Array.from({ length: 60 }, (_, index) => index);
  for (const [count, order] of [[1, jobs], [1, shuffled(jobs)], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    for (const [index, job] of order.entries()) {
      const [scene, [text, ...said]] = scenes[job % scenes.length]!;
      assert.deepEqual(await workers[index % count]!(scene, job % 9).then(({ text, said }) => [text, ...said]), [text, ...said], `${scene}, ${count} workers`);
    }
  }
});
