// The window that there is if the time follows the video. What Chrome answers is in fixtures/window/questions.ts, and recorded there.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { WINDOW_ATTRIBUTES, WINDOW_FUNCTIONS, WINDOW_READ_ONLY, WINDOW_VALUES } from "../src/window-names.ts";
import { ABORTING, CUES, DETACHED, HEARD, IN_BODY, LISTS, LOADING, MESSAGES, NAMES, NAVIGATOR, NOT_THERE } from "./fixtures/window/questions.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode, shuffled } from "./engine-host.ts";

const FOLLOWS = 'globalThis.bloodVideo = { time: "video" };\n';
/** Asks in a component, in strict code. A project's file is a module, so it is strict too. */
const ASKS: Record<string, [code: string, answer: unknown]> = {
  isThere: ["[typeof window, typeof self, typeof window.window, 'window' in globalThis]", ["object", "object", "object", true]],
  isOne: ["window.window === window && self === window && window.frames === window && window.parent === window && window.top === window", true],
  tag: ["Object.prototype.toString.call(window)", "[object Window]"],
  nobodyHas: ["['MotionCheckAppearSync', 'MotionHandoffAnimation', 'MotionCancelOptimisedAnimation', 'global', 'setImmediate', 'importScripts', 'jQuery'].filter((name) => name in window || window[name] !== undefined)", []],
  sizes: ["[window.innerWidth, innerHeight, window['devicePixelRatio'], (({ innerWidth }) => innerWidth)(window)]", [6, 4, 1, 6]],
  queries: ["[window.matchMedia('(min-width: 6px)').matches, matchMedia('(min-width: 7px)').matches]", [true, false]],
  language: ["[window.Array === Array, window.document === document, window.Math.max(1, 2)]", [true, true, 2]],
  asks: ["['IntersectionObserver' in window, 'localStorage' in window, 'ontouchstart' in window, 'onresize' in window]", [true, true, false, true]],
  looks: ["[typeof window.fetch, typeof IntersectionObserver, typeof window.document.createElement, !!window.Worker, fetch === window.fetch, typeof window.fetch.bind(window)]", ["function", "function", "function", true, true, "function"]],
  isNone: ["[[], {}, null, () => {}].some((value) => value instanceof NodeList || value instanceof Worker || value instanceof Event)", false],
  path: ["(new Path2D().addPath(new Path2D()), typeof Path2D)", "function"],
  targets: ["[window instanceof EventTarget, new AbortController().signal instanceof EventTarget, {} instanceof EventTarget]", [true, true, false]],
  body: ["[!!document.body, document.body === document.documentElement]", [true, false]],
  scroll: ["[document.scrollingElement === document.documentElement, document.scrollingElement.scrollTop, document.scrollingElement.scrollLeft, scrollX, scrollY, window.pageXOffset, window.pageYOffset]", [true, 0, 0, 0, 0, 0, 0]],
  ...Object.fromEntries(ABORTING.map((one, at) => [`aborting${at}`, one])),
  // The last one is about names that are not allowed, which are BV3007 here.
  ...Object.fromEntries(DETACHED.slice(0, -1).map((one, at) => [`detached${at}`, one])),
  ...Object.fromEntries(IN_BODY.map((one, at) => [`inBody${at}`, one])),
  ...Object.fromEntries(LISTS.map((one, at) => [`list${at}`, one])),
  ...Object.fromEntries(CUES.map((one, at) => [`cue${at}`, one])),
  ...Object.fromEntries(NOT_THERE.map((one, at) => [`notThere${at}`, one])),
  ...Object.fromEntries(NAMES.map((one, at) => [`names${at}`, one])),
  ...Object.fromEntries(NAVIGATOR.map((one, at) => [`navigator${at}`, one])),
  // Not from the computer. The version is that of our reference Chromium.
  navigatorValues: ["[navigator.userAgent, navigator.platform, navigator.vendor, navigator.language, navigator.languages, navigator.hardwareConcurrency, navigator.maxTouchPoints, navigator.onLine]", ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/161.0.8219.4 Safari/537.36", "Linux x86_64", "Google Inc.", "en-US", ["en-US"], 4, 0, true]],
  describes: ["['matchMedia', 'innerWidth'].map((name) => Object.getOwnPropertyDescriptor(window, name)).map(({ value, get, set, ...more }) => [typeof value, typeof get, typeof set, more.writable ?? null, more.enumerable, more.configurable])", [["function", "undefined", "undefined", true, true, true], ["undefined", "function", "function", null, true, true]]],
  classOfWindow: ["[window instanceof Window, self instanceof Window, window instanceof EventTarget, window instanceof Object]", [true, true, true, true]],
  isDocument: ["[document instanceof Document, document instanceof HTMLDocument, document instanceof Element]", [true, true, false]],
  noWindow: ["[document, {}, null, () => {}].some((value) => value instanceof Window)", false],
  constructed: ["[window.constructor === Window, window.constructor.name]", [true, "Window"]],
  describesOnly: ["(() => { let reads = 0; Object.defineProperty(window, 'lazy', { get: () => ++reads, configurable: true }); const { get, configurable } = Object.getOwnPropertyDescriptor(window, 'lazy'); return [reads, typeof get, configurable, window.lazy]; })()", [0, "function", true, 1]],
  inherits: ["['addEventListener', 'removeEventListener'].map((name) => [name in window, Object.hasOwn(window, name)])", [[true, false], [true, false]]],
  noPaths: ["[document, {}, null, undefined, 'M0 0'].map((value) => { try { return typeof new Path2D().addPath(value); } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError", "TypeError", "TypeError"]],
  pathIsOne: ["[typeof new Path2D().addPath(new Path2D()), new Path2D() instanceof Path2D, document instanceof Path2D]", ["undefined", true, false]],
  keeps: ["(window.madeUp = 1, madeUp)", 1],
  removes: ["(delete window.madeUp, [typeof madeUp, 'madeUp' in window])", ["undefined", false]],
  replaces: ["(window.innerWidth = 5, [innerWidth, window.innerWidth, globalThis.innerWidth])", [5, 5, 5]],
  replacesMethod: ["(window.matchMedia = () => 'own', [matchMedia(), window.matchMedia()])", ["own", "own"]],
  bareLook: ["[typeof localStorage, globalThis === window]", ["undefined", false]],
  defaultView: ["[document.defaultView === window, 'defaultView' in document]", [true, true]],
  brings: ["(window.IntersectionObserver = class {}, typeof new IntersectionObserver())", "object"],
  // The bundler gives some of them another name in the script.
  names: ["['getComputedStyle', 'AbortController', 'AbortSignal', 'DOMTokenList', 'IntersectionObserver', 'MessageChannel', 'MessagePort', 'NodeList', 'OffscreenCanvas', 'ResizeObserver', 'TextTrackCue', 'URL', 'URLSearchParams', 'VTTCue'].filter((name) => window[name].name !== name)", []],
  readOnly: ["['window', 'document', 'top', 'navigator'].map((name) => { try { window[name] = 1; } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError", "TypeError"]],
};
const REFUSED: Record<string, [code: string, feature: string]> = {
  value: ["window.CSS", "window.CSS"],
  call: ["window.fetch('a')", "fetch()"],
  bound: ["window.requestIdleCallback.bind(window)(() => {})", "requestIdleCallback()"],
  called: ["window.scrollTo.call(window, 0, 0)", "scrollTo()"],
  made: ["new Worker('a.js')", "new Worker()"],
  extended: ["class extends window.Worker {}", "Worker.prototype"],
  part: ["window.Notification.permission", "Notification.permission"],
  mayBeOne: ["navigator.connection instanceof NetworkInformation", "instanceof NetworkInformation"],
  drawsPath: ["new Path2D().moveTo(0, 0)", "Path2D.moveTo"],
  scrollHeight: ["document.scrollingElement.scrollHeight", "document.documentElement.scrollHeight"],
  bodySize: ["document.body.clientWidth", "document.body.clientWidth"],
  scrolls: ["(document.scrollingElement.scrollTop = 5, 1)", "document.documentElement.scrollTop"],
  text: ["document.createTextNode('a')", "document.createTextNode()"],
  badName: ["document.createElement('a b')", 'document.createElement("a b")'],
  otherSpace: ["document.createElementNS(null, 'a')", 'document.createElementNS(null, "a")'],
  computed: ["getComputedStyle(document.createElement('div')).opacity", "getComputedStyle().opacity"],
  attribute: ["window.localStorage", "window.localStorage"],
  chosen: ["window['resize' + 'To'](1, 1)", "resizeTo()"],
  caught: ["(() => { try { return window.localStorage; } catch { return 1; } })()", "window.localStorage"],
  handler: ["(window.onresize = () => {}, 1)", "window.onresize ="],
  moves: ["(window.location = '/', 1)", "window.location ="],
  list: ["Object.keys(window)", "the list of what is in window"],
  freezes: ["(Object.freeze(window), 1)", "Object.freeze(), Object.seal() or Object.preventExtensions() on window"],
  described: ["Object.getOwnPropertyDescriptor(window, 'fetch')", "window.fetch"],
  bare: ["location", "location"],
  canvasPrototype: ["HTMLCanvasElement.prototype.toBlob()", "HTMLCanvasElement.prototype.toBlob()"],
  offscreenPart: ["new OffscreenCanvas(1, 1).convertToBlob()", "OffscreenCanvas.convertToBlob"],
  offscreenKind: ["new OffscreenCanvas(1, 1).getContext('webgl')", "OffscreenCanvas.getContext()"],
  navigatorPart: ["navigator.permissions.query({ name: 'midi' })", "navigator.permissions.query"],
  navigatorCall: ["navigator.sendBeacon('/a')", "navigator.sendBeacon()"],
  navigatorAbsent: ["navigator.clipboard.writeText('a')", "navigator.clipboard"],
  cueHandler: ["(new VTTCue(0, 1, 'a').onenter = () => {}, 1)", "VTTCue.onenter"],
  cueText: ["new VTTCue(0, 1, 'a').getCueAsHTML()", "VTTCue.getCueAsHTML()"],
  listSupports: ['document.createElement("p").classList.supports("a")', "DOMTokenList.prototype.supports"],
  documentPart: ["document.cookie", "document.cookie"],
  documentWrite: ["(document.madeUp = 1, 1)", "document.madeUp"],
  connectionSpeed: ["navigator.connection.downlink", "navigator.connection.downlink"],
  connectionTime: ["navigator.connection.rtt", "navigator.connection.rtt"],
  connectionChange: ["navigator.connection.addEventListener('change', () => {})", "navigator.connection.addEventListener"],
  schedulingPart: ["navigator.scheduling.other", "navigator.scheduling.other"],
  listMadeUp: ["HTMLCollection.prototype.madeUp", "HTMLCollection.prototype.madeUp"],
  listItem: ["FileList.prototype.item", "FileList.prototype.item"],
  portClone: ["new MessageChannel().port1.postMessage(new Date(0))", "MessagePort.postMessage() of an object of a class"],
  portTransfer: ["new MessageChannel().port1.postMessage(1, [new MessageChannel().port1])", "MessagePort.postMessage() with a list"],
  portCloses: ["new MessageChannel().port1.addEventListener('close', () => {})", 'MessagePort.addEventListener("close")'],
  event: ["(window.addEventListener('devicemotion', () => {}), 1)", 'window.addEventListener("devicemotion")'],
};
const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
const script = await (async () => {
  try {
    const answer = ([name, [code]]: [string, [string, unknown]]) => `${name}: () => h("p", null, JSON.stringify(${code}))`;
    // An npm package gets the same window as the project.
    const inPackage = join(folder, "node_modules/asks-window");
    mkdirSync(inPackage, { recursive: true });
    writeFileSync(join(inPackage, "package.json"), '{ "name": "asks-window", "main": "index.js" }');
    writeFileSync(join(inPackage, "index.js"), 'exports.loaded = typeof window; exports.speed = typeof navigator === "object" && navigator.connection ? navigator.connection.effectiveType : null; exports.same = (w) => { const mine = window; return mine === w && typeof mine.addEventListener === "function" && mine.innerWidth; };');
    writeFileSync(join(folder, "package.json"), "{}");
    cpSync(dirname(fileURLToPath(import.meta.resolve("scheduler/package.json"))), join(folder, "node_modules/scheduler"), { recursive: true });
    writeFileSync(join(folder, "index.jsx"), `
      import { createElement as h, useEffect, useRef, useState } from "react";
      import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
      import { unstable_ImmediatePriority as ImmediatePriority, unstable_LowPriority as LowPriority, unstable_NormalPriority as NormalPriority, unstable_scheduleCallback as scheduleCallback } from "scheduler";
      import { loaded, same, speed } from "asks-window";
      const early = typeof window;
      const asked = [${MESSAGES.map(([code]) => `(a, b, channel, log) => { ${code} }`).join(",\n")}];
      const heard = [];
      const placeOf = (one) => (one === window ? "window" : one === document ? "document" : "other");
      const states = early === "object" ? [document.readyState] : [];
      const hear = (event) => heard.push([event.type, placeOf(event.target), placeOf(event.currentTarget)].join(" "));
      const [w, d] = early === "object" ? [window, document] : [];
      if (early === "object") for (const type of ${JSON.stringify(LOADING)}) for (const target of [w, d]) if (target === w || type === "DOMContentLoaded") target.addEventListener(type, hear);
      if (early === "object") for (const type of ["DOMContentLoaded", "load"]) w.addEventListener(type, () => states.push(document.readyState));
      const gone = () => heard.push("gone");
      if (early === "object") w.addEventListener("load", gone);
      if (early === "object") w.removeEventListener("load", gone);
      const scenes = { ${Object.entries({ ...ASKS, ...REFUSED }).map((one) => answer(one as [string, [string, unknown]])).join(",\n")},
        loaded: () => { w.addEventListener("load", () => heard.push("later")); return h("p", null, JSON.stringify(heard)); },
        states: () => h("p", null, JSON.stringify([...states, document.readyState])),
        inPackage: () => h("p", null, JSON.stringify([early, loaded, speed, same(window)])),
        /** Each question begins in an animation frame of its own, and is answered 60 ms later. */
        messages: ({ from }) => {
          const [text, setText] = useState("");
          useEffect(() => {
            if (from === "wait") return;
            requestAnimationFrame(() => {
              const logged = []; const channel = new MessageChannel();
              asked[from](channel.port1, channel.port2, channel, (...values) => void logged.push(...values));
              setTimeout(() => setText(JSON.stringify(logged)), 60);
            });
          }, []);
          return h("p", null, text);
        },
        /** The frame waits until a chain of messages has ended. */
        messagesWait: () => {
          const [handle] = useState(() => delayRender("messages")); const [text, setText] = useState("");
          useEffect(() => {
            const { port1, port2 } = new MessageChannel(); const logged = [];
            port1.onmessage = ({ data }) => { logged.push(data); Promise.resolve().then(() => logged.push("p")); if (data < 3) port2.postMessage(data + 1); else setTimeout(() => { setText(logged.join() + " " + performance.now()); continueRender(handle); }, 0); };
            setTimeout(() => logged.push("t"), 10); port2.postMessage(1);
          }, []);
          return h("p", null, text);
        },
        /** Work in small pieces, as React does it. Each frame starts some, and they set state. */
        messagesCount: () => {
          const frame = useCurrentFrame(); const [sum, setSum] = useState(0); const [{ port1, port2 }] = useState(() => new MessageChannel());
          useEffect(() => { port1.onmessage = ({ data }) => { setSum((n) => n + data); if (data > 1) port2.postMessage(data - 1); }; return () => port1.close(); }, []);
          useEffect(() => { port2.postMessage(Math.min(frame, 5)); }, [frame]);
          return h("p", null, sum);
        },
        messagesEndless: () => { useEffect(() => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => port2.postMessage(1); port2.postMessage(1); }, []); return h("p", null, "x"); },
        messagesThrow: () => { useEffect(() => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { throw new Error("mine"); }; port2.postMessage(1); }, []); return h("p", null, "x"); },
        scheduled: () => {
          const [text, setText] = useState("");
          useEffect(() => { const done = []; for (const [level, name] of [[LowPriority, "low"], [NormalPriority, "normal"], [ImmediatePriority, "now"]]) scheduleCallback(level, () => { done.push(name); if (done.length === 3) setText(done.join()); }); }, []);
          return h("p", null, text);
        },
        asksOffscreen: () => h("p", null, String(HTMLCanvasElement.prototype.transferControlToOffscreen) + !!HTMLCanvasElement.prototype.transferControlToOffscreen),
        asksTwice: () => h("p", null, ["gpu" in navigator, "gpu" in navigator, navigator.clipboard, navigator.madeUp, useCurrentFrame() > 3 && navigator.usb].join()),
        /** What a frame writes is there in every later one. */
        counts: () => { const frame = useCurrentFrame(); window.count = (window.count ?? 0) + frame; return h("p", null, window.count); },
        inJob: () => { useEffect(() => { const fetchLater = () => window.fetch(); queueMicrotask(fetchLater); }, []); return h("p", null, "x"); },
        /** An element knows the class of its tag. */
        isDiv: () => { const ref = useRef(null); const [answer, setAnswer] = useState(""); useEffect(() => { setAnswer(JSON.stringify([ref.current instanceof HTMLElement, ref.current instanceof NodeList, ref.current instanceof HTMLDivElement])); }, []); return h("div", { ref }, answer); },
        isTarget: () => { const ref = useRef(null); const [answer, setAnswer] = useState(""); useEffect(() => setAnswer(JSON.stringify([ref.current instanceof EventTarget, ref.current instanceof NodeList])), []); return h("div", { ref }, answer); },
        /** What would show the element, or needs it in the page. */
        shows: ({ what }) => { useEffect(() => { const e = document.createElement("canvas"); ({ getContext: () => e.getContext("2d").fillRect(0, 0, 9, 9), webgl: () => e.getContext("webgl"), appendChild: () => e.appendChild(document.createElement("p")), toBody: () => document.body.appendChild(e), size: () => e.offsetWidth, html: () => { e.innerHTML = "x"; }, comment: () => { e.style.cssText = "/* a */ top: 1px"; } })[what](); }, []); return h("p", null, "x"); },
        tells: () => { useEffect(() => reportError(new Error("mine")), []); return h("p", null, "x"); },
        /** The listener goes away with the signal, in frame 2. */
        stopsHearing: () => {
          const frame = useCurrentFrame(); const [stop] = useState(() => new AbortController());
          useEffect(() => { if (frame === 2) stop.abort(); });
          const [count, setCount] = useState(0);
          useEffect(() => { const run = () => setCount(frame); window.addEventListener("resize", run, { signal: stop.signal }); return () => window.removeEventListener("resize", run); }, [frame]);
          return h("p", null, count);
        },
        failsToAbort: () => { useEffect(() => { const c = new AbortController(); c.signal.addEventListener("abort", () => { throw new Error("mine"); }); c.abort(); }, []); return h("p", null, "x"); },
        hears: () => {
          const [heard, setHeard] = useState("");
          useEffect(() => { const w = window; const run = (event) => setHeard([event.type, event.target === window, w.innerWidth].join()); w.addEventListener("resize", run); return () => w.removeEventListener("resize", run); }, []);
          return h("p", null, heard);
        },
      };
      const Root = () => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 60 }));
      registerRoot(Root);
    `);
    return await bundled(join(folder, "index.jsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
})();

const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
async function viewer(realm = bareRealm(), before = FOLLOWS) {
  const host = await load(realm, before + script);
  const replayer = new Replayer();
  return async (composition: string, frame = 0) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const text = result.status === "frame" ? replayer.apply(result.bytes).tree().map(textOf).join("") : null;
    return { text, said: result.diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature }) => `${code} ${feature}`) };
  };
}
/** A new runtime for each scene, because some write to the window. */
async function inBoth(run: (show: Awaited<ReturnType<typeof viewer>>) => Promise<void>): Promise<void> {
  await run(await viewer());
  const quickjs = await quickJsRealm();
  try {
    await run(await viewer(quickjs));
  } finally {
    quickjs.dispose();
  }
}

