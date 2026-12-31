// What `window`, `document` and media queries answer, and listeners for `resize`. fixtures/page has one composition for each case.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, shuffled } from "./engine-host.ts";
import { countsByItself } from "../src/tree.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/page/src/index.jsx"));
async function viewer(realm = bareRealm(), code = script) {
  const host = await load(realm, code);
  const replayer = new Replayer();
  return async (composition: string, frame = 0) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const text = result.status === "frame" ? (replayer.apply(result.bytes).tree()[0]?.children?.[0]?.text ?? null) : null;
    // The package motion asks for the time while it loads.
    const found = result.diagnostics.filter(({ severity }) => severity === "error");
    return { text, said: found.map(({ code, feature }) => `${code} ${feature}`), messages: found.map(({ message, fix }) => `${message}. ${fix}`) };
  };
}
async function inBoth(run: (show: Awaited<ReturnType<typeof viewer>>) => Promise<void>): Promise<void> {
  await run(await viewer());
  const quickjs = await quickJsRealm();
  try {
    await run(await viewer(quickjs));
  } finally {
    quickjs.dispose();
  }
}
const right = (text: string) => ({ text, said: [], messages: [] });

test("the page is as large as the composition, visible, and has a bare <html>", () =>
  inBoth(async (show) => {
    assert.deepEqual(await show("Values", 3), right('[3,640,360,1,"undefined","function",false,"visible"]'));
    assert.deepEqual(await show("Html"), right('["",false,"en"]'));
    // Another composition of another size, and back.
    assert.deepEqual(await show("Values", 4), right('[4,640,360,1,"undefined","function",false,"visible"]'));
  }));

