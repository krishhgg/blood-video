// A project whose host lets the time follow the video. The clock alone is in video-time.test.ts.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import type { Diagnostic } from "../src/problem.ts";
import { ask, type Host, Replayer, type ReplayedNode } from "./engine-host.ts";

const scriptOf = async (body: string): Promise<string> => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from "react";
      import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
      let Around = ({ children }) => children;
      ${body}
      const Root = () => h(Around, null, Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 20000 })));
      if (typeof later === "undefined") registerRoot(Root); else setTimeout(() => registerRoot(Root), 0);
    `);
    return await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
const SCENES = await scriptOf(`
  let ticks = 0;
  /** The root takes random numbers too, and starts a timer that it never stops. */
  let roots = 0;
  Around = ({ children }) => { const [one] = useState(() => Math.random()); useEffect(() => { setInterval(() => roots++, 100); }, []); return children; };
  setInterval(() => ticks++, 100);
  const loadedAt = Date.now();
  const scenes = {
    /** Everything at once. The state grows. */
    Clock: () => {
      const frame = useCurrentFrame();
      const [every, setEvery] = useState(0);
      const [late, setLate] = useState("not yet");
      const [drawn, setDrawn] = useState([0, 0]);
      const [first] = useState(() => Math.random());
      const renders = useRef(0);
      useEffect(() => { const id = setInterval(() => setEvery((n) => n + 1), 100); return () => clearInterval(id); }, []);
      useEffect(() => { const id = setTimeout(setLate, 500, "now"); return () => clearTimeout(id); }, []);
      useEffect(() => {
        let id, calls = 0;
        const loop = (time) => { setDrawn([++calls, time]); id = requestAnimationFrame(loop); };
        id = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(id);
      }, []);
      useEffect(() => { renders.current++; }, [frame]);
      return h("p", null, JSON.stringify({ frame, every, late, drawn, first, before: renders.current, now: performance.now(), date: new Date().toISOString(), loadedAt }));
    },
    Random: () => { useCurrentFrame(); return h("p", null, [Math.random(), Math.random(), crypto.randomUUID()].join(" ")); },
    Counter: () => { const [n, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), 50); return () => clearInterval(id); }, []); return h("p", null, n); },
    Module: () => h("p", null, useCurrentFrame() + " " + ticks),
    Roots: () => h("p", null, useCurrentFrame() + " " + roots),
    /** Two problems on the way. The project catches both. */
    Caught: () => { const frame = useCurrentFrame(); try { if (frame === 2) (1).toLocaleString("de"); if (frame === 5) "a".localeCompare("b", "de"); } catch {} return h("p", null, frame); },
    /** A wait takes no time of the video. */
    Holds: () => {
      const [text, setText] = useState("waiting");
      const [handle] = useState(() => delayRender("data"));
      useEffect(() => { setTimeout(() => { setText("at " + performance.now()); continueRender(handle); }, 400); }, []);
      return h("p", null, text);
    },
    Promised: () => { const [n, set] = useState(0); useEffect(() => { (async () => { for (;;) { await new Promise((done) => setTimeout(done, 100)); set((n) => n + 1); } })(); }, []); return h("p", null, n); },
    Throws: () => { useEffect(() => { setTimeout(() => { throw new Error("from a timer"); }, 100); }, []); return h("p", null, useCurrentFrame()); },
    Endless: () => { useEffect(() => { const again = () => { for (let i = 0; i < 3000; i++) setTimeout(() => {}, 0); setTimeout(again, 0); }; again(); }, []); return h("p", null, "x"); },
    Plain: () => h("p", null, useCurrentFrame()),
  };
