// What a project may do, and what it is told when something is not supported.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Component, type ComponentType, createElement as h, Fragment, memo, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Diagnostic } from "../src/problem.ts";

const { ask, frame, Replayer } = await import("./engine-host.ts");
const api = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { jsxDEV } = await import("../src/jsx-dev-runtime.ts");
const { Audio: MediaAudio } = await import("../src/remotion-media.ts");
const { AbsoluteFill, Audio, cancelRender, Composition, continueRender, delayRender, Img, Sequence, staticFile, useCurrentFrame } = api;

const fontUrls: string[] = [];
const host = { engine, runJobs, loadFont: (url: string) => (fontUrls.push(url), url.includes("broken") ? "the file is not a font" : null) };
const at = (type: ComponentType<never> | string, props: object, line: number) => jsxDEV(type as never, props, undefined, false, { fileName: "src/Root.tsx", lineNumber: line, columnNumber: 5 });

/** What a component is like that only fails while it renders. */
const using = (run: () => unknown) => () => h("p", null, String(run()));

/** What a library does that makes its style sheet while the page runs. Without a document it would leave its rules out in silence. */
const madeClass = (rule: string) => {
  if (typeof document !== "undefined") document.head.appendChild(document.createElement("style")).sheet!.insertRule(`.made { ${rule} }`);
  return "made";
};

const Waits = ({ finish }: { finish: (handle: number) => void }) => {
  const [handle] = useState(() => delayRender("my data"));
  useEffect(() => finish(handle), [finish, handle]);
  return h("p", null, "ready");
};
const Timers = () => {
  const [text, setText] = useState("");
  const [handle] = useState(() => delayRender("timers"));
  useEffect(() => {
    let ticks = 0;
    const every = setInterval(() => {
      ticks++;
      setText((old) => `${old}i`);
      if (ticks === 3) {
        clearInterval(every);
        continueRender(handle);
      }
    }, 10_000);
    setTimeout((word: string) => setText((old) => old + word), 25_000, "t");
    clearTimeout(setTimeout(() => setText("never"), 5));
  }, [handle]);
  return h("p", null, text);
};
const Fonts = ({ file }: { file: string }) => {
  const [state, setState] = useState("loading");
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    const face = new FontFace("My Font", `url(${staticFile(file)}) format("truetype")`, { weight: "700" });
    face.load().then(
      () => {
        document.fonts.add(face);
        setState(face.status);
        continueRender(handle);
      },
      () => {
        setState("failed");
        continueRender(handle);
      },
    );
  }, [file, handle]);
  return h("p", null, state);
};
class Catches extends Component<{ children?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render = () => (this.state.failed ? h("b", null, "caught") : this.props.children);
}
const Measures = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => setWidth(ref.current!.offsetWidth), []);
  return at("div", { ref, children: width }, 7);
};
const Endless = () => {
  const [n, setN] = useState(0);
  useEffect(() => setN(n + 1));
  return n;
};
/** Would show "late" in a later frame that waits, if its timer were kept. */
const Leaves = () => {
  const [text, setText] = useState("on time");
  const f = useCurrentFrame();
  useEffect(() => void setTimeout(() => setText("late"), 50), []);
  useEffect(() => {
    const handle = delayRender("ten");
    setTimeout(() => continueRender(handle), f === 0 ? 10 : 100);
  }, [f]);
  return h("p", null, text);
};
const Ticks = ({ every }: { every: number }) => {
  useState(() => delayRender("never"));
  useEffect(() => void setInterval(() => {}, every), [every]);
  return null;
};
/** Each step starts a promise after the one before has been shown. Nothing holds the frame. */
const Chain = () => {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step < 4) void Promise.resolve().then(() => setStep(step + 1));
  }, [step]);
  return h("p", null, step);
};
const Held = () => {
  const ref = useRef(null);
  return h("p", { ref }, "a ref that nobody reads is fine");
};

const Sound = (props: object) => Audio(props);
const Passes = (props: object) => at("p", { ...props }, 19);
const Wrong = () => {
  throw new Error("wrong");
};