test("window answers as a browser does", async () => {
  for (const [scene, [, answer]] of Object.entries(ASKS)) await inBoth(async (show) => assert.deepEqual(await show(scene), { text: JSON.stringify(answer), said: [] }, scene));
});
test("what a browser has and we do not is an error with its name, also if it is caught", async () => {
  for (const [scene, [, feature]] of Object.entries(REFUSED)) await inBoth(async (show) => assert.deepEqual((await show(scene)).said, [`BV3007 ${feature}`], scene));
});
test("a package has the same window, also while it loads", () => inBoth(async (show) => assert.deepEqual(await show("inPackage"), { text: '["object","object","4g",6]', said: [] })));
test("listeners from the top of a module hear once that the page has loaded, before the first component", () =>
  inBoth(async (show) => {
    for (const frame of [0, 1]) assert.deepEqual((await show("loaded", frame)).text, JSON.stringify(HEARD), String(frame));
  }));
test("document.readyState follows these events", () => inBoth(async (show) => assert.equal((await show("states")).text, '["loading","interactive","complete","complete"]')));
test("a listener that was added through a variable is called", () => inBoth(async (show) => assert.deepEqual(await show("hears"), { text: "resize,true,6", said: [] })));

test("a refusal in a job of queueMicrotask() keeps its name", () => inBoth(async (show) => assert.deepEqual((await show("inJob")).said, ["BV3007 fetch()"])));

