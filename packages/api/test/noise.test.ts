// @remotion/noise. Our numbers are not those of Remotion, so observed-noise.json has only how the noise of version 4.0.552 moves: three
// measurements of 100,000 values each. measure-noise.mjs made them, and measures ours in the same way.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { problemsWhileLoading } from "../src/environment.ts";
import { noise2D, noise3D, noise4D, numbersOf } from "../src/noise.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { frame, type ReplayedNode, Replayer } from "./engine-host.ts";
// @ts-expect-error: a script without types, because it also runs beside an installed copy.
import { measure } from "./measure-noise.mjs";

interface Movement { smallest: number; largest: number; mean: number; spread: number; steps: number[][] }
const api = { noise2D, noise3D, noise4D };
type Name = keyof typeof api;
const observed: Record<Name, Movement[]> = JSON.parse(readFileSync(new URL("observed-noise.json", import.meta.url), "utf8"));
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

for (const [name, dimensions] of [["noise2D", 2], ["noise3D", 3], ["noise4D", 4]] as const) {
  // The limit of a step was 5% at first, and one step of noise3D() was 5.5% away. With twelve times 200 new seeds on both sides the largest
  // difference is 6%, at noise3D(), x and a step of 1. It is not chance, and not the version of simplex-noise: it comes from the random numbers.
  test(`${name}() moves like that of Remotion`, () => {
    const ours: Movement = measure(api[name], dimensions, 4);
    const theirs = observed[name];
    for (const [key, limit] of [["smallest", 0.03], ["largest", 0.03], ["mean", 0.01], ["spread", 0.01]] as const) {
      const expected = average(theirs.map((one) => one[key]));
      assert.ok(Math.abs(ours[key] - expected) <= limit, `${key}: ${ours[key]}, and Remotion ${expected}`);
    }
    assert.ok(ours.smallest >= -1 && ours.largest <= 1);
    ours.steps.forEach((steps, axis) => steps.forEach((step, at) => {
      const expected = average(theirs.map((one) => one.steps[axis]![at]!));
      assert.ok(Math.abs(step / expected - 1) <= 0.08, `axis ${axis}, step ${at}: ${step}, and Remotion ${expected}`);
    }));
  });
}

test("the numbers of a seed are those of xor128() that starts with its hash", () => {
  // Written again in another way: Node's SHA-256, and whole numbers of any size that are cut to 32 bits.
  const cut = (value: bigint) => value & 0xffffffffn;
  for (const seed of ["", "noise2D:s:a", "é 7"]) {
    const hash = createHash("sha256").update(seed, "utf8").digest();
    const state = [0, 4, 8, 12].map((at) => BigInt(hash.readUInt32BE(at)));
    const next = numbersOf(seed);
    for (let count = 0; count < 600; count++) {
      const t = cut(state[0]! ^ (state[0]! << 11n));
      state.push(cut(state[3]! ^ (state[3]! >> 19n) ^ t ^ (t >> 8n)));
      state.shift();
      assert.equal(next(), Number(state[3]) / 2 ** 32);
    }
  }
});

test("films keep their picture: these values may only change on purpose", () => {
  assert.equal(noise2D("my-seed", 32.1, 40.2), 0.11914991007810033);
  assert.equal(noise2D(7, 0.5, -3.25), -0.6775201672689148);
  assert.equal(noise3D("my-seed", 32.1, 40.2, 50.3), 0.1182070266995911);
  assert.equal(noise4D("my-seed", 32.1, 40.2, 50.3, 64.4), -0.8981975744096459);
});

test("a seed always gives the same noise, and each seed and function another one", () => {
  const before = api.noise2D("kept", 0.3, 0.4);
  for (let index = 0; index < 1200; index++) api.noise2D(`other ${index}`, 0.3, 0.4);
  assert.equal(api.noise2D("kept", 0.3, 0.4), before);
  const values = [before, api.noise2D("1", 0.3, 0.4), api.noise2D(1, 0.3, 0.4), api.noise2D("", 0.3, 0.4), api.noise3D("kept", 0.3, 0.4, 0), api.noise4D("kept", 0.3, 0.4, 0, 0)];
  assert.equal(new Set(values).size, values.length);
});

test("a seed of another type is an error, and all calls together give one warning", () => {
  for (const seed of [undefined, null, true, {}]) assert.throws(() => api.noise3D(seed as never, 0, 0, 0), /noise3D\(\) needs a number or a text as its seed/);
  const found = problemsWhileLoading().filter(({ code }) => code === "BV3017");
  assert.deepEqual(found.map(({ severity, feature, source }) => [severity, feature, source]), [["warning", "@remotion/noise", null]]);
});

test("gives the same values in both engines, in any order of the frames, and one warning", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-noise-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(
    join(root, "index.tsx"),
    `// @ts-nocheck
    import { noise2D, noise3D, noise4D } from "@remotion/noise";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    const Film = () => {
      const t = useCurrentFrame() / 10;
      return <p>{JSON.stringify([noise3D("x", 0.1, 0.2, t), noise2D(7, t, 0.5), noise4D("w", t, 0, 1, 2), noise2D("frame " + t, 0.3, 0.3)])}</p>;
    };
    registerRoot(() => <Composition id="Film" component={Film} width={6} height={4} fps={30} durationInFrames={9} />);`,
  );
  const script = await bundled(join(root, "index.tsx"));
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
  const expected = (at: number) => [api.noise3D("x", 0.1, 0.2, at / 10), api.noise2D(7, at / 10, 0.5), api.noise4D("w", at / 10, 0, 1, 2), api.noise2D(`frame ${at / 10}`, 0.3, 0.3)];
  for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
    const host = await load(realm, script);
    const replayer = new Replayer();
    for (const at of [5, 0, 8, 5]) {
      const { bytes, diagnostics } = await frame(host, "Film", at);
      assert.deepEqual(JSON.parse(textOf(replayer.apply(bytes).tree())), expected(at), `${engine}, frame ${at}`);
      assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV3017", "warning", "@remotion/noise"]]);
      assert.match(diagnostics[0]!.message, /not the same picture.* The first call was noise3D\(\) with the seed "x"/);
    }
  }
});