const cases: Record<string, { show: ComponentType; status?: "frame"; text?: string; expected: [code: string, severity: string, feature: string, line?: number][] }> = {
  Audio: { show: () => at(Audio, { src: staticFile("a.wav"), volume: () => 0.5, startFrom: 30, loop: true }, 5), status: "frame", text: "", expected: [["BV7001", "error", '<Audio src="/public/a.wav">', 5]] },
  AudioByOtherNames: { show: () => h(Fragment, null, at(api.Html5Audio, { src: "/public/b.mp3", playbackRate: 2 }, 5), at(MediaAudio, { src: "DATA:audio/wav;base64,AAAA" }, 6)), status: "frame", text: "", expected: [["BV7001", "error", '<Audio src="/public/b.mp3">', 5], ["BV7001", "error", '<Audio src="data:">', 6]] },
  AudioMuted: { show: () => h(Fragment, null, at(Audio, { src: "/public/a.wav", muted: true }, 5), at(Audio, { src: "/public/a.wav", muted: false }, 6)), status: "frame", expected: [["BV7001", "error", '<Audio src="/public/a.wav">', 6]] },
  AudioNoSource: { show: () => at(Audio, { src: "" }, 5), status: "frame", expected: [["BV7001", "error", "Audio", 5]] },
  AudioLate: { show: () => h(Sequence, { from: 1 }, at(Audio, {}, 5)), status: "frame", expected: [] },
  Speed: { show: () => at(Sequence as never, { loop: true, durationInFrames: 2, playbackRate: 2, children: "x" }, 3), status: "frame", text: "x", expected: [["BV3004", "error", "<Sequence playbackRate>", 3]] },
  LoopNoEnd: { show: () => h(Sequence, { loop: true, children: "x" }), expected: [["BV3001", "error", "component"]] },
  LoopOff: { show: () => at(Sequence as never, { loop: false, playbackRate: 1, children: "x" }, 3), status: "frame", text: "x", expected: [] },
  Effects: { show: () => at(Img as never, { src: "/public/a.png", effects: [{}], playbackRate: 2 }, 4), status: "frame", expected: [["BV3004", "error", "<Img playbackRate>", 4], ["BV3004", "error", "<Img effects>", 4]] },
  EffectsText: { show: () => at(Img as never, { src: "/public/a.png", effects: "blur" }, 4), status: "frame", expected: [["BV3004", "error", "<Img effects>", 4]] },
  EffectsNone: { show: () => at(Img as never, { src: "/public/a.png", effects: [], onError: () => {} }, 4), status: "frame", expected: [] },
  Events: { show: () => at("img", { onLoad: () => {}, onClick: () => {} }, 6), status: "frame", expected: [["BV3005", "error", "onLoad", 6]] },
  Important: { show: () => at("p", { style: { color: "red !important" } }, 2), status: "frame", expected: [["BV3011", "warning", "color: red !important", 2]] },
  NoSource: { show: () => h(Img, {} as never), expected: [["BV3001", "error", "component"]] },
  Measures: { show: Measures, expected: [["BV3006", "error", "div ref: offsetWidth", 7]] },
  Held: { show: Held, status: "frame", text: "a ref that nobody reads is fine", expected: [] },
  Random: { show: using(() => Math.random()), expected: [["BV3008", "error", "Math.random()"]] },
  CaughtRandom: { show: () => h(Catches, null, h(using(() => Math.random()))), status: "frame", text: "caught", expected: [["BV3008", "error", "Math.random()"]] },
  Now: { show: using(() => Date.now()), expected: [["BV3008", "error", "Date.now()"]] },
  NewDate: { show: using(() => new Date()), expected: [["BV3008", "error", "new Date()"]] },
  FixedDate: { show: using(() => new Date(Date.UTC(2020, 1, 3)).toISOString()), status: "frame", text: "2020-02-03T00:00:00.000Z", expected: [] },
  Performance: { show: using(() => performance.now()), expected: [["BV3008", "error", "performance.now()"]] },
  Document: { show: using(() => document.createElement("canvas")), expected: [["BV3007", "error", "document.createElement"]] },
  StyleSheet: { show: () => h("p", { className: madeClass("color: red") }, "text"), expected: [["BV3007", "error", "document.head"]] },
  Title: { show: using(() => (document.title = "x")), expected: [["BV3007", "error", "document.title"]] },
  Throws: { show: using(() => { throw new TypeError("half \ud83d pair"); }), expected: [["BV3001", "error", "component"]] },
  Cancels: { show: using(() => cancelRender("no data")), expected: [["BV3002", "error", "cancelRender()"]] },
  CancelsLater: { show: () => h(Waits, { finish: () => void Promise.resolve().then(() => cancelRender(new Error("late"))).catch(() => {}) }), expected: [["BV3002", "error", "cancelRender()"]] },
  Forgets: { show: () => h(Waits, { finish: () => {} }), expected: [["BV3009", "error", "my data"]] },
  Continues: { show: () => h(Waits, { finish: continueRender }), status: "frame", text: "ready", expected: [] },
  Chain: { show: Chain, status: "frame", text: "4", expected: [] },
  Endless: { show: Endless, expected: [["BV3013", "error", "component"]] },
  Timers: { show: Timers, status: "frame", text: "iiti", expected: [] },
  TicksForever: { show: () => h(Ticks, { every: 1000 }), expected: [["BV3009", "error", "never"]] },
  TicksFast: { show: () => h(Ticks, { every: 0 }), expected: [["BV3009", "error", "never"]] },
  // Every other report that names a line, also through components of ours and of the project.
  FillCrop: { show: () => at(AbsoluteFill as never, { cropLeft: 0.5, children: "x" }, 11), status: "frame", text: "x", expected: [["BV3004", "error", "<AbsoluteFill cropLeft>", 11]] },
  FillStyle: { show: () => at(AbsoluteFill as never, { style: { width: NaN }, onLoad: () => {} }, 12), status: "frame", expected: [["BV3011", "error", "width: NaN", 12], ["BV3005", "error", "onLoad", 12]] },
  SequenceStyle: { show: () => at(Sequence as never, { style: { color: "red !important" } }, 13), status: "frame", expected: [["BV3011", "warning", "color: red !important", 13]] },
  ImgEvent: { show: () => at(Img as never, { src: "/public/a.png", onLoad: () => {} }, 14), status: "frame", expected: [["BV3005", "error", "onLoad", 14]] },
  NoTag: { show: () => at("", {}, 15), expected: [["BV3004", "error", "an element without a name", 15]] },
  Memo: { show: () => at(memo(Audio) as never, {}, 16), status: "frame", expected: [["BV7001", "error", "Audio", 16]] },
  // A component of the project that hands its own props to one of ours: the line is that of <Sound>.
  Direct: { show: () => at(Sound as never, {}, 17), status: "frame", expected: [["BV7001", "error", "Audio", 17]] },
  Copied: { show: () => at(Passes as never, { onLoad: () => {} }, 18), status: "frame", expected: [["BV3005", "error", "onLoad", 19]] },
  // What a component of the project throws has a stack, and never had a line of its own.
  WrongItself: { show: () => at(Wrong as never, {}, 20), expected: [["BV3001", "error", "component"]] },
  Html: { show: () => at("div", { dangerouslySetInnerHTML: { __html: "<b>x</b>" } }, 8), status: "frame", expected: [["BV3012", "error", "dangerouslySetInnerHTML", 8]] },
  Outputs: { show: using(() => api.interpolate(0.5, [0, 1], ["0px", "10px"] as never)), expected: [["BV3003", "error", "interpolate() to a string"]] },
};
const [keptText, keptAudio] = [at("p", { onLoad: () => {} }, 21), at(Sound as never, {}, 22)];
const Kept = () => {
  const f = useCurrentFrame();
  return h(f % 2 === 0 ? "div" : "section", null, keptText, keptAudio);
};
const Changing = () => h(AbsoluteFill, null, useCurrentFrame());

