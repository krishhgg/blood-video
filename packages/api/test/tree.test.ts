// The rule of docs/contracts/scene-ops.md: the tree depends only on the frame, never on the frames before it.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ComponentType, createElement as h, Fragment, lazy, type ReactNode, Suspense, useEffect, useId, useState } from "react";
import type { ReplayedNode } from "./engine-host.ts";

const { ask, frame, Replayer, shuffled } = await import("./engine-host.ts");
const { AbsoluteFill, Composition, continueRender, delayRender, Img, interpolate, registerRoot, Sequence, spring, useCurrentFrame, useVideoConfig } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { jsxDEV } = await import("../src/jsx-dev-runtime.ts");
const { contentOf } = await import("../src/style.ts");
const { NO_NODES } = await import("../src/tree.ts");

const host = { engine, runJobs };
const at = (line: number) => ({ fileName: "src/Scene.tsx", lineNumber: line, columnNumber: 3 });

const StyleOrder = () => {
  const f = useCurrentFrame();
  const changing = `hsl(${f}, 50%, 50%)`;
  const parts: Record<string, unknown> = { background: changing, backgroundColor: "red", margin: f, marginTop: 1, opacity: f / 10 };
  const names = shuffled(Object.keys(parts), 1 + (f % 6)).slice(f % 4);
  return h(
    Fragment,
    null,
    h("div", { id: "fixed", style: { background: changing, backgroundColor: "red" } }),
    h("div", { id: "late", style: f % 3 === 0 ? { backgroundColor: "red" } : { background: changing, backgroundColor: "red" } }),
    h("div", { id: "swapped", style: f % 2 === 0 ? { background: changing, backgroundColor: "red" } : { backgroundColor: "red", background: changing } }),
    h("div", { id: "mixed", style: Object.fromEntries(names.map((name) => [name, parts[name]])) }),
    f % 5 === 4 ? h("div", { id: "gone" }) : h("div", { id: "gone", style: { color: "red" } }),
  );
};

const Children = () => {
  const f = useCurrentFrame();
  const items = shuffled(["a", "b", "c", "d", "e", "f", "g", "h"], 100 + f).slice(f % 9);
  return h("ul", null, "before", f % 2 === 0 && h("li", { key: "x" }, "even"), items.map((key) => h("li", { key }, key, " ", f % 3 === 0 ? null : `${f}`)), f % 7 > 3 ? "after" : null);
};

const Reused = () => {
  const f = useCurrentFrame();
  // The same place in the tree is written in two places in the source.
  const element = f % 2 === 0 ? jsxDEV("p", { title: "same" }, undefined, false, at(10)) : jsxDEV("p", { title: "same" }, undefined, false, at(20));
  return h(Fragment, null, element, h(f % 4 < 2 ? "b" : "i", null, "tag"), f % 6 === 5 ? h("p") : null);
};

const Attributes = () => {
  const f = useCurrentFrame();
  return h(Fragment, null, h("img", { src: `/public/${f % 3}.png`, alt: f % 2 === 0 ? "" : undefined, hidden: f % 5 === 0, className: f % 4 === 0 ? undefined : `c${f % 4}`, "data-f": f % 6 < 3 ? f : null }), h("p", { className: "" }, `${f}`));
};

const Named = ({ children }: { children?: ReactNode }) => h("p", { id: useId() }, children);
const Ids = () => {
  const f = useCurrentFrame();
  const id = useId();
  return h("div", { "aria-labelledby": id, style: { filter: `url(#${id})` } }, f > 4 && h(Named, null, id), f % 3 === 0 && h(Named), h(Named));
};

const Moving = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return h(
    AbsoluteFill,
    { style: { backgroundColor: "navy" } },
    h(Sequence, { durationInFrames: 12 }, h("span", null, `${f}`)),
    h(Sequence, { from: 6, layout: "none" }, h(Late)),
    h(Img, { src: "/public/a.png", from: 3, durationInFrames: 9, style: { opacity: interpolate(f, [0, 20], [0, 1]), transform: `scale(${spring({ frame: f, fps })})` } }),
  );
};
const Late = () => h("em", { style: { left: useCurrentFrame() * 2 } });

// Waits when it first appears, and shows what it has loaded.
const Waiting = () => {
  const [data, setData] = useState("nothing");
  const [handle] = useState(() => delayRender("data"));
  useEffect(() => {
    void Promise.resolve("loaded").then((text) => {
      setData(text);
      continueRender(handle);
    });
  }, [handle]);
  return h("p", null, data);
};
const Loaded = lazy(async () => {
  await Promise.resolve();
  return { default: () => h("p", null, "lazy") };
});
const Loading = () => {
  const f = useCurrentFrame();
  return h(Fragment, null, f >= 5 && h(Waiting), h(Suspense, { fallback: "wait" }, h("p", { style: { color: "red" } }, "beside ", f), f % 8 > 3 && h(Loaded)));
};

