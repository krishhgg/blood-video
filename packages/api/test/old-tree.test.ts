// When a tree is dropped, nothing may keep its elements. Otherwise the old and the new tree are in memory at the same time.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createElement as h, Fragment } from "react";

const { ask, frame, Replayer } = await import("./engine-host.ts");
const { Composition, registerRoot, useCurrentFrame } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const host = { engine, runJobs };

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;

/** Style objects of the elements. An element holds its props and they hold the style, so if the style is gone, the element is too. */
let styles: WeakRef<object>[] = [];
const styled = (left: number) => {
  const style = { left };
  styles.push(new WeakRef(style));
  return style;
};
const fails = new Set<number>();
const Scene = () => {
  const f = useCurrentFrame();
  if (fails.has(f)) throw new Error("on purpose");
  return h(Fragment, null, h("div", { style: styled(f) }, h("p", { style: styled(f + 1) }, "text"), h("p", { style: styled(f + 2) }, h("b", { style: styled(f + 3) }))), "between", h("div", { style: styled(f + 4) }));
};
registerRoot(() => h(Composition, { id: "Scene", component: Scene, width: 6, height: 4, fps: 30, durationInFrames: 30 }));

/** How many elements are still in memory. */
async function left(): Promise<number> {
  await runJobs(); // A WeakRef keeps its target until the running job is over.
  collectGarbage();
  return styles.filter((style) => style.deref() !== undefined).length;
}
const replayer = new Replayer();
const removed = () => replayer.ops.filter((op) => op === "Remove").length;

test("no element of the old tree is in memory while the new one is built, and the new message removes it", async () => {
  const first = replayer.apply((await frame(host, "Scene", 0)).bytes).tree();
  assert.equal(await left(), 5, "the tree that is shown is there");

  const old = styles;
  styles = [];
  engine.start({ kind: "frame", composition: "Scene", props: '{"other":1}', frame: 0 });
  styles = old;
  assert.equal(await left(), 0);

  let result = engine.poll();
  while (result.status === "waiting") {
    await runJobs();
    result = engine.poll();
  }
  assert.equal(result.status, "frame");
  assert.deepEqual(replayer.apply(result.bytes).tree(), first);
  assert.equal(removed(), 3);
});

test("frames that fail leave no element either, and the next good one removes what was there", async () => {
  const shown = replayer.apply((await frame(host, "Scene", 1)).bytes).tree();
  fails.add(2).add(3);
  for (const at of [2, 3]) {
    assert.equal((await ask(host, { kind: "frame", composition: "Scene", props: "{}", frame: at })).status, "failed");
    assert.equal(await left(), 0, `after frame ${at}`);
  }
  // The replayer refuses a message that removes a node twice.
  assert.deepEqual(replayer.apply((await frame(host, "Scene", 1)).bytes).tree(), shown);
  assert.equal(removed(), 3);
  replayer.apply((await frame(host, "Scene", 4)).bytes);
  assert.equal(removed(), 0);
});