test("media queries answer by the size of the composition and as recorded", () =>
  inBoth(async (show) => {
    const bySize = [true, true, false, false, false, false, true, true];
    assert.deepEqual(await show("Queries"), right(JSON.stringify([...bySize, false, false, false, true, false, false, false])));
    assert.deepEqual(await show("Square"), right("true"));
    for (let index = 0; index < 10; index++) {
      const { text, said } = await show(`Bad${index}`);
      assert.equal(text, null);
      assert.match(said.join(), /^BV3007 window\.matchMedia\("[^"]*"\)$/, `Bad${index}`);
    }
  }));

const SAME = {
  Sets: (at: number) => `1280 in frame ${at}`,
  SetsAll: () => "1280",
  Once: () => "1",
  Twice: () => '[[true,"resize",1280]]',
  FromTop: () => "1280",
  FirstHeard: (at: number) => `${at}`,
  Later: () => "later",
  Mobile: () => "true",
  QuietQuery: () => "quiet",
  Previous: () => "nothing",
  WaitsForData: () => "data",
  Ids: () => "_bv-0_,_bv-1_",
};
test("a listener for resize is called, and calling it again with the same values changes nothing", () =>
  inBoth(async (show) => {
    for (const [scene, text] of Object.entries(SAME)) for (const at of [2, 0, 0]) assert.deepEqual(await show(scene, at), right(text(at)), scene);
  }));

test("a listener that does something else each time is an error in every frame", () =>
  inBoth(async (show) => {
    for (const scene of ["CountsState", "CountsRef", "CountsInRef", "CountsMemo", "CountsClass", "CountsInstance", "CountsShown", "CountsText"]) {
      for (const at of [1, 2]) {
        const { said, messages } = await show(scene, at);
        assert.deepEqual(said, ['BV3008 a listener for "resize"'], scene);
        assert.match(messages[0]!, /it changed something when it was called again.*useVideoConfig\(\)/);
      }
    }
    // The listener at the top of the module is there too.
    assert.deepEqual((await show("QueryHeard")).said, ['BV3008 a listener for "resize" or "change"']);
    assert.match((await show("Large")).messages.join(), /remember too much/);
    assert.deepEqual((await show("Sets")).said, [], "the next frame is not touched by it");
  }));

test("a listener that writes to a module is an error, in every order of the frames", async () => {
  const name = ['BV3008 a listener for "resize"'];
  for (const scene of ["CountsModule", "KeepsModule", "FailsLater"]) {
    for (const order of [[0, 1, 0], [5, 0], [1, 5, 0]]) {
      const show = await viewer();
      for (const at of order) assert.deepEqual((await show(scene, at)).said.slice(0, 1), name, `${scene} ${order.join()}`);
      // What it did stays, so every later frame says it too.
      assert.deepEqual((await show("Values")).said, name);
    }
  }
  const quickjs = await quickJsRealm();
  const { text, messages } = await (await viewer(quickjs))("CountsModule");
  quickjs.dispose();
  assert.equal(text, "0");
  assert.match(messages[0]!, /the same frame gave another picture.*top of a module.*useVideoConfig\(\)/);
});

test("a listener that is gone after its first call is checked too", async () => {
  for (const scene of ["CountsOnce", "CountsAndLeaves"]) {
    for (const order of [[0, 1, 0], [5, 0]]) {
      const show = await viewer(bareRealm(), `globalThis.withoutTop = true; ${script}`);
      for (const at of order) assert.deepEqual((await show(scene, at)).said, ['BV3008 a listener for "resize"'], `${scene} ${order.join()}`);
    }
  }
  assert.deepEqual(await (await viewer(bareRealm(), `globalThis.withoutTop = true; ${script}`))("Once", 3), right("1"));
});

test("a listener that turns a variable of a module on and off gives the same frames in every order, and is not found", async () => {
  for (const order of [[0, 1, 0], [5, 0], [1, 1, 1]]) {
    const show = await viewer();
    for (const at of order) assert.deepEqual(await show("Toggles", at), right("closed"), order.join());
  }
});

test("every build calls the listeners in the same order, and builds without a listener come last", async () => {
  // B is a build, R a call for `resize`, and M one for `change` of a media query, which only the second round has.
  for (const [scene, calls] of [["CallsSame", "BRRMBRRM"], ["CallsCounted", "BRRMBRRMBB"], ["CallsOnce", "BRMBRMBB"], ["CallsAndLeaves", "BRMBRMBB"]] as const) {
    const realm = bareRealm();
    const show = await viewer(realm, `globalThis.withoutTop = true; globalThis.calls = []; ${script}`);
    for (const at of [0, 5, 0]) {
      await show(scene, at);
      assert.equal(realm.run('calls.splice(0).join("")'), calls, `${scene} ${at}`);
    }
  }
});

test("a picture that changes by itself is not blamed on the listener", async () => {
  const host = await load(bareRealm(), script);
  for (const frame of [0, 1, 0]) {
    const result = await ask(host, { kind: "frame", composition: "CountsIds", props: "{}", frame });
    const found = result.diagnostics.filter(({ code }) => code === "BV3008").map(({ severity, feature, message }) => [severity, feature, /also without the listener/.test(message)]);
    assert.deepEqual(found.filter(([, feature]) => String(feature).startsWith("a listener")), [["warning", 'a listener for "resize"', true]], `frame ${frame}`);
  }
  assert.deepEqual((await (await viewer())("CountsIds")).said, []);
});

test("only numbers in ids that rise by the same step each time count by themselves", () => {
  const same = (texts: readonly unknown[]) => countsByItself(["p", texts[0]], ["p", texts[1]], ["p", texts[2]], ["p", texts[3]]);
  const rising = (text: string, from = 7) => [0, 1, 2, 3].map((step) => text.replace("N", String(from + step)));
  const ids = ["clipN", "clip-N", "maskN-2", "mask_12_N", "_N", ":rN:", "a1-N", "a1_N", "a1:N", "a-1-N", "_1-N", "url(#a_N)", "url(#abN)", 'url("#cN")', "#clip-N", "react-select-N-input", "translate(1px) url(#aN)", "it is aN."];
  for (const text of ids) assert.equal(same(rising(text)), true, text);
  for (const texts of [["a1 b10", "a2 b20", "a3 b30", "a4 b40"], ["a01", "a02", "a03", "a04"], ["a08 7", "a09 7", "a10 7", "a11 7"], ["a0", "a1", "a2", "a3"], ["a007", "a008", "a009", "a010"]]) assert.equal(same(texts), true, texts.join());

  // Anything that can be a value, although the digits rise evenly.
  const values = ["N", "0.N", "a0.N", "aN.5", "-N", "a -N", "(-N", "translate(Npx)", "1eN", "1e-N", "1E-N", "it is N", "a/N", "a,N", "a#N", "a--N", "#abN", "#aaaaaN", "#aNbbbb", "3:N", "0:0N", "16:N", "10-N", "10_N", "1-2-N", "at 0:0N", "a 3:N", "1px solid #ffN"];
  for (const text of values) assert.equal(same(rising(text, 5)), false, text);
  assert.equal(same(["#a08", "#a09", "#a10", "#a11"]), false);
  assert.equal(same(["0.8", "0.9", "0.10", "0.11"]), false);

  // In an id, but uneven at each of the three steps, falling, written in another way, another text, or too large to tell.
  const others = [["a1", "a3", "a4", "a5"], ["a1", "a2", "a4", "a5"], ["a1", "a2", "a3", "a5"], ["a4", "a3", "a2", "a1"], ["a0", "a000", "a00000", "a00000"], ["a0", "a00", "a000", "a0000"], ["a1", "a02", "a003", "a0004"], ["a9", "a10", "a011", "a12"], ["7 a1", "07 a2", "7 a3", "7 a4"]];
  others.push(["a1", "b2", "a3", "a4"], rising("a", 0).map((text, step) => `${text}9007199254740992${step}`));
  // The first two are the same, and a later one is not.
  others.push(["a", "a", "b", "b"], ["a1", "a1", "a2", "a2"], ["a", "a", "a", "b"]);
  for (const texts of [...others, [1, 2, 3, 4], [1, 1, 1, 2]]) assert.equal(same(texts), false, texts.join());
  assert.equal(countsByItself(["a1"], ["a2"], ["a3", "x"], ["a4"]), false);
});

test("what changes by itself does not hide what a listener does, in every order of the frames", async () => {
  for (const scene of ["CountsBesideIds", "CountsWithIds", "CountsOnceWithIds", "TogglesOnceWithIds", "ChangesByItself", "ShownWithIds", "CountsZeros", "CountsLateWithIds", "CountsTenths", "CountsSeconds"]) {
    for (const order of [[0, 1, 0], [5, 0]]) {
      const show = await viewer(bareRealm(), `globalThis.withoutTop = true; ${script}`);
      for (const at of order) assert.deepEqual((await show(scene, at)).said, ['BV3008 a listener for "resize"'], `${scene} ${order.join()}`);
    }
  }
});

test("everything else about the page is an error that names it", () =>
  inBoth(async (show) => {
    const cases: Record<string, string> = {
      Throws: "BV3001 component",
      Moves: "BV3008 the time in motion-dom",
      EventPart: 'BV3007 the "resize" event.timeStamp',
      QueryPart: 'BV3007 window.matchMedia("(hover)").media',
      QueryEvent: 'BV3007 window.matchMedia("(hover)").addEventListener("click")',
      Writes: "BV3007 window.innerWidth =",
      WritesClass: "BV3007 document.documentElement.className",
      AddsClass: "BV3007 document.documentElement.classList.add",
    };
    for (const [scene, said] of Object.entries(cases)) assert.deepEqual(await show(scene).then(({ text, said }) => [text, said]), [null, [said]], scene);
  }));

test("the size is an error where the composition is not known yet", async () => {
  assert.throws(() => bareRealm().run(`globalThis.asksEarly = true; ${script}`), /BV3007: window\.innerWidth: .*not known yet which one is rendered/);
  const realm = bareRealm();
  const show = await viewer(realm);
  // The size of one composition is not that of the next.
  assert.deepEqual((await show("Sets")).said, []);
  realm.run("globalThis.rootAsks = true");
  for (const at of [0, 1]) assert.deepEqual((await show("Values", at)).said, ["BV3007 window.innerWidth"]);
});

test("1, 4 and 8 workers give the same frames in any order", async () => {
  const scenes = Object.entries(SAME);
  const jobs = Array.from({ length: 48 }, (_, index) => index);
  for (const [count, order] of [[1, jobs], [1, shuffled(jobs)], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    for (const [index, job] of order.entries()) {
      const [scene, text] = scenes[job % scenes.length]!;
      const at = job % 7;
      assert.deepEqual(await workers[index % count]!(scene, at), right(text(at)), `${scene} in frame ${at}, ${count} workers`);
    }
  }
});

test("without the comparison, listeners are called as often and the frames have the same bytes", async () => {
  for (const scene of [...Object.keys(SAME), "CountsState", "CountsMemo", "Large", "Toggles"]) {
    const [looks, trusts] = [await load(bareRealm(), script), await load(bareRealm(), script)];
    for (const frame of [2, 0, 1]) {
      const request = { kind: "frame", composition: scene, props: "{}", frame } as const;
      const [one, other] = [await ask(looks, request), await ask(trusts, { ...request, compares: false })];
      assert.ok(one.status === "frame" && other.status === "frame", scene);
      assert.deepEqual([...other.bytes], [...one.bytes], `${scene} ${frame}`);
      // What a warning says of the load is no part of it.
      assert.deepEqual(other.diagnostics.filter(({ severity }) => severity === "error"), [], `${scene} ${frame}`);
    }
  }
  const realm = bareRealm();
  const host = await load(realm, `globalThis.withoutTop = true; globalThis.calls = []; ${script}`);
  for (const [composition, calls] of [["CallsSame", "BRRMBRRM"], ["CallsOnce", "BRMBRMBB"]] as const) {
    await ask(host, { kind: "frame", composition, props: "{}", frame: 1, compares: false });
    assert.equal(realm.run('calls.splice(0).join("")'), calls, composition);
  }
});
