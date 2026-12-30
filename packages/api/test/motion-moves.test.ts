// What `motion` moves by itself if the time follows the video, against Chrome. The recording says how it was made.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { matrixOf } from "./matrix.ts";

type Recorded = Record<string, number[][][]>;
const { animatedByChrome, forms } = JSON.parse(readFileSync(join(import.meta.dirname, "observed-motion.json"), "utf8")) as Record<"animatedByChrome" | "forms", Recorded>;

const looks = (node: ReplayedNode): number[][] => {
  if (!("tag" in node)) return [];
  const style = new Map(node.style as [string, string][]);
  return [[...matrixOf(style.get("transform") ?? ""), Number(style.get("opacity") ?? 1)], ...(node.children ?? []).flatMap(looks)];
};

const script = `globalThis.bloodVideo = { time: "video", styles: "" };\n${await bundled(join(import.meta.dirname, "fixtures/motion-moves/src/index.tsx"))}`;
for (const [scene, frames] of Object.entries(animatedByChrome)) {
  test(`motion moves as in Chrome: ${scene}`, async () => {
    const host = await load(bareRealm(), script);
    const replayer = new Replayer();
    const seen: string[] = [];
    // The largest distance in pixels or parts of the matrix, and in opacity.
    const far = [0, 0];
    for (const [frame, elements] of frames.entries()) {
      const answer = await ask(host, { kind: "frame", composition: scene, props: "{}", frame });
      assert.deepEqual([answer.status, answer.diagnostics.filter(({ severity }) => severity === "error")], ["frame", []], `frame ${frame}`);
      assert.ok(answer.status === "frame");
      const ours = replayer.apply(answer.bytes).tree().flatMap(looks);
      seen.push(JSON.stringify(ours));
      assert.equal(ours.length, elements.length, `frame ${frame}`);
      for (const [i, element] of ours.entries()) for (const [j, value] of element.entries()) far[j === 6 ? 1 : 0] = Math.max(far[j === 6 ? 1 : 0]!, Math.abs(value - elements[i]![j]!));
    }
    // Chrome draws some microseconds after the time of the frame: 0.0037 px and 0.00006 were the most.
    assert.ok(far[0]! <= 0.004 && far[1]! <= 0.0001, `${far.join(" and ")} from Chrome`);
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
        // Without an observer, or with one and no layout that it could ask.
        const isObserver = name === "whileInView" && ["BV3007 new IntersectionObserver()", "BV3036 b ref: IntersectionObserver", "BV3036 p ref: IntersectionObserver"].includes(`${found?.code} ${found?.feature}`);
        refused.push(`${name}, frame ${frame}: ${isObserver ? "IntersectionObserver" : `${found?.code} ${found?.feature}`}`);
        break;
      }
      const [ours, theirs] = [replayer.apply(answer.bytes).tree().flatMap(looks), forms[id]![at]!];
      if (ours.length !== theirs.length || ours.some((element, i) => element.some((value, j) => !(Math.abs(value - theirs[i]![j]!) <= 0.002)))) wrong.push(`${name}, frame ${frame}: ${JSON.stringify(ours)} and not ${JSON.stringify(theirs)}`);
    }
  }
  assert.deepEqual(wrong, []);
  // What needs sizes, or what is in the window.
  assert.deepEqual(refused, [
    "whileInView, frame 0: IntersectionObserver",
    "exit when the key changes, frame 10: BV3016 exit on a motion component",
    "late opacity with layout, frame 0: BV3016 layout on a motion component",
    "late borderRadius with layoutId, frame 0: BV3016 layoutId on a motion component",
    "layout, frame 0: BV3016 layout on a motion component",
    "layoutId, frame 0: BV3016 layoutId on a motion component",
  ]);
});
