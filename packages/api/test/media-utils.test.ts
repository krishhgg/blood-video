// @remotion/media-utils. observed-visualize.json holds what version 4.0.552 returned for the sounds of sound() below.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { getAudioData, useAudioData, visualizeAudio } from "../src/media-utils.ts";
import { takeNoted } from "../src/problem.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { frame, Replayer } from "./engine-host.ts";

interface Call { kind: string; length: number; amp: number; seed: number; sampleRate: number; fps: number; frame: number; numberOfSamples: number; smoothing: boolean; result: number[] | "throws" }
const observed: Call[] = JSON.parse(readFileSync(new URL("observed-visualize.json", import.meta.url), "utf8"));

/** Only + - * / and %, so that every engine makes the same sounds as the recording. */
function sound({ kind, length, amp, seed }: Pick<Call, "kind" | "length" | "amp" | "seed">): Float32Array {
  let state = seed;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const kinds: Record<string, (i: number) => number> = {
    noise: () => (random() * 2 - 1) * amp,
    saw: (i) => (((i % seed) / seed) * 2 - 1) * amp,
    square: (i) => (i % (2 * seed) < seed ? amp : -amp),
    clicks: () => (random() < 0.02 ? (random() * 2 - 1) * amp : 0),
    constant: () => amp,
    silence: () => 0,
  };
  return Float32Array.from({ length }, (_, i) => kinds[kind]!(i));
}
const data = (channelWaveforms: Float32Array[], sampleRate = 48000) => ({ channelWaveforms, sampleRate, durationInSeconds: channelWaveforms[0]!.length / sampleRate, numberOfChannels: channelWaveforms.length, resultId: "own", isRemote: false });

test("visualizeAudio() returns what was recorded", () => {
  let threw = 0;
  for (const { result, sampleRate, fps, frame, numberOfSamples, smoothing, ...of } of observed) {
    const call = () => visualizeAudio({ audioData: data([sound(of)], sampleRate), fps, frame, numberOfSamples, smoothing });
    const name = JSON.stringify({ ...of, sampleRate, fps, frame, numberOfSamples, smoothing });
    if (result === "throws") {
      threw++;
      assert.throws(call, RangeError, name);
      continue;
    }
    const bars = call();
    assert.equal(bars.length, result.length, name);
    // The file holds 12 digits.
    bars.forEach((bar, i) => assert.ok(Math.abs(bar - result[i]!) < 1e-11, `${name}, bar ${i}: ${bar}, recorded ${result[i]}`));
  }
  assert.deepEqual([observed.length, threw], [250, 41]);
});

test("visualizeAudio() takes the first channel, smooths by itself and says what is wrong", () => {
  const noise = sound({ kind: "noise", length: 9000, amp: 1, seed: 7 });
  const silent = new Float32Array(9000);
  const options = { fps: 30, frame: 3, numberOfSamples: 8 };
  const bars = visualizeAudio({ audioData: data([noise]), ...options });
  assert.deepEqual(visualizeAudio({ audioData: data([noise, silent]), ...options }), bars);
  assert.deepEqual(visualizeAudio({ audioData: data([silent, noise]), ...options }), new Array(8).fill(0));
  assert.deepEqual(visualizeAudio({ audioData: data([noise]), ...options, smoothing: true, optimizeFor: "speed" }), bars);
  assert.notDeepEqual(visualizeAudio({ audioData: data([noise]), ...options, smoothing: false }), bars);
  // A copy by spreading keeps the samples, one through JSON does not.
  assert.deepEqual(visualizeAudio({ audioData: { ...data([noise]) }, ...options }), bars);
  assert.throws(() => visualizeAudio({ audioData: JSON.parse(JSON.stringify(data([noise]))), ...options }), /lost its length/);
  assert.throws(() => visualizeAudio({ audioData: data([noise]), ...options, numberOfSamples: 0.5 }), /power of two/);
  assert.throws(() => visualizeAudio({ audioData: null as never, ...options }), /needs audioData/);
  assert.throws(() => visualizeAudio({ audioData: data([Float32Array.from([...noise, NaN])]), ...options }), /sample 9000 is NaN/);
  assert.throws(() => visualizeAudio({ audioData: data([noise]), ...options, fps: 0 }), /above 0/);
  assert.deepEqual(takeNoted(), []);
});

test("visualizeAudio() gives silence for a frame that is no finite number", () => {
  // Recorded with version 4.0.552 in the same calls: only zeros, and no error.
  const audioData = data([sound({ kind: "noise", length: 9000, amp: 1, seed: 7 })]);
  for (const frame of [undefined as never, NaN, Infinity, -Infinity]) for (const smoothing of [true, false]) {
    assert.deepEqual(visualizeAudio({ audioData, frame, fps: 30, numberOfSamples: 8, smoothing }), new Array(8).fill(0), `${frame} ${smoothing}`);
  }
  assert.deepEqual(takeNoted(), []);
});

test("what needs the samples of a file is an error by name, also if it is caught", async () => {
  assert.throws(() => useAudioData("/a.wav"), /do not reach a project yet/);
  await assert.rejects(getAudioData("/a.wav"), /do not reach a project yet/);
  assert.throws(() => visualizeAudio({ audioData: data([new Float32Array(100)]), fps: 30, frame: 0, numberOfSamples: 8, dataOffsetInSeconds: 1 }), /dataOffsetInSeconds is not supported/);
  assert.deepEqual(takeNoted().map(({ code, feature }) => `${code} ${feature}`), ["useAudioData", "getAudioData", "visualizeAudio"].map((name) => `BV3003 ${name}() of @remotion/media-utils`));
});

test("a bundled project draws the same bars in V8 and in QuickJS", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-media-utils-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(
    join(root, "index.ts"),
    `// @ts-nocheck
    import { visualizeAudio } from "@remotion/media-utils";
    import { createElement } from "react";
    import { Composition, registerRoot, useCurrentFrame, useVideoConfig } from "remotion";
    const samples = Float32Array.from({ length: 16000 }, (_, i) => ((i % 61) / 61) * 2 - 1);
    const audioData = { channelWaveforms: [samples], sampleRate: 48000, durationInSeconds: 1 / 3, numberOfChannels: 1, resultId: "own", isRemote: false };
    const Bars = () => visualizeAudio({ audioData, frame: useCurrentFrame(), fps: useVideoConfig().fps, numberOfSamples: 64 }).map((bar) => bar.toFixed(9)).join(" ");
    registerRoot(() => createElement(Composition, { id: "Bars", component: Bars, width: 6, height: 4, fps: 30, durationInFrames: 9 }));`,
  );
  const text = await bundled(join(root, "index.ts"));
  const samples = Float32Array.from({ length: 16000 }, (_, i) => ((i % 61) / 61) * 2 - 1);
  const expected = visualizeAudio({ audioData: data([samples]), frame: 4, fps: 30, numberOfSamples: 64 }).map((bar) => bar.toFixed(9)).join(" ");
  const quick = await quickJsRealm();
  t.after(() => quick.dispose());
  for (const realm of [bareRealm(), quick]) {
    const answer = await frame(await load(realm, text), "Bars", 4);
    assert.deepEqual(answer.diagnostics, []);
    assert.equal(new Replayer().apply(answer.bytes).tree()[0]!.text, expected);
  }
});
