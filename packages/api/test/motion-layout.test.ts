// `layout` of motion if the time follows the video, against Chrome: observed-layout.json says how that was recorded.
// The host answers with a small layout of its own, which knows only what the two fixtures use: blocks and columns, from the top to the bottom.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { constants, createContext, runInContext } from "node:vm";
import { bundled, load, withoutPackageLines } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { matrixOf } from "./matrix.ts";

type Box = [x: number, y: number, width: number, height: number];
type Seen = [...Box, opacity: number];
const observed = JSON.parse(readFileSync(new URL("observed-layout.json", import.meta.url), "utf8")) as { scenes: Record<string, Seen[][]>; lists: Record<string, Seen[][]> };
const WIDTH = 200;

/** The place and the size of each element before and after its transform and those around it. */
function layoutOf(nodes: readonly ReplayedNode[]): Map<ReplayedNode, { own: Box; seen: Box }> {
  const all = new Map<ReplayedNode, { own: Box; seen: Box }>();
  const styleOf = (node: ReplayedNode) => new Map(node.style as [string, string][]);
  const px = (style: Map<string, string>, name: string): number | undefined => (style.has(name) ? Number.parseFloat(style.get(name)!) : undefined);
  /** `move` gives the place on the screen of a point of the layout, and `grow` how much larger everything is there. */
  function place(node: ReplayedNode, x: number, y: number, room: number, move: (x: number, y: number) => [number, number], grow: [number, number]): number {
    const style = styleOf(node);
    const [left, all4] = [x + (px(style, "margin-left") ?? 0), px(style, "padding") ?? 0];
    const [paddingLeft, paddingTop] = [px(style, "padding-left") ?? all4, px(style, "padding-top") ?? all4];
    const width = px(style, "width") ?? room - (left - x);
    const children = (node.children ?? []).filter(({ style: one }) => one !== undefined);
    const gap = px(style, "gap") ?? 0;
    // The height first, because the middle of the element is the origin of its transform.
    const measure = (one: ReplayedNode): number => {
      const its = styleOf(one);
      const inner = (one.children ?? []).filter(({ style: any }) => any !== undefined);
      return px(its, "height") ?? inner.reduce((sum, child) => sum + measure(child), 0) + (px(its, "gap") ?? 0) * Math.max(0, inner.length - 1) + (px(its, "padding-top") ?? px(its, "padding") ?? 0) + (px(its, "padding") ?? 0);
    };
    const height = measure(node);
    const [a, b, c, d, e, f] = matrixOf(style.get("transform") ?? "none");
    assert.deepEqual([b, c], [0, 0], "nothing is turned here");
    const share = (text: string | undefined) => (text === undefined ? 0.5 : Number.parseFloat(text) / 100);
    const [originX, originY] = (style.get("transform-origin") ?? "50% 50%").split(" ");
    const [middleX, middleY] = [left + width * share(originX), y + height * share(originY)];
    const moveInside = (px: number, py: number) => move(middleX + a * (px - middleX) + e, middleY + d * (py - middleY) + f);
    const growInside: [number, number] = [grow[0] * a, grow[1] * d];
    const [seenX, seenY] = moveInside(left, y);
    all.set(node, { own: [left, y, width, height], seen: [seenX, seenY, width * growInside[0], height * growInside[1]] });
    let next = y + paddingTop;
    for (const child of children) next += place(child, left + paddingLeft, next, width - paddingLeft - all4, moveInside, growInside) + gap;
    return height;
  }
  let y = 0;
  for (const node of nodes) y += place(node, 0, y, WIDTH, (x, top) => [x, top], [1, 1]);
  return all;
}

/** Shows a composition frame by frame. The answers of the layout come from Node, at once, as those of a renderer do. */
async function viewer(script: string) {
  const replayer = new Replayer();
  const context = createContext(constants.DONT_CONTEXTIFY) as Record<string, unknown>;
  context["layoutHere"] = (changes: Uint8Array | null, id: number): string => {
    const tree = changes === null ? replayer.tree() : replayer.apply(Uint8Array.from(changes)).tree();
    const [found] = [...layoutOf(tree)].filter(([node]) => replayer.idOf(node) === id);
    assert.ok(found, "the element is in the page");
    const { own, seen } = found[1];
    return JSON.stringify([...seen, ...own, -1, 0, 0, own[2], own[3], 0, 0, own[2], own[3], own[2], own[3]]);
  };
  const run = (code: string) => String(runInContext(code, context, { timeout: 20_000 }));
  const host = await load({ run, runJobs: () => new Promise<void>((resolve) => void setImmediate(resolve)) }, `const answer = layoutHere; delete globalThis.layoutHere; globalThis.bloodVideo = { time: "video", styles: "", sizes: (changes, node) => JSON.parse(answer(changes, node)) };\n${script}`);
  return async (composition: string, frame: number) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const errors = result.diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature }) => `${code} ${feature}`);
    const tree = result.status === "frame" ? replayer.apply(result.bytes).tree() : [];
    const boxes = [...layoutOf(tree)].filter(([node]) => node.style!.some(([name]) => name === "background"));
    return { errors, boxes: boxes.map(([node, { seen }]): Seen => [...seen, Number(new Map(node.style as [string, string][]).get("opacity") ?? 1)]) };
  };
}
const scriptOf = (name: string) => bundled(join(import.meta.dirname, `fixtures/${name}/src/index.tsx`));

