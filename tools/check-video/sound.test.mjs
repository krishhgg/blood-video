import assert from "node:assert/strict";
import { test } from "node:test";
import { gapIn, RATE, soundProblems } from "./sound.mjs";

/** One second: silence for 0.2 s, then another tone on each side, and silence again from 0.8 s on. */
const wanted = new Float32Array(RATE * 2);
for (let i = RATE * 0.2; i < RATE * 0.8; i++) {
  wanted[i * 2] = 0.4 * Math.sin((2 * Math.PI * 3000 * i) / RATE);
  wanted[i * 2 + 1] = 0.2 * Math.sin((2 * Math.PI * 500 * i) / RATE);
}
const changed = (change) => {
  const out = Float32Array.from(wanted);
  change(out);
  return soundProblems(out, wanted).map((text) => text.split(",")[0]);
};

test("the right sound passes, also if it is off by a little", () => {
  assert.deepEqual(soundProblems(wanted, wanted), []);
  assert.deepEqual(changed((s) => s.forEach((v, i) => (s[i] = v * 1.09))), []);
  assert.deepEqual(changed((s) => s.forEach((_, i) => (s[i] += i % 4 < 2 ? 0.005 : -0.005))), []);
});

test("each fault of a sound is found where it is", () => {
  assert.deepEqual(changed((s) => s.forEach((v, i) => (s[i] = v * 1.11))), ["left: 30 parts of 20 ms are wrong", "right: 30 parts of 20 ms are wrong"]);
  assert.deepEqual(changed((s) => s.copyWithin(2, 0)), ["left: 30 parts of 20 ms are wrong"]);
  assert.deepEqual(changed((s) => s.fill(0, RATE, RATE + 1920)), ["left: 1 parts of 20 ms are wrong", "right: 1 parts of 20 ms are wrong"]);
  // A tone where the left side is silent.
  const [tone] = soundProblems(Float32Array.from(wanted, (v, i) => (i < 1920 && i % 2 === 0 ? 0.05 : v)), wanted);
  assert.equal(tone, "left: 1 parts of 20 ms are wrong, the first at 0.00 s: loudness 0.050 where it is silent");
  const sides = Float32Array.from(wanted, (_, i) => wanted[i ^ 1]);
  assert.equal(soundProblems(sides, wanted).length, 2);
});

test("a sound that is too short or too long is wrong", () => {
  assert.deepEqual(soundProblems(wanted.subarray(0, -2), wanted), ["the sound has 47999 samples, not 48000"]);
  assert.deepEqual(soundProblems(new Float32Array(RATE * 2 + 2), new Float32Array(RATE * 2)), ["the sound has 48001 samples, not 48000"]);
});

test("a gap between packets and a late start are found", () => {
  assert.equal(gapIn([-0.007, 0.013, 0.033, 0.053]), undefined);
  assert.equal(gapIn([-0.007, 0.013, 0.034]), undefined);
  assert.equal(gapIn([-0.007, 0.013, 0.053]), "packet 2 of the sound is at 0.053 s, and not 20 ms after the one before");
  assert.equal(gapIn([0.013, 0.033]), "the sound begins at 0.013 s");
  assert.equal(gapIn([-0.02, 0]), "the sound begins at -0.02 s");
  assert.equal(gapIn([]), "the sound begins at undefined s");
});

test("the packets of AAC are 1024 samples long and may begin 2112 samples before 0", () => {
  const times = Array.from({ length: 50 }, (_, i) => Number(((i * 1024 - 2112) / RATE).toFixed(6)));
  const gap = (list) => gapIn(list, 1024 / RATE, 0.0441);
  assert.equal(gap(times), undefined);
  assert.match(gap(times.toSpliced(20, 1)), /^packet 20 of the sound/);
  assert.match(gap(times.map((t) => t - 0.001)), /^the sound begins at -0\.045 s$/);
  // Opus begins later, and its packets are shorter.
  assert.match(gapIn(times), /^the sound begins at/);
});
