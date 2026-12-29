// Written by hand to find how far a begin or an end may be from a frame and still count as being on it.
// Each group moves one time by 1, 2, 3 ... 16 steps, where a step is the distance between two neighbouring numbers of that size.
import type { FarSet } from "./far.ts";
import type { Tree } from "./evaluate.ts";

const step = (size: number) => 2 ** (Math.floor(Math.log2(size)) - 52);
const steps = Array.from({ length: 16 }, (_, i) => i + 1);
const probe: Tree = ["Probe", { id: "a" }];
const sequence = (timing: object, inner: Tree): Tree => ["Sequence", { ...timing, layout: "none" }, inner];

/** Begins and ends just after `frame`. */
const near = (frame: number): Tree[] =>
  steps.flatMap((count) => {
    const off = count * step(frame);
    return [sequence({ from: frame + off }, probe), sequence({ durationInFrames: frame + off }, probe), sequence({ from: 5 }, sequence({ from: frame - 5 + off }, probe))];
  });
/** The same near frame 10, but inside a Sequence that began long before the composition. */
const before = (long: number): Tree[] =>
  steps.flatMap((count) => {
    const off = count * step(long + 10);
    return [sequence({ from: -long }, sequence({ from: long + 10 + off }, probe)), sequence({ from: -long, durationInFrames: long + 10 + off }, probe)];
  });

const set = (first: number, trees: Tree[]): FarSet => ({ cases: [], first, trees });
export const margin = {
  margin0: set(0, [...near(10), ...near(15), ...near(17), ...before(1000), ...before(100_000)]),
  margin1000: set(1000, near(1010)),
  margin100000: set(100_000, near(100_010)),
};