test("an element behind a ref is one of the class of its tag", () => inBoth(async (show) => assert.deepEqual(await show("isDiv"), { text: "[true,false,true]", said: [] })));
test("an element is an EventTarget", () => inBoth(async (show) => assert.deepEqual(await show("isTarget"), { text: "[true,false]", said: [] })));
test("whatever would show an element outside of the page is an error", async () => {
  const show = async (what: string) => {
    const host = await load(bareRealm(), FOLLOWS + script);
    return (await ask(host, { kind: "frame", composition: "shows", props: JSON.stringify({ what }), frame: 0 })).diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature }) => `${code} ${feature}`);
  };
  // What is drawn there is not seen, as in a browser.
  assert.deepEqual(await show("getContext"), []);
  assert.deepEqual(await show("webgl"), ['BV3006 canvas: getContext("webgl")']);
  assert.deepEqual(await show("appendChild"), ["BV3006 canvas ref: appendChild"]);
  assert.deepEqual(await show("toBody"), ["BV3007 document.body.appendChild"]);
  assert.deepEqual(await show("size"), ["BV3006 canvas ref: offsetWidth"]);
  assert.deepEqual(await show("html"), ["BV3006 canvas ref: innerHTML"]);
  assert.deepEqual(await show("comment"), ["BV3006 canvas ref: style.cssText"]);
});
test("reportError() is an error of the frame", () => inBoth(async (show) => assert.deepEqual((await show("tells")).said, ["BV3001 reportError()"])));

