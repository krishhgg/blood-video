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
  return async (composition: string, frame = 0, props = {}) => {
    const result = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame });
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
      Prints: ['BV3007 window.addEventListener("beforeprint")', /^it is not among the events that are known never to come while a video is made\. Remove the listener/],
      Hidden: ['BV3007 window.addEventListener("beforeprint")', /./],
      PackagePrints: ['BV3007 window.addEventListener("beforeprint")', /./],
      DocumentResize: ['BV3007 document.addEventListener("resize")', /./],
      Transition: ['BV3006 img ref: addEventListener("transitionend")', /^it is not among the events that are known never to come while a video is made\. Remove the listener/],
      DocumentUnknown: ['BV3007 document.addEventListener("made-up")', /^it is not among the events that are known never to come while a video is made\. Remove the listener/],
      LoadCapture: ['BV3007 document.addEventListener("load")', /with `capture` it also hears every image/],
      LoadCaptureOption: ['BV3007 document.addEventListener("load")', /with `capture` it also hears every image/],
      ObservesNothing: ["BV3001 component", /TypeError: .*at least one of/],
      ObservesNoOptions: ["BV3001 component", /TypeError: .*at least one of/],
      ObservesFalse: ["BV3001 component", /TypeError: .*attributes is false/],
      ObservesNull: ["BV3001 component", /TypeError: .*attributes is false/],
      ObservesText: ["BV3001 component", /TypeError: .*characterData is false/],
      HtmlStyle: ["BV3007 document.documentElement.style", /^there is no browser page\./],
      // The standard throws only if the option for the old value is true: https://dom.spec.whatwg.org/#dom-mutationobserver-observe, steps 4 and 6.
      ObservesFalseAndFalse: ["BV3007 MutationObserver.observe()", /^of document\.documentElement, only the attributes can be watched, and not the children\./],
      ObservesRef: ["BV3007 MutationObserver.observe()", /only document\.documentElement and the element of a ref/],
      ObservesTree: ["BV3007 MutationObserver.observe()", /only the attributes of the element itself/],
      Replaces: ["BV3007 window.addEventListener =", /cannot change the window/],
    };
    for (const [scene, [said, message]] of Object.entries(cases)) {
      const seen = await show(scene);
      assert.deepEqual([seen.text, seen.said], [null, [said]], scene);
      assert.match(seen.messages[0]!, message, scene);
    }
    assert.match((await show("WritesOn")).said.join(), /^BV3001 component$/, "all frames share the function, so it is frozen");
  }));

// Where a browser sends each: https://html.spec.whatwg.org/multipage/parsing.html#the-end and https://drafts.csswg.org/cssom-view/#resizing-viewports.
const TO_WINDOW = "a browser sends this event to the window, and it never comes here";
const TO_WINDOW_AND_IMAGES = "a browser sends this event to the window, and to elements that load something, such as an image, and it never comes here";
const TO_BOTH = "a browser sends this event to the document, from where it goes on to the window, and it never comes here";
const TO_DOCUMENT = "a browser sends this event to the document, and it never comes here";
const EACH_TAB = "in Remotion this event comes for each browser tab, after the modules have loaded";
const IMAGES = "with `capture` it also hears every image that loads";
const NOT_KNOWN = "it is not among the events that are known never to come while a video is made";
const FIX = "Remove the listener. Calculate what it does from useCurrentFrame() and useVideoConfig().";
const TARGETS = ["window", "document", "html", "ref"] as const;
type Reasons = [name: string, capture: boolean, window: string | null, document: string | null, html: string | null, ref: string | null];
/** Null if the listener is taken. The one for `resize` on window is called: page.test.ts. */
const inComponent: Reasons[] = [
  ["resize", false, null, TO_WINDOW, TO_WINDOW, TO_WINDOW],
  ["load", false, null, null, TO_WINDOW_AND_IMAGES, TO_WINDOW_AND_IMAGES],
  ["load", true, null, IMAGES, TO_WINDOW_AND_IMAGES, TO_WINDOW_AND_IMAGES],
  ["pageshow", false, null, null, TO_WINDOW, TO_WINDOW],
  ["DOMContentLoaded", false, null, null, TO_BOTH, TO_BOTH],
  ["readystatechange", false, null, null, TO_DOCUMENT, TO_DOCUMENT],
  ["transitionend", false, NOT_KNOWN, NOT_KNOWN, NOT_KNOWN, NOT_KNOWN],
  ["beforeunload", false, NOT_KNOWN, NOT_KNOWN, NOT_KNOWN, NOT_KNOWN],
  ["toString", false, NOT_KNOWN, NOT_KNOWN, NOT_KNOWN, NOT_KNOWN],
];
const whileLoading: Reasons[] = [
  ["resize", false, null, TO_WINDOW, TO_WINDOW, TO_WINDOW],
  ["load", false, EACH_TAB, TO_WINDOW_AND_IMAGES, TO_WINDOW_AND_IMAGES, null],
  ["load", true, EACH_TAB, IMAGES, TO_WINDOW_AND_IMAGES, null],
  ["pageshow", false, EACH_TAB, TO_WINDOW, TO_WINDOW, null],
  ["DOMContentLoaded", false, EACH_TAB, EACH_TAB, TO_BOTH, null],
  ["readystatechange", false, TO_DOCUMENT, EACH_TAB, TO_DOCUMENT, null],
  ["transitionend", false, NOT_KNOWN, NOT_KNOWN, NOT_KNOWN, null],
];
const NAMES = { window: "BV3007 window.", document: "BV3007 document.", html: "BV3007 document.documentElement.", ref: "BV3006 img ref: " };