`);

const errors = (found: readonly Diagnostic[]) => found.filter(({ severity }) => severity === "error").map(({ code }) => code);
const FOLLOWS = `globalThis.bloodVideo = { time: "video" };\n`;
async function engines(t: TestContext) {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  return [["V8", bareRealm()], ["QuickJS", quickjs]] as const;
}
const open = async (script = SCENES, realm = bareRealm()): Promise<Host> => load(realm, FOLLOWS + script);
const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
/** Shows frames of one runtime. A picture is its whole tree, and not the changes. */
function viewer(host: Host, props = "{}") {
  const replayer = new Replayer();
  return async (composition: string, frame: number) => {
    const result = await ask(host, { kind: "frame", composition, props, frame });
    const tree = result.status === "frame" ? replayer.apply(result.bytes).tree() : null;
    return { status: result.status, tree, text: tree && tree.map(textOf).join(""), diagnostics: "diagnostics" in result ? result.diagnostics : [] };
  };
}

test("clocks, timers and animation frames all say n / fps", async (t) => {
  for (const [engine, realm] of await engines(t)) {
    const show = viewer(await load(realm, FOLLOWS + SCENES));
    const seen = async (frame: number) => JSON.parse((await show("Clock", frame)).text!) as Record<string, unknown>;
    const start = await seen(0);
    assert.deepEqual([start["every"], start["late"], start["now"], start["date"], start["loadedAt"]], [0, "not yet", 0, "2026-01-01T00:00:00.000Z", 1_767_225_600_000], engine);
    assert.deepEqual(start["drawn"], [1, 0], engine);
    const at14 = await seen(14);
    assert.deepEqual([at14["late"], at14["every"]], ["not yet", 4], engine);
    const at15 = await seen(15);
    assert.deepEqual([at15["late"], at15["every"], at15["now"], at15["drawn"]], ["now", 5, 500, [31, 500]], engine);
    const at60 = await seen(60);
    assert.deepEqual([at60["every"], at60["now"], at60["date"], at60["drawn"], at60["first"]], [20, 2000, "2026-01-01T00:00:02.000Z", [121, 2000], start["first"]], engine);
  }
});

test("a frame is the same, whichever frames were asked for before it", async (t) => {
  for (const scene of ["Clock", "Random", "Counter", "Module", "Roots", "Caught", "Holds", "Promised", "Plain"]) {
    const every = viewer(await open());
    const pictures = [];
    for (let frame = 0; frame < 32; frame++) pictures.push(await every(scene, frame));
    assert.ok(pictures.every(({ status }) => status === "frame"), scene);
    // Each worker of 4 has every fourth frame.
    for (const [engine, realm] of await engines(t)) {
      const fourth = viewer(await load(realm, FOLLOWS + SCENES));
      for (let frame = 3; frame < 32; frame += 4) assert.deepEqual(await fourth(scene, frame), pictures[frame], `${engine}: ${scene} ${frame}`);
    }
    for (const frame of [0, 1, 17, 31]) assert.deepEqual(await viewer(await open())(scene, frame), pictures[frame], `${scene} ${frame} alone`);
  }
  // What was caught in a frame that nobody asked for.
  const { diagnostics } = await viewer(await open())("Caught", 9);
  assert.deepEqual(diagnostics.filter(({ code }) => code === "BV3007").map(({ feature }) => feature.replace(' for "de"', "")), ["Number.toLocaleString()", "String.localeCompare()"]);
});

/** `Four` holds each frame until the fourth animation frame. In `Loop` another one never stops. */
const HELD = `const four = (use) => () => {
    const frame = useCurrentFrame();
    const [text, setText] = useState("nothing");
    use(() => {
      const handle = delayRender("four of them");
      const times = [];
      const next = (time) => { times.push([time, performance.now(), Date.now() % 1000000].map((n) => Math.round(n * 10) / 10)); if (times.length < 4) return requestAnimationFrame(next); setText(JSON.stringify(times)); continueRender(handle); };
      requestAnimationFrame(next);
    }, [frame]);
    return h("p", null, text);
  };
  const loop = (hold) => () => {
    const frame = useCurrentFrame();
    const [calls, setCalls] = useState([0, 0]);
    useEffect(() => { let id; const next = (time) => { setCalls(([n]) => [n + 1, Math.round(time)]); id = requestAnimationFrame(next); }; id = requestAnimationFrame(next); return () => cancelAnimationFrame(id); }, []);
    useLayoutEffect(() => { if (frame === 2) hold(delayRender("the data")); }, [frame]);
    return h("p", null, calls.join(" at "));
  };
  const scenes = {
    Four: four(useEffect), FourInLayout: four(useLayoutEffect),
    Loop: loop((handle) => setTimeout(() => continueRender(handle), 200)), Never: loop(() => {}),
    Cancels: () => { const [text, setText] = useState(""); useEffect(() => {
      const handle = delayRender("x"); let other;
      requestAnimationFrame(() => { cancelAnimationFrame(other); setTimeout(() => { setText((t) => t + "timer "); continueRender(handle); }, 20); requestAnimationFrame(() => setText((t) => t + "next ")); });
      other = requestAnimationFrame(() => setText("wrong")); }, []); return h("p", null, text); },
  };`;

test("animation frames come one after the other while delayRender() holds a frame", async (t) => {
  const script = await scriptOf(HELD);
  for (const [engine, realm] of await engines(t)) {
    const show = viewer(await load(realm, FOLLOWS + script));
    for (const [frame, now] of [[0, 0], [3, 100]] as const) {
      const times = [0, 16.7, 33.3, 50].map((n) => [n + now, n + now, Math.floor(600_000 + n + now)]);
      for (const scene of ["Four", "FourInLayout"]) assert.deepEqual(JSON.parse((await viewer(await open(script))(scene, frame)).text!), times, `${engine} ${scene} ${frame}`);
    }
    assert.equal((await show("Cancels", 0)).text, "next timer ", engine);
  }
});

test("a loop of animation frames goes on in the wait, and never makes it endless", async () => {
  const script = await scriptOf(HELD);
  const show = viewer(await open(script));
  // Two for each frame of the video. The wait has those at 67, 83 … and 250 ms, and its first one belongs to the frame.
  const texts = ["1 at 0", "3 at 33", "16 at 250", "18 at 100", "20 at 133"];
  for (const [frame, text] of texts.entries()) assert.equal((await show("Loop", frame)).text, text);
  const { status, diagnostics } = await viewer(await open(script))("Never", 2);
  assert.deepEqual([status, errors(diagnostics)], ["failed", ["BV3009"]]);
  assert.match(diagnostics.map(({ feature }) => feature).join(), /the data/);
});

test("with 1, 4 and 8 workers, frames that wait for animation frames are the same", async () => {
  const script = await scriptOf(HELD);
  for (const scene of ["Four", "Loop"]) {
    const alone = viewer(await open(script));
    const pictures = [];
    for (let frame = 0; frame < 16; frame++) pictures.push(await alone(scene, frame));
    for (const workers of [4, 8]) {
      const shows = await Promise.all(Array.from({ length: workers }, async () => viewer(await open(script))));
      for (let frame = 0; frame < 16; frame++) assert.deepEqual(await shows[frame % workers]!(scene, frame), pictures[frame], `${workers}: ${scene} ${frame}`);
    }
  }
});

test("the list of compositions changes nothing in the frames", async () => {
  for (const scene of ["Clock", "Random", "Module", "Roots"]) {
    const host = await open();
    assert.equal((await ask(host, { kind: "list" })).status, "compositions");
    assert.deepEqual(await viewer(host)(scene, 20), await viewer(await open())(scene, 20), scene);
  }
});

test("timers of the module, promises and waiting", async () => {
  const text = async (scene: string, frame: number) => (await viewer(await open())(scene, frame)).text;
  assert.equal(await text("Module", 30), "30 9"); // The one at 1000 ms runs after the frame was rendered, and does not change any state of React.
  assert.equal(await text("Promised", 30), "10");
  assert.equal(await text("Holds", 0), "at 400"); // The code that the frame waited for sees that time has passed.
  assert.equal(await text("Counter", 30), "20");
});

test("random numbers differ between calls and are the same in every render", async () => {
  const numbers = (await viewer(await open())("Random", 5)).text!;
  assert.equal(new Set(numbers.split(" ")).size, 3);
  assert.equal((await viewer(await open())("Random", 5)).text, numbers);
  assert.notEqual((await viewer(await open())("Random", 6)).text, numbers);
});

test("a notice names the first call for the time, for a date and for a random number, and none is an error", async () => {
  const { diagnostics } = await viewer(await open())("Clock", 40);
  assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV3033", "warning", "setInterval()"], ["BV3033", "warning", "Date.now()"], ["BV3034", "warning", "Math.random()"]]);
  const own = async (body: string) => (await viewer(await open(await scriptOf(`const scenes = { One: () => { ${body}; return null; } };`)))("One", 0)).diagnostics.map(({ code, feature }) => `${code} ${feature}`);
  assert.deepEqual(await own("new Date(); performance.now(); Date.now()"), ["BV3033 new Date()"]);
  assert.deepEqual(await own("try { crypto.randomUUID(); } catch {}"), ["BV3034 crypto.randomUUID()"]);
  assert.deepEqual(await own("useCurrentFrame(); new Date(0)"), []);
});

test("going back, or on after an error, needs a new runtime", async () => {
  const show = viewer(await open());
  await show("Counter", 5);
  await assert.rejects(show("Counter", 5), /Load the bundle again/);
  await assert.rejects(show("Counter", 2), /Load the bundle again/);
  assert.equal((await show("Counter", 6)).text, "4");
  const failing = viewer(await open());
  assert.equal((await failing("Throws", 2)).status, "frame");
  const failed = await failing("Throws", 9);
  assert.equal(failed.status, "failed");
  assert.match(JSON.stringify(failed.diagnostics), /from a timer/);
  await assert.rejects(failing("Throws", 10), /An earlier frame has failed/);
});

test("a frame that never comes to rest, and a video that is too long, are errors", async () => {
  const endless = await viewer(await open())("Endless", 3);
  assert.deepEqual([endless.status, endless.diagnostics.at(-1)!.code], ["failed", "BV3009"]);
  const long = await viewer(await open())("Plain", 18_000);
  assert.deepEqual([long.status, long.diagnostics.at(-1)!.code], ["failed", "BV3035"]);
  assert.match(long.diagnostics.at(-1)!.message, /only for the first 18000/);
});

test("a host can ask whether a project uses the time, without a change to anything else", async () => {
  const script = await scriptOf(`
    const scenes = {
      Plain: () => h("p", null, useCurrentFrame()), Clock: () => h("p", null, Date.now()), Caught: () => { try { Math.random(); } catch {} return null; },
      Timer: () => { useEffect(() => { setTimeout(() => {}, 5); }, []); return null; }, Looks: () => h("p", null, typeof requestAnimationFrame), Calls: () => { try { requestAnimationFrame(() => {}); } catch {} return null; },
      Late: () => { if (useCurrentFrame() === 2) performance.now(); return null; }, OwnDate: () => h("p", null, new Date(5).getTime()),
    };`);
  const seen = async (scene: string, frame: number, before: string) => {
    const realm = bareRealm();
    const host = await load(realm, `globalThis.asked = 0;\n${before}\n${script}`);
    const { status, text } = await viewer(host)(scene, frame);
    return { status, text, asked: realm.run("asked") };
  };
  const ASKS = `globalThis.bloodVideo = { time: "asks", usesTime: () => void asked++ };`;
  const asked = async (scene: string, frame = 0) => (await seen(scene, frame, ASKS)).asked;
  assert.deepEqual([await asked("Plain"), await asked("OwnDate"), await asked("Late", 1)], ["0", "0", "0"]);
  assert.deepEqual([await asked("Clock"), await asked("Caught"), await asked("Timer"), await asked("Looks"), await asked("Calls"), await asked("Late", 2)], ["1", "1", "1", "1", "1", "1"]);
  for (const scene of ["Plain", "Clock", "Caught", "Timer", "Looks"]) {
    const { asked: _, ...without } = await seen(scene, 0, "");
    const { asked: __, ...withIt } = await seen(scene, 0, ASKS);
    assert.deepEqual(withIt, without, scene);
  }
  assert.equal((await seen("Looks", 0, ASKS)).text, "undefined");
  assert.equal((await seen("Looks", 0, `globalThis.bloodVideo = { time: "video", usesTime: () => void asked++ };`)).text, "function");
});

test("without the host's word, the time is an error as before", async () => {
  const host = await load(bareRealm(), await scriptOf(`const scenes = { Now: () => h("p", null, Date.now()), Random: () => h("p", null, Math.random()) };`));
  for (const scene of ["Now", "Random"]) assert.equal((await viewer(host)(scene, 0)).status, "failed", scene);
});

test("what a frame waits for sees time pass, and the video does not", async () => {
  const script = await scriptOf(`
    const debounce = (run, wait) => { let last, id; const look = () => { const left = wait - (Date.now() - last); if (left > 0) id = setTimeout(look, left); else run(); }; return () => { last = Date.now(); id ??= setTimeout(look, wait); }; };
    const Held = (work) => () => {
      const [n, setN] = useState(0);
      const [open, setOpen] = useState(true);
      const [handle] = useState(() => delayRender("work"));
      useCurrentFrame();
      useEffect(() => work(() => { setOpen(false); continueRender(handle); }, setN), []);
      return h("p", null, [open ? "open" : "done", n, performance.now()].join(" "));
    };
    const scenes = {
      Repeats: Held((done, setN) => { const f = () => { setN((n) => n + 1); setTimeout(f, 100); }; setTimeout(f, 100); setTimeout(done, 450); }),
      Interval: Held((done, setN) => { setInterval(() => setN((n) => n + 1), 100); setTimeout(done, 450); }),
      Debounce: Held((done) => { const call = debounce(done, 50); call(); setTimeout(call, 30); }),
      Looks: Held((done) => { (async () => { const start = Date.now(); while (Date.now() - start < 500) await new Promise((next) => setTimeout(next, 50)); done(); })(); }),
      Never: Held((done, setN) => { setInterval(() => setN((n) => n + 1), 100); }),
    };`);
  const at = async (scene: string, ...frames: number[]) => {
    const show = viewer(await open(script));
    const texts = [];
    for (const frame of frames) texts.push((await show(scene, frame)).text);
    return texts;
  };
  // Four calls in the wait. The next one was half way there, so it comes 50 ms later, and then one every 100 ms.
  assert.deepEqual(await at("Repeats", 0, 1, 2, 30), ["done 4 0", "done 4 33.333333333333336", "done 5 66.66666666666667", "done 14 1000"]);
  assert.deepEqual(await at("Interval", 0, 1, 2, 30), ["done 4 0", "done 4 33.333333333333336", "done 5 66.66666666666667", "done 14 1000"]);
  assert.deepEqual(await at("Debounce", 0, 30), ["done 0 0", "done 0 1000"]);
  assert.deepEqual(await at("Looks", 0, 30), ["done 0 0", "done 0 1000"]);
  const never = await viewer(await open(script))("Never", 0);
  assert.deepEqual([never.status, never.diagnostics.at(-1)!.code], ["failed", "BV3009"]);
});

test("timers from loading run early only if loading waits for them", async () => {
  const scenes = 'const scenes = { One: () => h("p", null, value + " " + useCurrentFrame()) };';
  const one = async (body: string, frame: number) => (await viewer(await open(await scriptOf(`let value = "empty"; ${body} ${scenes}`)))("One", frame)).text;
  assert.deepEqual([await one('setTimeout(() => { value = "there"; }, 50);', 0), await one('setTimeout(() => { value = "there"; }, 50);', 2)], ["empty 0", "there 2"]);
  assert.equal(await one('const top = delayRender("data"); setTimeout(() => { value = "there"; continueRender(top); }, 50);', 0), "there 0");
  assert.equal(await one("const later = true;", 0), "empty 0");
});

test("a composition without a frame rate, or with a very low one, does not run for ever", async () => {
  const with30 = await scriptOf(`const scenes = { One: () => { useEffect(() => { setInterval(() => {}, 1e9); }, []); return h("p", null, useCurrentFrame()); } };`);
  assert.equal(with30.split("fps: 30").length, 2);
  const script = (fps: string) => with30.replace("fps: 30", `fps: ${fps}`);
  for (const fps of ["0", "NaN", "undefined", "-1", "Infinity"]) {
    const [first, later] = [await viewer(await open(script(fps)))("One", 0), await viewer(await open(script(fps)))("One", 1)];
    assert.deepEqual(later.diagnostics.map(({ code }) => code), ["BV3010"], fps);
    assert.deepEqual(later.diagnostics, first.diagnostics, fps);
  }
  assert.equal((await viewer(await open(script("1e-10")))("One", 0)).text, "0");
  assert.equal((await viewer(await open(script("0.01")))("One", 2)).text, "2");
  const lowest = await viewer(await open(script("1e-10")))("One", 1);
  assert.deepEqual([lowest.status, lowest.diagnostics.at(-1)!.code], ["failed", "BV3009"]); // Ten thousand calls of the timer in one frame.
});

test("a package that gives each style rule only once in a run leaves its error in all later frames", async () => {
  const script = await scriptOf(`
    const given = new Set();
    const styled = (rule) => () => { const isNew = !given.has(rule); given.add(rule); const frame = useCurrentFrame(); return h("div", null, isNew && h("style", { dangerouslySetInnerHTML: { __html: rule } }), h("p", { className: "a" }, frame)); };
    const scenes = { Once: styled(".a { color: red }"), Never: () => h("p", { className: "a" }, useCurrentFrame()) };
  `);
  const show = await viewer(await open(script));
  // Either the text of a <style> is an error, or the renderer gets it. In both cases the later frames say what the first one said.
  const given = await show("Once", 0);
  const said = errors(given.diagnostics);
  assert.deepEqual([said, given.text], given.text!.includes("color") ? [[], ".a { color: red }0"] : [["BV3012"], "0"]);
  for (const frame of [1, 2]) assert.deepEqual(errors((await show("Once", frame)).diagnostics), said, `frame ${frame}`);
  // Also if nobody has asked for the frame that had the rule.
  assert.deepEqual(errors((await viewer(await open(script))("Once", 3)).diagnostics), said);
  assert.deepEqual(errors((await viewer(await open(script))("Never", 3)).diagnostics), []);
});

test("a component that the frame does not render again keeps its time, and one that asks for the frame is right", async () => {
  const script = await scriptOf(`const Now = () => h("i", null, new Date().toISOString().slice(17, 19)); const scenes = { Alone: () => h(Now), Asks: () => { useCurrentFrame(); return h(Now); } };`);
  const alone = await viewer(await open(script))("Alone", 60);
  assert.equal(alone.text, "00");
  assert.match(alone.diagnostics[0]!.fix, /call useCurrentFrame\(\)/);
  assert.equal((await viewer(await open(script))("Asks", 60)).text, "02");
});

test("motion draws nothing wrong without an error", async () => {
  const packages = await bundled(join(import.meta.dirname, "fixtures/packages/src/index.tsx"));
  for (const scene of ["UseSpring", "UseTime", "SetValue", "Animate"]) assert.ok(errors((await viewer(await open(packages))(scene, 20)).diagnostics).includes("BV3008"), scene);
  const debounced = await viewer(await open(packages))("Debounce", 0);
  assert.equal(debounced.text, String(1_767_225_600_050));

  // Each way of writing is as without the switch, or an error.
  const motion = await bundled(join(import.meta.dirname, "fixtures/motion/src/index.tsx"));
  const listed = await ask(await load(bareRealm(), motion), { kind: "list" });
  assert.equal(listed.status, "compositions");
  const right: string[] = [];
  // These stand still and would be right. With a window, motion starts its clock for them too, and reading the time in motion is an error.
  const STANDING = [
    "late opacity", "late, but shown only then", "late, with equal values", "late, and read anew", "late, and read anew in svg",
    "late, and read anew in path", "late handlers", "rendered again without a wait", "late, without a prototype", "layoutId",
  ];
  const stopped: string[] = [];
  const fast = await load(bareRealm(), motion); // Its frames do not depend on each other.
  const before: string[] = [];
  const replayer = new Replayer();
  const one = async (name: string) => {
    const result = await ask(fast, { kind: "frame", composition: listed.compositions.find(({ defaultProps }) => (defaultProps as { name: string }).name === name)!.id, props: JSON.stringify({ name }), frame: 20 });
    return { tree: result.status === "frame" ? replayer.apply(result.bytes).tree() : null, diagnostics: result.diagnostics };
  };
  for (const { id, defaultProps } of listed.compositions) {
    const { name } = defaultProps as { name: string };
    const props = JSON.stringify({ name });
    const [without, withIt] = [await one(name), await viewer(await open(motion), props)(id, 20)];
    if (errors(without.diagnostics).length === 0) before.push(name);
    if (STANDING.includes(name) && errors(withIt.diagnostics).join() === "BV3008") stopped.push(name);
    if (errors(withIt.diagnostics).length > 0) continue;
    right.push(name);
    assert.deepEqual([withIt.tree, errors(without.diagnostics)], [without.tree, []], name);
  }
  // The other 24 change with the frame. A component that stays may miss that, so they are errors.
  assert.deepEqual([before.length, stopped, right], [36, STANDING, ["late in isStatic", "animate in isStatic"]]);

  const keyed = await viewer(await open(packages))("MotionKeyed", 20);
  assert.deepEqual(errors(keyed.diagnostics), ["BV3008"]); // For the same reason as STANDING. It would be right too.
  const plain = await viewer(await open(packages))("MotionStyle", 20);
  assert.deepEqual(errors(plain.diagnostics), ["BV3008"]); // This one would be wrong without an error.
});

test("without the host's word, a timer that throws in a waiting frame ends it before any promise job runs", async () => {
  const script = await scriptOf(`const scenes = { One: () => { useState(() => delayRender("x")); useEffect(() => { setTimeout(() => { Promise.resolve().then(() => { try { Math.random(); } catch {} }); throw new Error("from the timer"); }, 5); }, []); return null; } };`);
  const { status, diagnostics } = await viewer(await load(bareRealm(), script))("One", 0);
  assert.deepEqual([status, diagnostics.map(({ code }) => code)], ["failed", ["BV3001"]]);
});

test("promise jobs run after each animation frame callback, and React's work after the last", async () => {
  const script = await scriptOf(`const scenes = { One: () => {
    const [n, setN] = useState(0);
    const renders = useRef(0), seen = useRef([]);
    renders.current++;
    useEffect(() => {
      for (const name of ["a", "b"]) requestAnimationFrame(() => { seen.current.push(name); setN((n) => n + 1); Promise.resolve().then(() => seen.current.push(name + "'")); });
    }, []);
    useCurrentFrame();
    return h("p", null, [n, renders.current, ...seen.current].join(" "));
  } };`);
  assert.equal((await viewer(await open(script))("One", 0)).text, "2 2 a a' b b'");
});

test("every frame hears resize, whichever frames were asked for, and what timers do is no fault of the listener", async (t) => {
  const script = await scriptOf(`
    let heard = 0;
    const useResize = (run) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
    const useTicks = () => { const [n, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), 10); return () => clearInterval(id); }, []); return n; };
    const scenes = {
      Same: () => { const [width, setWidth] = useState(0); useResize(() => { heard++; setWidth(window.innerWidth); }); return h("p", null, [useCurrentFrame(), width, useTicks()].join(" ")); },
      /** Twice for each frame. That it is in the picture is an error. */
      Heard: () => { useResize(() => heard++); return h("p", null, useCurrentFrame() === 6 ? "heard " + heard : ""); },
      Counts: () => { const [n, set] = useState(0); useResize(() => set((n) => n + 1)); return h("p", null, useCurrentFrame() + " " + n); },
    };`);
  for (const [engine, realm] of await engines(t)) {
    const alone = await viewer(await load(realm, FOLLOWS + script))("Same", 6);
    assert.deepEqual([alone.text, errors(alone.diagnostics)], ["6 6 20", []], engine);
  }
  for (const scene of ["Same", "Counts"]) {
    const each = viewer(await open(script));
    let last;
    for (let frame = 0; frame <= 6; frame++) last = await each(scene, frame);
    assert.deepEqual(last, await viewer(await open(script))(scene, 6), scene);
    assert.deepEqual(errors(last!.diagnostics), scene === "Same" ? [] : ["BV3008"]);
  }
  const heard = await viewer(await open(script))("Heard", 6);
  assert.deepEqual([heard.text, errors(heard.diagnostics)], ["heard 14", ["BV3008"]]);
});
