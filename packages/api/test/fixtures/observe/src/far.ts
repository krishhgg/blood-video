// The same question as in edges.ts, far from the start of the composition, where rounding errors are larger.
// Drawn from fixed seeds, and recorded only after the code was finished. See the README.
import type { Case, Tree } from "./evaluate.ts";

export interface FarSet {
  cases: Case[];
  trees: Tree[];
  /** The first of the 60 frames to look at. */
  first: number;
}

function draw(seed: number, first: number): FarSet {
  let state = seed;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const whole = (low: number, high: number) => Math.floor(low + next() * (high - low + 1));
  /** `start` is counted in tenths or hundredths of a frame, so that the sums below are exact. */
  const chain = (depth: number, start: number, unit: number, id: string): Tree => {
    const isFar = start >= (first - 100) * unit;
    // Goes to the far frames in one step from anywhere, or stays near the start for one more level.
    const goes = !isFar && (depth === 0 || next() < 0.6);
    const begins = goes ? first * unit + (next() < 0.5 ? whole(1, 40) * unit : whole(-20 * unit, 40 * unit)) : depth === 0 ? (first + whole(1, 40)) * unit : start + whole(-8 * unit, 15 * unit);
    const ends = (Math.max(Math.floor(begins / unit), first) + whole(1, 25)) * unit;
    const timing = { from: (begins - start) / unit, ...(next() < 0.8 ? { durationInFrames: (ends - begins) / unit } : {}), layout: "none" };
    return ["Sequence", timing, ["Probe", { id }], ...(depth > 0 ? [chain(depth - 1, begins, unit, `${id}a`)] : [])];
  };
  return { cases: [], first, trees: Array.from({ length: 150 }, () => chain(whole(0, 4), 0, next() < 0.6 ? 10 : 100, "a")) };
}

export const far = { far1000: draw(20270401, 1000), far10000: draw(20270402, 10_000), far100000: draw(20270403, 100_000) };