test("messages come in the order in which they come in a browser", async () => {
  for (const [from, [code, answer]] of MESSAGES.entries()) {
    for (const realm of [bareRealm(), await quickJsRealm()]) {
      const host = await load(realm, FOLLOWS + script);
      const result = await ask(host, { kind: "frame", composition: "messages", props: JSON.stringify({ from }), frame: 5 });
      if ("dispose" in realm) (realm as { dispose(): void }).dispose();
      assert.deepEqual(result.diagnostics.filter(({ severity }) => severity === "error"), [], code);
      assert.ok(result.status === "frame");
      assert.equal(new Replayer().apply(result.bytes).tree().map(textOf).join(""), JSON.stringify(answer), code);
    }
  }
});
test("messages come while a frame waits, and before a timer that is due later", () => inBoth(async (show) => assert.deepEqual(await show("messagesWait"), { text: "1,p,2,p,3,p 0", said: [] })));
test("messages without end are an error of the frame", () =>
  inBoth(async (show) => {
    assert.deepEqual((await show("messagesEndless", 1)).said, ["BV3009 timers and animation frames"]);
  }));
test("an error in a listener of messages is an error of the frame", () => inBoth(async (show) => assert.deepEqual((await show("messagesThrow")).said, ["BV3001 reportError()"])));
test("the scheduler of React works with them", () => inBoth(async (show) => assert.deepEqual(await show("scheduled"), { text: "now,normal,low", said: [] })));
test("a listener that was added with a signal goes away with it", () =>
  inBoth(async (show) => {
    assert.deepEqual(await show("stopsHearing", 1), { text: "1", said: [] });
    assert.equal((await show("stopsHearing", 4)).text, "1");
  }));