// One child that is text, no child, and other children, in every sequence.
const OnlyText = () => {
  const f = useCurrentFrame();
  const kinds = [`${f}`, "", null, f, h("b", null, "bold"), ["a", h("i", { key: "i" }, f)], ["x"], "same"];
  return h("div", null, h("p", null, kinds[f % 8]), h("p", null, kinds[(f * 5 + 1) % 8]), h("p", null, kinds[Math.floor(f / 3)]));
};

// Elements that get their first child later, lose it and get one again, beside one that never has any.
const ComesAndGoes = () => {
  const f = useCurrentFrame();
  return h(Fragment, null, h("div", null, f % 3 === 1 && h("b", null, f % 2 === 0 && h("i"))), h("div"), h("div", null, f % 4 > 1 ? [h("u", { key: "u" }, f), "text"] : null));
};

// The project changes one style object and passes it again.
const reused: Record<string, unknown> = {};
const ChangedObject = () => {
  const f = useCurrentFrame();
  reused["left"] = f;
  reused["top"] = f % 2;
  return h("div", null, h("p", { style: reused }), h("p", { style: reused, title: "b" }));
};

const scenes: Record<string, ComponentType> = { StyleOrder, Children, Reused, Attributes, Ids, Moving, Loading, OnlyText, ComesAndGoes, ChangedObject };
registerRoot(() => h(Fragment, null, Object.entries(scenes).map(([id, component]) => h(Composition, { key: id, id, component, width: 100, height: 50, fps: 30, durationInFrames: 24 }))));

type Trees = Map<number, ReplayedNode[]>;
/** Renders the frames in this order from a fresh start and returns the tree of each. */
async function trees(id: string, order: readonly number[], start: number): Promise<Trees> {
  const replayer = new Replayer();
  const found: Trees = new Map();
  for (const f of order) {
    // Other props make a new mount, but the messages go on from the last one. The first removes the tree before it.
    const { bytes, diagnostics } = await frame(host, id, f, { start });
    assert.deepEqual(diagnostics, []);
    if (!replayers.has(start)) replayers.set(start, last ?? replayer);
    last = replayers.get(start)!.apply(bytes);
    assert.equal(last.frame, f);
    found.set(f, last.tree());
  }
  return found;
}
const replayers = new Map<number, InstanceType<typeof Replayer>>();
let last: InstanceType<typeof Replayer> | null = null;
let starts = 0;

for (const id of Object.keys(scenes)) {
  test(`${id}: every frame order gives the same trees`, async () => {
    const all = Array.from({ length: 24 }, (_, i) => i);
    const forward = await trees(id, all, starts++);
    assert.ok(new Set([...forward.values()].map((tree) => JSON.stringify(tree))).size > 1, "the scene changes");
    for (const [name, order] of Object.entries({ reversed: all.toReversed(), shuffled: shuffled(all), again: shuffled([...all, ...all], 3) })) {
      for (const [f, tree] of await trees(id, order, starts++)) assert.deepEqual(tree, forward.get(f), `frame ${f}, ${name}`);
    }
    for (const f of all) assert.deepEqual((await trees(id, [f], starts++)).get(f), forward.get(f), `frame ${f} from a fresh start`);
  });
}

test("the shared empty lists are still empty after all these frames", () => {
  assert.deepEqual(NO_NODES, []);
  assert.deepEqual(contentOf("p", {}, null).problems, []);
});

test("a fixed value after a changing shorthand keeps its place without being sent again", async () => {
  await trees("StyleOrder", [0, 1], starts++);
  const tree = last!.tree();
  assert.deepEqual(tree[0]!.style, [["background", "hsl(1, 50%, 50%)"], ["background-color", "red"]]);
  assert.deepEqual(tree[2]!.style, [["background-color", "red"], ["background", "hsl(1, 50%, 50%)"]]);
});

test("a frame that changes nothing sends no operations", async () => {
  const { bytes } = await frame(host, "Moving", 20, { still: 1 });
  last!.apply(bytes);
  last!.apply((await frame(host, "Moving", 20, { still: 1 })).bytes);
  assert.deepEqual(last!.ops, []);
});

test("another JSX element in the same place only changes the source position", async () => {
  await trees("Reused", [0, 1], starts++);
  assert.deepEqual(last!.ops, ["SetSource"]);
  assert.equal(last!.tree()[0]!.source, "src/Scene.tsx:20:3");
});

test("a waiting frame says what it waits for", async () => {
  const waits: string[][] = [];
  const result = await ask(host, { kind: "frame", composition: "Loading", props: '{"wait":1}', frame: 6 }, waits);
  assert.equal(result.status, "frame");
  if (result.status === "frame") last!.apply(result.bytes);
  assert.match(JSON.stringify(last!.tree()), /loaded.*lazy/);
});

test("empty text makes no node, new or after other text", async () => {
  for (const order of [[1], [0, 1], [4, 1]]) {
    const [box] = (await trees("OnlyText", order, starts++)).get(1)!;
    assert.deepEqual(box!.children![0]!.children, [], `after ${order.join()}`);
  }
});
