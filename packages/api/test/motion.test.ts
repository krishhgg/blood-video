// The npm packages motion and framer-motion, in the versions of package.json. fixtures/motion has one composition for each way of writing.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, Replayer } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/motion/src/index.tsx"));
const quickjs = await quickJsRealm();
test.after(() => quickjs.dispose());
const host = await load(quickjs, script);
const listed = await ask(host, { kind: "list" });
assert.equal(listed.status, "compositions");
const names = new Map(listed.compositions.map(({ id, defaultProps }) => [(defaultProps as { name: string }).name, id]));
const replayer = new Replayer();

/** The style of the innermost element, and what is reported about motion components. */
async function drawn(name: string, at: number, from = { host, replayer }) {
  const result = await frame(from.host, names.get(name)!, at, { name });
  let [element] = from.replayer.apply(result.bytes).tree().slice(-1);
  while (element?.children?.[0]?.tag !== undefined) element = element.children[0];
  const style = Object.fromEntries((element?.style ?? []) as [string, string][]);
  const others = result.diagnostics.filter(({ code }) => code !== "BV3016" && code !== "BV3014");
  assert.deepEqual(others, [], name);
  return { style, found: result.diagnostics.filter(({ code }) => code === "BV3016") };
}

test("the packages still have the mark by which their components are found", () => {
  // If this fails after an update, nothing below is reported any more. Find out how to know such a component now.
  assert.equal(quickjs.run("marks.join()"), "true,true,true,true");
});

test("values from the frame are right in every order of the frames, without a report", async () => {
  for (const name of ["initial=false", "initial=false in framer-motion", "initial=false in createElement", "initial=false in motion.create", "initial=false and variants", "style", "style in LazyMotion", "initial alone", "whileHover and whileTap", "a component that comes later"]) {
    for (const at of [15, 30, 3, 15, 16, 30]) {
      const { style, found } = await drawn(name, at);
      const isThere = name !== "a component that comes later" || at >= 15;
      assert.deepEqual([style, found], [isThere ? { opacity: String(at / 30), transform: `translateX(${at}px)` } : {}, []], `${name} at ${at}`);
    }
  }
});

test("what moves by real time is an error at its place, however it is written", async () => {
  const wrong = { animate: ["initial and animate", "in framer-motion", "in createElement", "in motion.create", "in LazyMotion", "in MotionConfig", "duration 0", "animate alone", "initial=true", "variants on a child", "controls", "controls with initial=false", "first in AnimatePresence"], whileInView: ["whileInView"], exit: ["exit"] };
  for (const [prop, uses] of Object.entries(wrong)) {
    for (const name of uses) {
      for (const at of [0, 20]) {
        const { found } = await drawn(name, at);
        assert.deepEqual(found.map(({ severity, feature }) => [severity, feature]), [["error", `${prop} on a motion component`]], `${name} at ${at}`);
        assert.equal(found[0]!.source?.file ?? null, name === "in createElement" ? null : "src/index.tsx", name);
      }
    }
  }
  assert.match((await drawn("first in AnimatePresence", 0)).found[0]!.fix, /<AnimatePresence> is not enough/);
});

test("a value that changes while the frame waits is right or an error", async () => {
  for (const [name, style] of [["late opacity", { opacity: "0.5" }], ["late, but shown only then", { opacity: "0.5" }], ["late, with equal values", { transform: "translateX(5px)", opacity: "0.5" }]] as const) {
    assert.deepEqual(await drawn(name, 4), { style, found: [] }, name);
  }
  for (const prop of ["animate", "x", "originX"]) {
    const { found } = await drawn(`late ${prop}`, 4);
    assert.deepEqual(found.map(({ severity, feature, message }) => [severity, feature, message.includes("first value")]), [["error", `${prop} on a motion component`, true]]);
  }
});

test("layout and layoutId are warnings", async () => {
  for (const name of ["layout", "layoutId"]) {
    assert.deepEqual((await drawn(name, 7)).found.map(({ severity, feature }) => [severity, feature]), [["warning", `${name} on a motion component`]]);
  }
});

test("V8 gives the same", async () => {
  const other = { host: await load(bareRealm(), script), replayer: new Replayer() };
  for (const name of names.keys()) for (const at of [30, 15]) assert.deepEqual(await drawn(name, at, other), await drawn(name, at), name);
});