const size = { width: 64, height: 48, fps: 30, durationInFrames: 3 };
let listed: ReactNode = null;
api.registerRoot(() =>
  h(
    Fragment,
    null,
    Object.entries(cases).map(([id, { show }]) => h(Composition, { key: id, id, component: show, ...size })),
    h(Composition, { id: "GoodFont", component: () => h(Fonts, { file: "good (1).ttf" }), ...size }),
    h(Composition, { id: "BrokenFont", component: () => h(Fonts, { file: "broken.ttf" }), ...size }),
    h(Composition, { id: "Leaves", component: Leaves, ...size }),
    h(Composition, { id: "Kept", component: Kept, ...size }),
    h(Composition, { id: "Changing", component: Changing, ...size }),
    h(Composition, { id: "Twice", component: Changing, ...size }),
    h(Composition, { id: "Twice", component: Changing, ...size }),
    listed,
  ),
);

const brief = (diagnostics: Diagnostic[]) => diagnostics.map(({ code, severity, feature, source }) => (source ? [code, severity, feature, source.line] : [code, severity, feature]));
const textOf = (nodes: { text?: string; children?: object[] }[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
const show = (composition: string, at = 0) => ask(host, { kind: "frame", composition, props: "{}", frame: at });
const replayer = new Replayer();

for (const [id, { status = "failed", text, expected }] of Object.entries(cases)) {
  test(id, async () => {
    // Twice: a failure must not leave anything behind.
    for (let round = 0; round < 2; round++) {
      const result = await show(id);
      assert.equal(result.status, status, JSON.stringify(result));
      assert.deepEqual(brief(result.diagnostics), expected);
      for (const found of result.diagnostics) {
        assert.deepEqual(Object.keys(found), ["code", "severity", "feature", "message", "source", "fix"]);
        assert.ok(found.feature !== "" && found.message !== "");
        assert.ok(JSON.stringify(found).isWellFormed() && found.message.isWellFormed());
      }
      if (result.status === "frame") {
        const tree = replayer.apply(result.bytes).tree();
        if (text !== undefined) assert.equal(textOf(tree), text);
      }
    }
  });
}

test("Audio in a later Sequence is reported from its first frame", async () => {
  for (const at of [0, 1, 2, 1, 0]) {
    const { bytes, diagnostics } = await frame(host, "AudioLate", at);
    assert.deepEqual(brief(diagnostics), at === 0 ? [] : [["BV7001", "error", "Audio", 5]]);
    replayer.apply(bytes);
  }
});

test("an element that is made once keeps its line in later frames and in other places", async () => {
  for (const f of [0, 1, 2, 1, 0]) {
    const { bytes, diagnostics } = await frame(host, "Kept", f);
    assert.deepEqual(brief(diagnostics), [["BV7001", "error", "Audio", 22], ["BV3005", "error", "onLoad", 21]]);
    assert.match(JSON.stringify(replayer.apply(bytes).tree()), /"source":"src\/Root.tsx:21:5"/);
  }
});

test("a timer that is left never fires in a later frame", async () => {
  const seen = async (at: number, props = {}) => {
    const { bytes, diagnostics } = await frame(host, "Leaves", at, props);
    return [textOf(replayer.apply(bytes).tree()), brief(diagnostics)];
  };
  assert.deepEqual(await seen(0), ["on time", [["BV3014", "error", "setTimeout()"]]]);
  // In this frame a timer of its own fires, as it does without frame 0.
  assert.deepEqual(await seen(1), ["late", []]);
  assert.deepEqual(await seen(1, { alone: true }), ["late", []]);
  assert.deepEqual(await seen(0), ["on time", [["BV3014", "error", "setTimeout()"]]]);
});

test("an unfinished frame names what it waits for", async () => {
  const waits: string[][] = [];
  await ask(host, { kind: "frame", composition: "Timers", props: "{}", frame: 1 }, waits);
  assert.ok(waits.length > 0 && waits.every((on) => on.length === 0 || on.includes("timers")), JSON.stringify(waits));
});

test("a font is asked for by URL, and one that fails is an error in every frame that asks for it", async () => {
  for (const at of [0, 1, 0]) assert.deepEqual((await frame(host, "GoodFont", at)).diagnostics, []);
  // From here on, text that sets no font itself could have used the font of an earlier composition.
  const earlier = ["BV4003", "error", "font My Font"];
  for (const at of [0, 1, 0]) assert.deepEqual(brief((await frame(host, "BrokenFont", at)).diagnostics), [["BV4002", "error", "font My Font"], earlier]);
  assert.deepEqual(brief((await frame(host, "Changing", 1)).diagnostics), [earlier, earlier]);
  fontUrls.length = 0;
  const good = await frame(host, "GoodFont", 0);
  assert.deepEqual(fontUrls, ["/public/good%20%281%29.ttf"]);
  assert.deepEqual(good.fonts.map(({ family, weight, url }) => [family, weight, url]), [["My Font", "700", fontUrls[0]]]);
  // Only because of the broken one.
  assert.deepEqual(brief(good.diagnostics), [earlier]);
  assert.match(good.diagnostics[0]!.message, /could not be read in frame 0 of composition "BrokenFont"/);
});

test("a composition or a frame that does not exist", async () => {
  const wrong = async (id: string, at: number) => {
    const { status, diagnostics } = await show(id, at);
    return [status, ...diagnostics.filter(({ code }) => code !== "BV4002").map(({ code, message }) => `${code} ${message}`)];
  };
  assert.deepEqual(await wrong("changing", 0), ["failed", "BV3010 the project has no composition with this id"]);
  assert.deepEqual(await wrong("Changing", 3), ["failed", "BV3010 it has no frame 3"]);
  assert.deepEqual(await wrong("Changing", -1), ["failed", "BV3010 it has no frame -1"]);
  assert.deepEqual(await wrong("Changing", 0.5), ["failed", "BV3010 it has no frame 0.5"]);
  assert.deepEqual(await wrong("Twice", 0), ["failed", "BV3010 more than one composition has this id"]);
  assert.equal((await show("Changing", 2)).status, "frame");
});

test("the list has every composition, and its mistakes", async () => {
  const bad = { component: Changing, ...size, fps: 0, width: 10.5, id: "no spaces", schema: {}, calculateMetadata: () => ({}) };
  listed = h(Fragment, null, h(Composition, { id: "Props", component: Changing, ...size, defaultProps: { a: 1, gone: undefined, list: [1, undefined] } }), at(Composition as never, bad, 9), h(Composition, { id: "Long", component: Changing, ...size, durationInFrames: 4294967297 }), h(Composition, { id: "Longest", component: Changing, ...size, durationInFrames: 4294967296 }), h(Composition, { id: "Lost", component: Changing, ...size, defaultProps: { f: () => 1, m: new Map() } }));
  const result = await ask(host, { kind: "list" });
  assert.equal(result.status, "compositions");
  if (result.status !== "compositions") return;
  assert.equal(result.compositions.length, Object.keys(cases).length + 12);
  const [props, wrong, long, longest, lost] = result.compositions.slice(-5);
  assert.match(long!.diagnostics[0]!.message, /at most 4294967296/);
  assert.deepEqual(longest!.diagnostics, []);
  assert.deepEqual(props, { id: "Props", ...size, defaultProps: { a: 1, list: [1, null] }, diagnostics: [] });
  assert.deepEqual(brief(wrong!.diagnostics).map(([code, severity, , line]) => [code, severity, line]), [
    ["BV3010", "error", 9],
    ["BV3010", "error", 9],
    ["BV3010", "error", 9],
    ["BV3004", "error", 9],
    ["BV3004", "warning", 9],
  ]);
  assert.match(lost!.diagnostics[0]!.message, /defaultProps\.f \(function\), defaultProps\.m \(Map\)/);
  assert.deepEqual(brief(result.diagnostics).filter(([code]) => code !== "BV4002"), [["BV3010", "error", 'composition "Twice"']]);
});

test("delayRender() and continueRender() as observed", () => {
  const { trees } = JSON.parse(readFileSync(join(import.meta.dirname, "observed-development.json"), "utf8")) as { trees: [number, number, { text: string }][][] };
  const seen = JSON.parse(trees.flat().find(([, , { text }]) => typeof text === "string" && text.startsWith('{"type"'))![2].text) as Record<string, unknown>;
  const attempt = (run: () => unknown) => {
    try {
      return run() ?? "#undefined";
    } catch {
      return "throws";
    }
  };
  const handle = delayRender("one");
  const ours = { type: typeof handle, release: attempt(() => continueRender(handle)), again: attempt(() => continueRender(handle)), unknown: attempt(() => continueRender(12345)), missing: attempt(() => continueRender(undefined as never)), text: attempt(() => continueRender("x" as never)) };
  assert.deepEqual(ours, Object.fromEntries(Object.entries(seen).map(([key, value]) => [key, typeof value === "object" ? "throws" : value])));
});
