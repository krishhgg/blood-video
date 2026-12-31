// Listeners for events that never come, and everything about them that is refused. fixtures/browser has one composition for each case.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pageWindow } from "../src/window.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, shuffled } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/browser/src/index.jsx"));
async function viewer(realm = bareRealm()) {
  const host = await load(realm, script);
  const replayer = new Replayer();
  return async (composition: string, frame = 0) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const text = result.status === "frame" ? (replayer.apply(result.bytes).tree()[0]?.children?.[0]?.text ?? null) : null;
    return { text, said: result.diagnostics.map(({ code, feature }) => `${code} ${feature}`), messages: result.diagnostics.map(({ message, fix }) => `${message}. ${fix}`) };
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

test("listeners for what never comes are taken and never called, and there is still no window", () =>
  inBoth(async (show) => {
    for (const at of [0, 3, 1]) assert.deepEqual(await show("Quiet", at), { text: `quiet${at}undefinedundefined`, said: [], messages: [] });
    assert.deepEqual((await show("PackageListens")).said, []);
    assert.deepEqual(await show("LoadOthers"), { text: "quiet", said: [], messages: [] });
    for (const scene of ["ObservesOldValue", "ObservesInherited", "ObservesUndefined", "ObservesUnrelated"]) assert.deepEqual((await show(scene)).said, [], scene);
    assert.equal((await show("DynamicName")).text, "undefinedfunction");
    assert.deepEqual(await show("OwnWindow"), { text: "resize", said: [], messages: [] }, "a window of the project's own");
  }));

test("an event that may come is an error that names it, also if the project catches it", () =>
  inBoth(async (show) => {
    const cases: Record<string, [said: string, message: RegExp]> = {
      Resize: ['BV3007 window.addEventListener("resize")', /comes in every frame.*Remove the listener/],
      Hidden: ['BV3007 window.addEventListener("resize")', /comes in every frame/],
      PackageResizes: ['BV3007 window.addEventListener("resize")', /comes in every frame/],
      Transition: ['BV3006 img ref: addEventListener("transitionend")', /may come in a browser/],
      ImageLoad: ['BV3006 img ref: addEventListener("load")', /^a browser sends this event to what has loaded, such as an image, and it never comes here\. Remove the listener/],
      ImageReady: ['BV3006 img ref: addEventListener("DOMContentLoaded")', /^a browser sends this event to the window or the document, and it never comes here\. Remove the listener/],
      ImageResize: ['BV3006 img ref: addEventListener("resize")', /^a browser sends this event to the window or the document, and it never comes here\./],
      DocumentResize: ['BV3007 document.addEventListener("resize")', /^a browser sends this event to the window or the document, and it never comes here\./],
      HtmlResize: ['BV3007 document.documentElement.addEventListener("resize")', /^a browser sends this event to the window or the document, and it never comes here\./],
      DocumentUnknown: ['BV3007 document.addEventListener("made-up")', /may come in a browser/],
      LoadCapture: ['BV3007 document.addEventListener("load")', /with `capture` it also hears every image/],
      LoadCaptureOption: ['BV3007 document.addEventListener("load")', /with `capture` it also hears every image/],
      ObservesNothing: ["BV3001 component", /TypeError: .*at least one of/],
      ObservesNoOptions: ["BV3001 component", /TypeError: .*at least one of/],
      ObservesFalse: ["BV3001 component", /TypeError: .*attributes is false/],
      ObservesNull: ["BV3001 component", /TypeError: .*attributes is false/],
      ObservesText: ["BV3001 component", /TypeError: .*characterData is false/],
      HtmlLoad: ['BV3007 document.documentElement.addEventListener("load")', /^a browser sends this event to what has loaded, such as an image, and it never comes here\. Remove the listener/],
      HtmlClass: ["BV3007 document.documentElement.classList", /^there is no browser page\./],
      // The standard throws only if the option for the old value is true: https://dom.spec.whatwg.org/#dom-mutationobserver-observe, steps 4 and 6.
      ObservesFalseAndFalse: ["BV3007 MutationObserver.observe()", /only its attributes/],
      ObservesRef: ["BV3007 MutationObserver.observe()", /only document\.documentElement/],
      ObservesTree: ["BV3007 MutationObserver.observe()", /only its attributes/],
      Replaces: ["BV3007 window.addEventListener =", /cannot change the window/],
    };
    for (const [scene, [said, message]] of Object.entries(cases)) {
      const seen = await show(scene);
      assert.deepEqual([seen.text, seen.said], [null, [said]], scene);
      assert.match(seen.messages[0]!, message, scene);
    }
    assert.match((await show("WritesOn")).said.join(), /^BV3001 component$/, "all frames share the function, so it is frozen");
  }));

test("at the top of a module, an event of the start is an error in every frame", async () => {
  const listens = await bundled(join(import.meta.dirname, "fixtures/browser/src/load-listens.js"));
  assert.throws(() => bareRealm().run(listens), /BV3007: window\.addEventListener\("pageshow"\): .*once for each browser tab/);
});

test("1, 4 and 8 workers give the same frames in any order", async () => {
  const jobs = Array.from({ length: 24 }, (_, index) => index % 9);
  for (const [count, order] of [[1, jobs], [1, shuffled(jobs)], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    for (const [index, at] of order.entries()) assert.equal((await workers[index % count]!("Quiet", at)).text, `quiet${at}undefinedundefined`);
  }
});

test("the names for the bundler are those that the window has", () => {
  const { bloodVideo } = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as { bloodVideo: { window: { names: string[] } } };
  assert.deepEqual(Object.keys(pageWindow).sort(), [...bloodVideo.window.names].sort());
});
