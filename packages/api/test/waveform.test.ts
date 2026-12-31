// visualizeAudioWaveform() and createSmoothSvgPath(). observed-waveform.json holds what version 4.0.552 returned for the sounds of sound() below.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createSmoothSvgPath, visualizeAudioWaveform, type VisualizeAudioWaveformOptions } from "../src/media-utils.ts";

type Options = Omit<VisualizeAudioWaveformOptions, "audioData">;
interface Call extends Options { kind: string; length: number; amp: number; seed: number; sampleRate: number; result: number[] | "throws" }
const observed: { calls: Call[]; curves: { points: [number, number][]; d: string }[] } = JSON.parse(readFileSync(new URL("observed-waveform.json", import.meta.url), "utf8"));

/** Only + - * / and %, so that every engine makes the same sounds as the recording. */
function sound({ kind, length, amp, seed }: Pick<Call, "kind" | "length" | "amp" | "seed">): Float32Array {
  let state = seed;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const period = (seed % 97) + 3;
  const kinds: Record<string, (i: number) => number> = {
    noise: () => (random() * 2 - 1) * amp,
    saw: (i) => (((i % period) / period) * 2 - 1) * amp,
    clicks: () => (random() < 0.02 ? (random() * 2 - 1) * amp : 0),
  };
  return Float32Array.from({ length }, (_, i) => kinds[kind]!(i));
}
const data = (channelWaveforms: Float32Array[], sampleRate = 1000) => ({ channelWaveforms, sampleRate, durationInSeconds: 1, numberOfChannels: channelWaveforms.length, resultId: "own", isRemote: false });
const near = (got: number[], wanted: number[], name: string): void => {
  assert.equal(got.length, wanted.length, name);
  // The file holds 12 digits.
  got.forEach((value, i) => assert.ok(Math.abs(value - wanted[i]!) < 1e-11, `${name}, value ${i}: ${value}, recorded ${wanted[i]}`));
};

test("visualizeAudioWaveform() returns what was recorded", () => {
  const counts = { throws: 0, empty: 0, silent: 0, sound: 0 };
  for (const { kind, length, amp, seed, sampleRate, result, ...options } of observed.calls) {
    const call = () => visualizeAudioWaveform({ audioData: data([sound({ kind, length, amp, seed }), sound({ kind, length, amp, seed: seed + 1 })], sampleRate), ...options });
    const name = JSON.stringify({ kind, length, amp, seed, sampleRate, ...options });
    if (result === "throws") assert.throws(call, RangeError, name);
    else near(call(), result, name);
    counts[result === "throws" ? "throws" : result.length === 0 ? "empty" : result.every((value) => value === 0) ? "silent" : "sound"]++;
  }
  assert.deepEqual(counts, { throws: 2, empty: 4, silent: 5, sound: 109 });
});

test("visualizeAudioWaveform() at its limits", () => {
  // Recorded with version 4.0.552: a sound that rises by 1/1000 with each sample, and the same upside down as the second channel.
  const rising = Float32Array.from({ length: 1000 }, (_, i) => i / 1000);
  const both = data([rising, rising.map((sample) => 1 - sample)]);
  const options = { fps: 10, frame: 2, windowInSeconds: 0.04, numberOfSamples: 4 };
  const wave = (more: Partial<Options> = {}, audioData = both) => visualizeAudioWaveform({ audioData, ...options, ...more });
  near(wave(), [-0.184499999881, 0.194499999285, -0.204500001669, 0.214499998093], "usual");
  near(wave({ channel: 1 }), [-0.815500003099, 0.805499994755, -0.795500004292, 0.785500001907], "second channel");
  near(wave({ dataOffsetInSeconds: 0.1 }), [-0.0844999998808, 0.0945000000298, -0.104500000179, 0.114500000328], "offset");
  near(wave({ normalize: true }), [-0.860139867233, 0.906759911488, -0.953379969638, 1], "normalize");
  near(wave({ windowInSeconds: 5 }), [0, 0.0159200000179, -0.383679999995, 0], "a window larger than the sound");
  near(wave({ frame: 100, normalize: true }), [0, 0, 0, 0], "behind the sound");
  for (const nothing of [{ frame: NaN }, { frame: Infinity }, { frame: undefined as never }, { fps: 0 }, { fps: undefined as never }, { windowInSeconds: Infinity }, { windowInSeconds: undefined as never }, { numberOfSamples: undefined as never }, { numberOfSamples: NaN }, { numberOfSamples: 0 }, { numberOfSamples: -1 }]) assert.deepEqual(wave(nothing), [], JSON.stringify(nothing));
  // Neither a far frame nor a long window walks through what is not there. One step for each sample would never end, or take seconds.
  for (const frame of [9.1e13, 1e15, -1e15]) near(wave({ frame, normalize: true }), [0, 0, 0, 0], `frame ${frame}`);
  const long = wave({ windowInSeconds: 1e9, numberOfSamples: 3 });
  assert.ok(Math.abs(long[1]! * Math.floor(1e12 / 3) - 499.5) < 1e-3 && long[0] === 0 && long[2] === 0, `a long window: ${long}`);
  // Recorded: a sample that is NaN spoils its own value only, also with normalize.
  const broken = sound({ kind: "noise", length: 1000, amp: 1, seed: 5 });
  broken[185] = NaN;
  const [first, ...others] = wave({ normalize: true }, data([broken]));
  assert.ok(Number.isNaN(first));
  near(others, [1, -0.910541985726, 0.796410580367], "NaN");

  assert.throws(() => wave({ numberOfSamples: 41 }), /cannot make 41 values of 0.04 s/);
  for (const channel of [2, -1, 0.5, "1" as never]) assert.throws(() => wave({ channel }), /counted from 0/);
  assert.throws(() => wave({ dataOffsetInSeconds: NaN }), /dataOffsetInSeconds is NaN/);
  assert.throws(() => wave({}, { ...both, sampleRate: undefined as never }), /sampleRate is undefined/);
  assert.throws(() => wave({ numberOfSamples: 2.5 }), /whole number/);
  assert.throws(() => wave({}, JSON.parse(JSON.stringify(both))), /lost its length/);
  assert.throws(() => wave({}, null as never), /needs audioData/);
});

test("createSmoothSvgPath() returns what was recorded", () => {
  const number = /-?\d[\d.]*(?:e[-+]?\d+)?/g;
  for (const { points, d } of observed.curves) {
    const got = createSmoothSvgPath({ points: points.map(([x, y]) => ({ x, y })) });
    assert.equal(got.replace(number, "#"), d.replace(number, "#"));
    const size = Math.max(1, ...points.flat().map(Math.abs));
    const recorded = d.match(number)!.map(Number);
    got.match(number)!.forEach((value, i) => assert.ok(Math.abs(Number(value) - recorded[i]!) < 1e-12 * size, `${d}: number ${i} is ${value}`));
  }
  assert.equal(observed.curves.length, 24);
  // Recorded.
  assert.equal(createSmoothSvgPath({ points: [] }), "");
  assert.equal(createSmoothSvgPath({ points: [{ x: 1, y: 2 }] }), "M 1,2");
  assert.throws(() => createSmoothSvgPath({ points: [{ x: 1, y: 2 }, { x: NaN, y: 2 }] }), /point 1 is NaN, 2/);
  assert.throws(() => createSmoothSvgPath({} as never), /needs a list/);
});
