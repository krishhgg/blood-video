// What `motion` moves by itself if the time follows the video, against Chrome. The recording says how it was made.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";

type Recorded = Record<string, number[][][]>;
const { calculatedByMotion, animatedByChrome, forms } = JSON.parse(readFileSync(join(import.meta.dirname, "observed-motion.json"), "utf8")) as Record<"calculatedByMotion" | "animatedByChrome" | "forms", Recorded>;

type Matrix = [number, number, number, number, number, number];
/** https://www.w3.org/TR/css-transforms-1/#mathematical-description */
function matrixOf(transform: string): Matrix {
  let all: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [text, name, inner = ""] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [x = NaN, y = x] = inner.split(",").map(Number.parseFloat);
    const turn = (x * Math.PI) / 180;
    const one = { translateX: [1, 0, 0, 1, x, 0], translateY: [1, 0, 0, 1, 0, x], scale: [x, 0, 0, y, 0, 0], rotate: [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0] }[name!];
    assert.ok(one, `${text} is not known to this test`);
    const [a, b, c, d, e, f] = all;
    const [g, h, i, j, k, l] = one as Matrix;
    all = [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
  }
  return all;
}
const looks = (node: ReplayedNode): number[][] => {
  if (!("tag" in node)) return [];
  const style = new Map(node.style as [string, string][]);
  return [[...matrixOf(style.get("transform") ?? ""), Number(style.get("opacity") ?? 1)], ...(node.children ?? []).flatMap(looks)];
};

const script = `globalThis.bloodVideo = { time: "video", styles: "" };\n${await bundled(join(import.meta.dirname, "fixtures/motion-moves/src/index.tsx"))}`;
for (const [scene, frames] of Object.entries(calculatedByMotion)) {
  test(`motion moves as in Chrome: ${scene}`, async () => {
    const host = await load(bareRealm(), script);
    const replayer = new Replayer();
    const seen: string[] = [];
    // The largest distance in pixels or parts of the matrix, and in opacity.
    const far = { own: [0, 0], chrome: [0, 0] };
    for (const [frame, elements] of frames.entries()) {
      const answer = await ask(host, { kind: "frame", composition: scene, props: "{}", frame });
      assert.deepEqual([answer.status, answer.diagnostics.filter(({ severity }) => severity === "error")], ["frame", []], `frame ${frame}`);
      assert.ok(answer.status === "frame");
      const ours = replayer.apply(answer.bytes).tree().flatMap(looks);
      seen.push(JSON.stringify(ours));
      for (const [by, theirs] of [["own", elements], ["chrome", animatedByChrome[scene]![frame]!]] as const) {
        assert.equal(ours.length, theirs.length, `frame ${frame}`);
        for (const [i, element] of ours.entries()) for (const [j, value] of element.entries()) far[by][j === 6 ? 1 : 0] = Math.max(far[by][j === 6 ? 1 : 0]!, Math.abs(value - theirs[i]![j]!));
      }
    }
    // Chrome gives six digits. Its own animations take the exact time, and motion whole milliseconds: 0.1504 px was the most that this made.
    assert.ok(far.own[0]! <= 0.0005 && far.own[1]! <= 0.0005, `${far.own.join(" and ")} from motion's own steps in Chrome`);
    assert.ok(far.chrome[0]! <= 0.151 && far.chrome[1]! <= 0.0022, `${far.chrome.join(" and ")} from Chrome's animations`);
    // One that never ends once stood still at its end, without an error in any frame: the reason was in a promise that nobody looked at.
    if (scene === "Loop") assert.equal(new Set(seen.slice(0, 30)).size, 30, "the endless rotation stands still");
  });
}

test("each way to write a motion component is as in Chrome, or an error", async () => {
  const source = `globalThis.bloodVideo = { time: "video", styles: "" };\n${await bundled(join(import.meta.dirname, "fixtures/motion/src/index.tsx"))}`;
  const listed = await ask(await load(bareRealm(), source), { kind: "list" });
  assert.ok(listed.status === "compositions");
  assert.deepEqual(listed.compositions.map(({ id }) => id), Object.keys(forms));
  const refused: string[] = [];
  const wrong: string[] = [];
  for (const { id, defaultProps } of listed.compositions) {
    const { name } = defaultProps as { name: string };
    const host = await load(bareRealm(), source);
    const replayer = new Replayer();
    for (const [at, frame] of [0, 1, 5, 10, 20].entries()) {
      const answer = await ask(host, { kind: "frame", composition: id, props: JSON.stringify({ name }), frame });
      const found = answer.diagnostics.find(({ severity }) => severity === "error");
      if (found !== undefined || answer.status !== "frame") {
        refused.push(`${name}, frame ${frame}: ${found?.code} ${found?.feature}`);
        break;
      }
      const [ours, theirs] = [replayer.apply(answer.bytes).tree().flatMap(looks), forms[id]![at]!];
      if (ours.length !== theirs.length || ours.some((element, i) => element.some((value, j) => !(Math.abs(value - theirs[i]![j]!) <= 0.0005)))) wrong.push(`${name}, frame ${frame}: ${JSON.stringify(ours)} and not ${JSON.stringify(theirs)}`);
    }
  }
  assert.deepEqual(wrong, []);
  // What needs sizes, or what is in the window.
  assert.deepEqual(refused, [
    "whileInView, frame 0: BV3016 whileInView on a motion component",
    "exit when the key changes, frame 10: BV3016 exit on a motion component",
    "late opacity with layout, frame 0: BV3016 layout on a motion component",
    "late borderRadius with layoutId, frame 0: BV3016 layoutId on a motion component",
    "layout, frame 0: BV3016 layout on a motion component",
    "layoutId, frame 0: BV3016 layoutId on a motion component",
  ]);
});