test("an error in a listener of a signal is an error of the frame", () => inBoth(async (show) => assert.deepEqual((await show("failsToAbort")).said, ["BV3001 reportError()"])));

test("1, 4 and 8 workers give the same frames, also the last one alone", async () => {
  const sum = (frame: number) => (frame * (frame + 1)) / 2;
  /** Each frame sends a chain of numbers down to 1, from at most 5. */
  const sent = (frame: number) => Array.from({ length: frame + 1 }, (_, at) => sum(Math.min(at, 5))).reduce((a, b) => a + b, 0);
  assert.equal((await (await viewer())("counts", 23)).text, String(sum(23)));
  // Each worker has some of the frames, and goes through them in order.
  const jobs = Array.from({ length: 24 }, (_, at) => at);
  for (const count of [1, 4, 8]) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    const own = workers.map((_, worker) => shuffled(jobs, count).filter((_, at) => at % count === worker).toSorted((a, b) => a - b));
    for (const [worker, show] of workers.entries()) for (const frame of own[worker]!) assert.equal((await show("counts", frame)).text, String(sum(frame)), `frame ${frame}, ${count} workers`);
    const others = await Promise.all(own.map(() => viewer()));
    for (const [worker, show] of others.entries()) for (const frame of own[worker]!) assert.deepEqual(await show("messagesCount", frame), { text: String(sent(frame)), said: [] }, `messages, frame ${frame}, ${count} workers`);
  }
});