for (const [name, part] of [["motion-layout", "scenes"], ["motion-layout-lists", "lists"]] as const) {
  const script = await scriptOf(name);
  for (const [scene, frames] of Object.entries(observed[part])) {
    test(`an element with layout moves as in Chrome: ${scene}`, async () => {
      const show = await viewer(script);
      for (const [frame, expected] of frames.entries()) {
        const { boxes, errors } = await show(scene, frame);
        assert.deepEqual(errors, [], `frame ${frame}`);
        assert.equal(boxes.length, expected.length, `frame ${frame}`);
        for (const [i, box] of boxes.entries()) {
          // A <p> has a margin, and a column that is too high makes its boxes smaller. This layout does neither, so only the lists have the right heights.
          const compared = part === "lists" ? [0, 1, 2, 3, 4] : [0, 2, 4];
          for (const at of compared) assert.ok(Math.abs(box[at]! - expected[i]![at]!) <= 0.01, `frame ${frame}, element ${i}: ${box.join()} and not ${expected[i]!.join()}`);
        }
      }
    });
  }
}

/** Inside of this folder, so that motion is found. */
async function project(body: string): Promise<string> {
  const folder = mkdtempSync(join(import.meta.dirname, "fixtures/motion-layout/project-"));
  try {
    writeFileSync(join(folder, "index.tsx"), `// @ts-nocheck
      import { useEffect, useState } from "react";
      import { motion } from "motion/react";
      import { Composition, registerRoot, useCurrentFrame } from "remotion";
      const Moving = () => <motion.div layout style={{ width: 20, height: 20, marginLeft: useCurrentFrame() >= 1 ? 40 : 0, background: "#17414a" }} />;
      ${body}
      registerRoot(() => <Composition id="A" component={Scene} width={200} height={100} fps={30} durationInFrames={9} />);`);
    return await bundled(join(folder, "index.tsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
const CALLED = `
  function Heard({ again }) {
    const [seen, setSeen] = useState([]);
    const frame = useCurrentFrame();
    useEffect(() => {
      const hear = () => setSeen(again);
      window.addEventListener("resize", hear);
      return () => window.removeEventListener("resize", hear);
    }, [frame]);
    return <div style={{ width: seen.length, height: 1, background: "red" }} />;
  }`;

test("a listener for resize of the project is still called in every frame beside an element with layout, which moves all the same", async () => {
  const script = await project(`${CALLED}
    const Scene = () => { const frame = useCurrentFrame(); return <div><Moving /><Heard again={() => new Array(frame + 1).fill(0)} /></div>; };`);
  const show = await viewer(script);
  const [, ...alone] = observed.scenes["Own"]!;
  for (let frame = 0; frame < 8; frame++) {
    const { errors, boxes } = await show("A", frame);
    assert.deepEqual(errors, [], `frame ${frame}`);
    assert.equal(boxes[1]![2], frame + 1, `frame ${frame}: called`);
    // The scene Own does the same one frame later.
    assert.ok(Math.abs(boxes[0]![0] - alone[frame]![0]![0]) <= 0.05, `frame ${frame}: ${boxes[0]!.join()} and not ${alone[frame]![0]!.join()}`);
  }
});

test("a listener that does something else the second time is found beside an element with layout", async () => {
  const script = await project(`${CALLED}
    const Scene = () => <div><Moving /><Heard again={(seen) => [...seen, 0]} /></div>;`);
  const { errors } = await (await viewer(script))("A", 0);
  assert.deepEqual(errors, ['BV3008 a listener for "resize"']);
});

test("if the bundle does not say which code is that of motion, layout is an error", async () => {
  const script = await project("const Scene = Moving;");
  const { errors } = await (await viewer(withoutPackageLines(script)))("A", 0);
  assert.deepEqual(errors, ["BV3016 layout on a motion component"]);
});

test("a rule that comes in a later frame makes the question for a style an error from then on, and not before", async () => {
  const script = await project(`
    const Scene = () => {
      const frame = useCurrentFrame();
      const [said, setSaid] = useState("");
      useEffect(() => {
        if (frame === 2) { const made = document.createElement("style"); document.head.appendChild(made); made.appendChild(document.createTextNode("body { position: relative }")); }
        setSaid(getComputedStyle(document.body).position);
      }, [frame]);
      return <div style={{ background: "red", width: said === "static" ? 1 : 2 }} />;
    };`);
  const show = await viewer(script);
  for (const frame of [0, 1]) {
    const { errors, boxes } = await show("A", frame);
    assert.deepEqual([errors, boxes[0]![2]], [[], 1], `frame ${frame}`);
  }
  assert.deepEqual((await show("A", 2)).errors, ["BV3007 getComputedStyle(document.body).position"]);
});