test("the reason for a refused listener is true for its target", () =>
  inBoth(async (show) => {
    for (const [name, capture, ...reasons] of inComponent) {
      for (const [i, target] of TARGETS.entries()) {
        const { said, messages } = await show("Listens", 0, { target, name, capture });
        const why = reasons[i]!;
        assert.deepEqual([said, messages], why === null ? [[], []] : [[`${NAMES[target]}addEventListener("${name}")`], [`${why}. ${FIX}`]], `${name} on ${target}, ${capture}`);
      }
    }
  }));

test("the reason is true for its target while the modules load too", async () => {
  const listens = await bundled(join(import.meta.dirname, "fixtures/browser/src/load-listens.js"));
  for (const [name, capture, ...reasons] of whileLoading) {
    for (const [i, target] of TARGETS.slice(0, 3).entries()) {
      const run = () => bareRealm().run(`globalThis.listensTo = ${JSON.stringify({ target, name, capture })};\n${listens}`);
      if (reasons[i] === null) {
        assert.doesNotThrow(run, `${name} on ${target}`);
        continue;
      }
      const said = `${NAMES[target].replace(" ", ": ")}addEventListener("${name}"): ${reasons[i]!}, and the project's own code uses it. ${FIX}`;
      assert.throws(run, (error: Error) => (assert.ok(error.message.includes(said), `${name} on ${target}: ${error.message}`), true));
    }
  }
});

test("what never came to a component in Remotion is taken where it was recorded", async () => {
  const recorded = JSON.parse(readFileSync(join(import.meta.dirname, "observed-listeners.json"), "utf8")) as { never: Record<string, string[]>; beforeTheFirstEffect: Record<string, object>; inEveryFrame: Record<string, string[]>; byRealTime: Record<string, string[]> };
  const show = await viewer();
  const count = async (target: string, names: string[]) => {
    let refused = 0;
    for (const name of names) refused += (await show("Listens", 0, { target: target === "element" ? "ref" : target, name })).said.length;
    return refused;
  };
  for (const [target, names] of Object.entries(recorded.never)) assert.equal(await count(target, names), 0, target);
  for (const [target, names] of Object.entries(recorded.beforeTheFirstEffect)) assert.equal(await count(target, Object.keys(names)), 0, target);
  for (const [target, names] of Object.entries(recorded.inEveryFrame)) assert.equal(await count(target, names), 0, target);
  for (const [target, names] of Object.entries(recorded.byRealTime)) assert.equal(await count(target, names), names.length, target);
});

test("at the top of a module, an event of the start is an error in every frame", async () => {
  const listens = await bundled(join(import.meta.dirname, "fixtures/browser/src/load-listens.js"));
  assert.throws(() => bareRealm().run(listens), /BV3007: window\.addEventListener\("pageshow"\): .*comes for each browser tab, after the modules have loaded/);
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
