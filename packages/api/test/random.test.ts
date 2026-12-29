// Random projects whose elements switch between text alone, no child and several children. Each frame must give the same tree
// after any other frame as in a fresh start, where nothing is left of an earlier frame.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h, type ReactNode, useId } from "react";
import type { ReplayedNode } from "./engine-host.ts";

const { ask, Replayer, shuffled } = await import("./engine-host.ts");
const { Composition, registerRoot, useCurrentFrame } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { jsxDEV } = await import("../src/jsx-dev-runtime.ts");

const PROJECTS = 300;
const FRAMES = 16;

/** A fixed series of numbers from 0 to 1, so that a failure can be repeated. */
function series(...seeds: number[]): () => number {
  let state = seeds.reduce((mixed, seed) => Math.imul(mixed ^ seed, 0x9e3779b1) ^ (mixed >>> 13), 7);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), 1 | state);
    bits = (bits + Math.imul(bits ^ (bits >>> 7), 61 | bits)) ^ bits;
    return ((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32;
  };
}
const pick = <T>(random: () => number, items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

const KEYS = ["color", "top", "left", "opacity", "backgroundColor", "background-color", "transform", "--x", "display", "cssFloat", "float", "margin", "zIndex"];
const changedObject: Record<string, unknown> = {};
const switches = new Set<string>();
const kinds = new Map<string, string>();

function Part({ seed, depth, path }: { seed: number; depth: number; path: string }): ReactNode {
  const frame = useCurrentFrame();
  const id = useId();
  const fixed = series(seed);
  const often = series(seed, frame);
  const seldom = series(seed, 1000 + (frame >> 2));
  const value = (random: () => number) =>
    pick<unknown>(random, [0, -0, 1, random() * 9, "red", " blue ", "", null, undefined, true, "a!b", `x${Math.floor(random() * 3)}`, random() < 0.05 ? NaN : 5, random() < 0.1 ? "red !important" : "c", { toString: () => `o${frame}` }, `url(#${id})`]);

  let style: Record<string, unknown> | null = {};
  const keys = KEYS.filter(() => fixed() < 0.5);
  for (const key of seldom() < 0.3 ? shuffled(keys, frame >> 2) : keys) if (seldom() < 0.9) style[key] = value(often() < 0.4 ? often : seldom);
  if (fixed() < 0.1) style = Object.assign(changedObject, { left: frame, color: frame % 3 === 0 ? "red" : "blue" });
  else if (fixed() < 0.1) style = null;

  const props: Record<string, unknown> = { style };
  if (fixed() < 0.4) props["className"] = pick(often, ["a", "b", "", id, null]);
  if (fixed() < 0.3) props["title"] = pick(often, ["t", "", 5, null, id, true]);

  const text = () => pick<string | number | bigint>(often, ["", "a", "b", 7, 0, 7n, id, frame]);
  const kind = depth > 3 ? "text" : pick(seldom, ["text", "text", "nothing", "several", "several", "several"]);
  if (kind === "text") props["children"] = text();
  if (kind === "several") {
    const children = Array.from({ length: Math.floor(seldom() * 5) }, (_, at) => (seldom() < 0.3 ? `t${frame}` : h(Part, { key: at, seed: seed * 7 + at + 1, depth: depth + 1, path: `${path}/${at}` })));
    props["children"] = seldom() < 0.4 ? children.reverse() : children;
  }
  const before = kinds.get(path);
  if (before !== undefined && before !== kind) switches.add(`${before} to ${kind}`);
  kinds.set(path, kind);
  return jsxDEV(pick(fixed, ["div", "span", "p"]), props, undefined, true, { fileName: "src/a.tsx", lineNumber: 1 + Math.floor(seldom() * 2), columnNumber: 1 });
}
const projects = Array.from({ length: PROJECTS }, (_, index) => ({ id: `P${index}`, component: () => h(Part, { seed: index + 1, depth: 0, path: `${index}` }) }));
registerRoot(() => projects.map(({ id, component }) => h(Composition, { key: id, id, component, width: 10, height: 10, fps: 30, durationInFrames: FRAMES })));

test("random projects that switch between text and other children give the same trees in every order", async (t) => {
  // One receiver for the life of the bundle, as the contract says.
  const replayer = new Replayer();
  let start = 0;
  const show = async (id: string, frame: number, props: object): Promise<{ tree: ReplayedNode[]; diagnostics: unknown }> => {
    const result = await ask({ engine, runJobs }, { kind: "frame", composition: id, props: JSON.stringify(props), frame });
    assert.ok(result.status === "frame", JSON.stringify(result));
    return { tree: replayer.apply(result.bytes).tree(), diagnostics: result.diagnostics };
  };
  const all = Array.from({ length: FRAMES }, (_, frame) => frame);
  const seen = new Set<string>();
  for (const { id } of projects) {
    const fresh = [];
    // Other props make a new mount.
    for (const frame of all) fresh.push(await show(id, frame, { start: start++ }));
    for (const order of [all, shuffled(all, start)]) {
      const props = { start: start++ };
      for (const frame of order) assert.deepEqual(await show(id, frame, props), fresh[frame], `${id}, frame ${frame} in the order ${order.join()}`);
    }
    for (const { tree } of fresh) seen.add(JSON.stringify(tree));
  }
  t.diagnostic(`${PROJECTS * FRAMES * 2} frames, ${seen.size} different trees`);
  assert.ok(seen.size > (PROJECTS * FRAMES) / 2, "the projects change");
  assert.deepEqual([...switches].sort(), ["nothing to several", "nothing to text", "several to nothing", "several to text", "text to nothing", "text to several"]);
});
