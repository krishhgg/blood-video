// The first and the last frame of an animation. Whether an edge is reached is counted in whole numbers here, as in a video whose frames are exact.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { matrixOf } from "./matrix.ts";

async function* framesOf(script: string, composition: string, count: number): AsyncGenerator<[frame: number, tree: ReplayedNode[]]> {
  const host = await load(bareRealm(), script);
  const replayer = new Replayer();
  for (let frame = 0; frame < count; frame++) {
    const answer = await ask(host, { kind: "frame", composition, props: "{}", frame });
    assert.deepEqual(answer.diagnostics.filter(({ severity }) => severity === "error"), [], `${composition}, frame ${frame}`);
    assert.ok(answer.status === "frame");
    yield [frame, replayer.apply(answer.bytes).tree()];
  }
}
const styleOf = (node: ReplayedNode) => new Map("style" in node ? (node.style as [string, string][]) : []);
const textOf = (node: ReplayedNode): string => ("text" in node ? (node.text ?? "") : (node.children ?? []).map(textOf).join(""));

// Every start from frame 0 to 89, each with an animation that ends and an endless one.
/** As in edges.tsx, in tenths of a second. */
const LENGTHS = [2, 5, 10, 15];
const STARTS = 90;
const edges = `globalThis.bloodVideo = { time: "video", styles: "" };\n${await bundled(join(import.meta.dirname, "fixtures/animation-limits/src/edges.tsx"))}`;
for (const kind of ["Own", "Moved"]) {
  for (const fps of [24, 25, 30, 50, 60]) {
    test(`an animation ends and begins again in the right frame, whenever it started: ${kind}, ${fps} fps`, async () => {
      const wrong: string[] = [];
      let compared = 0;
      for await (const [frame, tree] of framesOf(edges, `${kind}-${fps}`, STARTS + 3 * fps + 2)) {
        for (const node of tree) {
          const [start, length, ended] = textOf(node).split(" ");
          const [passed, whole] = [(frame - Number(start)) * 10, Number(length) * fps];
          const x = matrixOf(styleOf(node).get("transform") ?? "")[4]!;
          const opacity = Number(styleOf(node).get("opacity") ?? 1);
          const first = kind === "Own" ? 0 : 0.5;
          const right = Math.abs(x - ((passed % whole) / whole) * 100) < 1e-6 && Math.abs(opacity - (first + (1 - first) * Math.min(passed / whole, 1))) < 1e-6 && (ended === "ended") === passed >= whole;
          compared++;
          if (!right) wrong.push(`${start} + ${frame - Number(start)}, ${length}: ${x} ${opacity} ${ended}`);
        }
      }
      assert.ok(compared > STARTS * LENGTHS.length * 10);
      assert.deepEqual([wrong.length, wrong.slice(0, 5)], [0, []]);
    });
  }
}