test("asking for what navigator has only in a secure context is one warning with all names", async () => {
  for (const realm of [bareRealm(), await quickJsRealm()]) {
    const host = await load(realm, FOLLOWS + script);
    for (const [frame, names] of [[1, "gpu, clipboard"], [2, "gpu, clipboard"], [5, "gpu, clipboard, usb"], [6, "gpu, clipboard, usb"]] as const) {
      const { status, diagnostics } = await ask(host, { kind: "frame", composition: "asksTwice", props: "{}", frame });
      assert.equal(status, "frame");
      assert.deepEqual(diagnostics.map(({ code, severity, feature, message }) => [code, severity, feature, /asked for (.*), which/.exec(message)?.[1]]), [["BV3018", "warning", "navigator", names]]);
    }
    if ("dispose" in realm) (realm as { dispose(): void }).dispose();
  }
});
test("a package that asks for a canvas in a worker hears that there is none, with one warning", async () => {
  for (const realm of [bareRealm(), await quickJsRealm()]) {
    const { status, diagnostics } = await ask(await load(realm, FOLLOWS + script), { kind: "frame", composition: "asksOffscreen", props: "{}", frame: 0 });
    assert.equal(status, "frame");
    assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV3018", "warning", "HTMLCanvasElement.prototype.transferControlToOffscreen"]]);
    if ("dispose" in realm) (realm as { dispose(): void }).dispose();
  }
});

test("without the time of the video there is no window, as before", async () => {
  const show = await viewer(bareRealm(), "");
  assert.deepEqual(await show("inPackage"), { text: null, said: ["BV3007 window"] });
  assert.deepEqual((await show("tag")).said, ["BV3007 window"]);
});

test("the recorded names are in one list each", () => {
  const lists = [WINDOW_FUNCTIONS, WINDOW_ATTRIBUTES, WINDOW_READ_ONLY, WINDOW_VALUES].map((list) => list.trim().split(/\s+/));
  assert.equal(new Set(lists.flat()).size, lists.flat().length);
  assert.ok(lists[0]!.includes("matchMedia") && lists[1]!.includes("innerWidth") && lists[2]!.includes("document"));
});
