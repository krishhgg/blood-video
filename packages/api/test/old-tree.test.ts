// When a tree is dropped, nothing may keep its elements. Otherwise the old and the new tree are in memory at the same time.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createElement as h, Fragment, useEffect } from "react";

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
/** An error of the project that holds a style. */
const holding = (text: string) => Object.assign(new Error(text), { held: styled(9) });
const throws = new Set<string>();
const Scene = () => {
  const f = useCurrentFrame();
  useEffect(() => () => {
    if (throws.delete("clean-up")) throw holding("in a clean-up");
  }, []);
  if (throws.has("render")) throw holding("in a render");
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

test("an error that holds an element is reported, and then nothing keeps it", async () => {
  throws.add("render");
  const failed = await ask(host, { kind: "frame", composition: "Scene", props: "{}", frame: 5 });
  throws.clear();
  assert.equal(failed.status, "failed");
  assert.match(failed.diagnostics.map(({ message }) => message).join(), /in a render/);
  assert.match(failed.stack ?? "", /in a render/);
  assert.equal(await left(), 0);
});

test("neither does an error from a clean-up function while the tree is dropped", async () => {
  const shown = replayer.apply((await frame(host, "Scene", 6)).bytes).tree();
  throws.add("clean-up");
  engine.start({ kind: "frame", composition: "Scene", props: '{"other":2}', frame: 6 });
  assert.equal(throws.size, 0, "it was thrown");
  assert.equal(await left(), 0);
  // As before, it does not disturb the next frame.
  let result = engine.poll();
  while (result.status === "waiting") {
    await runJobs();
    result = engine.poll();
  }
  assert.equal(result.status, "frame");
  assert.deepEqual([replayer.apply(result.bytes).tree(), result.diagnostics], [shown, []]);
});

test("if the next tree throws too, its error is the one that is reported, and nothing keeps either", async () => {
  await frame(host, "Scene", 7);
  assert.equal(await left(), 5, "the tree that is shown is there");
  throws.add("clean-up").add("render");
  const failed = await ask(host, { kind: "frame", composition: "Scene", props: '{"other":3}', frame: 7 });
  assert.deepEqual([...throws], ["render"], "both were thrown");
  throws.clear();
  assert.equal(failed.status, "failed");
  const messages = failed.diagnostics.map(({ message }) => message).join();
  for (const text of [messages, failed.stack ?? ""]) {
    assert.match(text, /in a render/);
    assert.doesNotMatch(text, /in a clean-up/);
  }
  assert.equal(await left(), 0);
});
