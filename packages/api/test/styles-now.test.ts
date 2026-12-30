// StylesNow: the moment in a frame at which a browser computes the styles of new elements, so that a later change fades.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";

const FOLLOWS = `globalThis.bloodVideo = { time: "video" };\n`;
let script = "";
before(async () => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { Component, createElement as h, Suspense, use, useEffect, useLayoutEffect, useRef, useState } from "react";
      import { flushSync } from "react-dom";
      import { Composition, registerRoot, useCurrentFrame } from "remotion";
      const Fade = ({ hook }) => {
        const [opacity, set] = useState(0);
        const [, setOther] = useState(0);
        const ref = useRef(null);
        const [when, how] = hook.split(" ");
        const change = () => (how === "state" ? set(1) : void (ref.current.style.opacity = "1"));
        useLayoutEffect(() => {
          if (when === "layout") change();
          if (when === "pulled") setOther(1);
          if (when === "timer") setTimeout(change, 0);
        }, []);
        useEffect(() => { if (when === "effect" || when === "pulled") change(); }, []);
        return h("p", { ref, style: how === "state" ? { opacity } : { opacity: "0" } });
      };
      const Jobs = () => {
        const frame = useCurrentFrame(), ref = useRef(null), said = useRef([]);
        useLayoutEffect(() => { said.current = ["layout"]; queueMicrotask(() => { said.current.push("job"); ref.current.style.opacity = "1"; }); }, [frame]);
        useEffect(() => { said.current.push("effect"); const all = said.current; Promise.resolve().then(() => ref.current.setAttribute("title", all.join(" "))); }, [frame]);
        return h("p", { ref, style: { opacity: "0" } });
      };
      const Later = ({ children }) => (useCurrentFrame() >= 2 ? children : null);
      /** A timer between two frames puts it into the page, and React has to do it at once. */
      const Sync = ({ children }) => {
        const [on, set] = useState(false);
        useEffect(() => { const id = setTimeout(() => flushSync(() => set(true)), 50); return () => clearTimeout(id); }, []);
        return on ? children : null;
      };
      const Inner = () => { const [on, set] = useState(false); useEffect(() => set(true), []); return h("main", null, on && h(Fade, { hook: "effect state" })); };
      const Known = () => { const frame = useCurrentFrame(); const [o, set] = useState(0); useEffect(() => set(frame), [frame]); return h("p", { style: { opacity: o } }); };
      const Moved = () => { const list = useCurrentFrame() % 2 ? ["a", "b"] : ["b", "a"]; return h("main", null, list.map((key) => h("p", { key }, key))); };
      /** In frame 2 React moves "a" and "b" behind "c". The one that fades is "a" or what is in it. */
      const Reordered = ({ kind }) => {
        const isAfter = useCurrentFrame() >= 2, ref = useRef(null);
        const [on, set] = useState(false);
        useEffect(() => { if (isAfter && kind !== "alone") set(true); }, [isAfter]);
        const box = h("p", { key: "a", id: "a", style: { opacity: on ? 1 : isAfter && kind !== "only" ? 0 : 0.5 } });
        const first = kind === "parent" ? h("div", { key: "a", id: "parent" }, box) : box;
        const others = ["b", "c"].map((key) => h("p", { key, id: key }));
        return h("main", null, isAfter ? [others[1], first, others[0]] : [first, ...others]);
      };
      /** There and back in two commits of one frame. */
      const Back = () => { const frame = useCurrentFrame(); const [turned, set] = useState(false); useLayoutEffect(() => set(frame === 2), [frame]); useLayoutEffect(() => { if (turned) set(false); }, [turned]); return h("main", null, (turned ? ["b", "a"] : ["a", "b"]).map((key) => h("p", { key, id: key }))); };
      /** Seven names in another order in each frame, and one or two of them are missing. */
      const Shuffled = () => {
        const frame = useCurrentFrame();
        const list = [..."abcdefg"].map((id, i) => [id, (Math.imul(frame * 7 + i + 1, 2654435761) >>> 8) % 1009]).filter(([, n]) => n % 5 > 0).sort((one, other) => one[1] - other[1]).map(([id]) => id);
        return h("main", { title: list.join(" ") }, list.map((id) => h("p", { key: id, id })));
      };
      const Text = () => { const [text, set] = useState("a"); useEffect(() => set("b"), []); return text; };
      const Texts = () => h(Later, null, h(Text));
      const Heavy = () => { const [o, set] = useState(0); useEffect(() => set(1), []); return h("main", { style: { opacity: o } }, Array.from({ length: 3000 }, (_, i) => h("p", { key: i }, h("i", null, i)))); };
      class Boundary extends Component { state = { said: "" }; static getDerivedStateFromError = (error) => ({ said: error.message }); render() { return this.state.said || this.props.children; } }
      const Throws = ({ at }) => { if (at === "render") throw new Error("in render"); useLayoutEffect(() => { if (at === "layout") throw new Error("in layout"); }, []); useEffect(() => { if (at === "effect") throw new Error("in effect"); }, []); return h("p"); };
      const loaded = Promise.resolve().then(() => "loaded");
      const Waits = () => h("p", null, use(loaded));
      const scenes = {};
      for (const kind of ["alone", "effect", "only", "parent"]) scenes["Moved-" + kind] = () => h(Reordered, { kind });
      for (const hook of ["effect state", "effect ref", "layout state", "layout ref", "pulled state", "pulled ref", "timer state", "timer ref"]) {
        const name = hook.replace(" ", "-");
        scenes[name] = () => h(Fade, { hook });
        scenes[name + "-later"] = () => h(Later, null, h(Fade, { hook }));
        scenes[name + "-sync"] = () => h(Sync, null, h(Fade, { hook }));
      }
      Object.assign(scenes, { Jobs, Inner, Known, Moved, Back, Shuffled, Text: Texts, Heavy, Still: () => h("p", { style: { opacity: useCurrentFrame() / 10 } }), Suspended: () => h(Suspense, { fallback: "waits" }, h(Waits)) });
      for (const at of ["render", "layout", "effect"]) {
        scenes["throws-" + at] = () => h(Throws, { at });
        scenes["catches-" + at] = () => h(Boundary, null, h(Throws, { at }));
      }
      registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 61 })));
    `);
    script = await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
/** Frames 0 to `last` of one runtime, or only the last one. */
async function frames(composition: string, last: number, host = FOLLOWS, first = 0) {
  const loaded = await load(bareRealm(), host + script);
  const replayer = new Replayer();
  const all = [];
  for (let frame = first; frame <= last; frame++) {
    const result = await ask(loaded, { kind: "frame", composition, props: "{}", frame });
    if (result.status === "frame") replayer.apply(result.bytes);
    all.push({ ...result, tree: result.status === "frame" ? replayer.tree() : null, ops: result.status === "frame" ? replayer.ops : [], moves: result.status === "frame" ? replayer.moves : [], moments: result.status === "frame" ? replayer.moments : [] });
  }
  return all;
}
const opacity = (tree: ReplayedNode[] | undefined | null): string | undefined => new Map(tree?.[0]?.style).get("opacity") ?? (tree?.[0]?.children?.[0] && opacity(tree[0].children));

// How often the transition ran in Chrome 161.0.8219.4 on Linux arm64, by its own clock, of 20 pages each: after root.render() at once and
// later, and in a flushSync() later. Where it is a race there, it always runs here.
const RAN: Record<string, readonly [atOnce: number, later: number, sync: number]> = {
  "effect-state": [20, 10, 20],
  "effect-ref": [20, 13, 0],
  "pulled-state": [0, 0, 0],
  "pulled-ref": [0, 0, 0],
  "timer-state": [20, 10, 20],
  "timer-ref": [20, 13, 20],
  "layout-state": [0, 0, 0],
  "layout-ref": [0, 0, 0],
};
test("a new element that changes after React's work at once has the styles of before in the message, as in Chrome", async () => {
  for (const [scene, ran] of Object.entries(RAN)) {
    for (const [at, [ending, frame]] of ([["", 0], ["-later", 2], ["-sync", 2]] as const).entries()) {
      const name = scene + ending;
      const made = (await frames(name, frame + 1)).slice(frame);
      assert.deepEqual(made[0]!.moments.map(opacity), ran[at]! > 0 ? ["0"] : [], name);
      assert.equal(opacity(made[0]!.tree), "1", name);
      assert.deepEqual(made[1]!.ops, [], `${name}: nothing is left for the next frame`);
    }
  }
});

test("promise jobs of useLayoutEffect() run before useEffect(), and what they change comes before the moment", async () => {
  // As in a plain page with createRoot(). A page also does its promise jobs before it computes any style.
  const all = await frames("Jobs", 2);
  assert.deepEqual(all.map(({ tree }) => tree![0]!.attributes), Array(3).fill([["title", "layout job effect"]]));
  assert.deepEqual(all[0]!.moments.map((tree) => [opacity(tree), tree[0]!.attributes]), [["1", []]]);
});

test("each commit with a new element has its own moment, if something changes after it", async () => {
  const [first] = await frames("Inner", 0);
  // Before the inner element is there, and before it changes.
  assert.deepEqual(first!.moments.map((tree) => [tree[0]!.children!.length, opacity(tree)]), [[0, undefined], [1, "0"]]);
});

const idOf = (node: ReplayedNode) => ("tag" in node ? new Map(node.attributes as [string, string][]).get("id") : undefined);
test("a moved element counts as new, as in Chrome, and the message names the ones that React has moved", async () => {
  // How often the transition ran in Chrome, of 40 pages: an ordinary update and a flushSync().
  for (const [scene, ran, before] of [["alone", 0, "0.5"], ["effect", 12, "0"], ["only", 26, "0.5"], ["parent", 29, "0"]] as const) {
    const made = (await frames(`Moved-${scene}`, 3)).slice(2);
    const box = (tree: ReplayedNode[]) => { const at = tree[0]!.children![1]!; return new Map((scene === "parent" ? at.children![0]! : at).style).get("opacity"); };
    assert.deepEqual(made[0]!.moments.map(box), ran > 0 ? [before] : [], scene);
    assert.equal(box(made[0]!.tree!), ran > 0 ? "1" : "0", scene);
    const first = scene === "parent" ? "parent" : "a";
    assert.deepEqual([made[0]!.tree![0]!.children!.map(idOf), made[0]!.moves], [["c", first, "b"], [first, "b"]], scene);
    assert.deepEqual(made[1]!.ops, [], scene);
  }
});

test("what React moves there and back in one frame was moved", async () => {
  const [, , at, after] = await frames("Back", 3);
  assert.deepEqual([at!.tree![0]!.children!.map(idOf), at!.moves, after!.ops], [["a", "b"], ["a", "b"], []]);
});

test("in any order of children, the message moves what React moves", async () => {
  const made = await frames("Shuffled", 60);
  let before: string[] = [];
  let count = 0;
  for (const { tree, moves } of made) {
    const now = tree![0]!.children!.map((node) => idOf(node)!);
    assert.deepEqual(now, tree![0]!.children!.map((_, i) => new Map((tree![0] as { attributes: [string, string][] }).attributes).get("title")!.split(" ")[i]));
    // As recorded with a MutationObserver: from the front, what was before one that has already been passed is moved.
    let last = -1;
    const wanted = now.filter((id) => {
      const was = before.indexOf(id);
      if (was !== -1 && was < last) return true;
      last = Math.max(last, was);
      return false;
    });
    assert.deepEqual(moves, wanted, `${before.join(" ")} to ${now.join(" ")}`);
    [before, count] = [now, count + moves.length];
  }
  assert.ok(count > 60);
});

test("without a new element, or without a change after it, a message has no such moment", async () => {
  // Nothing changes after a move.
  for (const scene of ["Still", "Moved"]) for (const { moments } of await frames(scene, 3)) assert.deepEqual(moments, [], scene);
  // The element is new in frame 0 only, and later it is known.
  assert.deepEqual((await frames("Known", 3)).map(({ moments }) => moments.length), [0, 0, 0, 0]);
  assert.deepEqual((await frames("Text", 2))[2]!.moments, [], "a text has no styles");
});

test("frames that can come in any order have no such moment", async () => {
  for (const scene of ["effect-state", "Inner"]) for (const { status, moments } of await frames(scene, 1, "")) assert.deepEqual([status, moments], ["frame", []], scene);
});

test("frames that nobody asks for have no moment, and the one that is asked for is the same", async () => {
  const [alone] = await frames("effect-state-later", 4, FOLLOWS, 4);
  assert.deepEqual([alone!.moments, opacity(alone!.tree)], [[], "1"]);
});

test("a frame is finished when it is sent, and errors have the same text, also if React renders it as an ordinary update", async () => {
  for (const scene of ["Heavy", "Suspended", "throws-render", "throws-layout", "throws-effect", "catches-render", "catches-layout", "catches-effect"]) {
    const [[follows], [plain]] = [await frames(scene, 0), await frames(scene, 0, "")];
    const told = (one: typeof follows) => ({ status: one!.status, tree: one!.tree, diagnostics: "diagnostics" in one! ? one.diagnostics : [] });
    assert.deepEqual(told(follows), told(plain), scene);
    assert.equal(follows!.status, scene.startsWith("throws") ? "failed" : "frame", scene);
  }
  const [heavy] = await frames("Heavy", 0);
  assert.deepEqual([heavy!.tree![0]!.children!.length, opacity(heavy!.tree), heavy!.moments.map(opacity)], [3000, "1", ["0"]]);
});
