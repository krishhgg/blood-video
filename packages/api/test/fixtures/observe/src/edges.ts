// Sequences with fractional times that begin and end exactly on a frame of the composition, where the last digit decides.
// Drawn from fixed seeds, and recorded only after the code was finished. See the README.
import type { Case, Tree } from "./evaluate.ts";

function draw(seed: number, count: number): { cases: Case[]; trees: Tree[] } {
  let state = seed;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const whole = (low: number, high: number) => Math.floor(low + next() * (high - low + 1));
  /** In tenths or hundredths of a frame, so that the sums below are exact. */
  const chain = (depth: number, start: number, unit: number, id: string): Tree => {
    const from = depth === 0 ? whole(1, 40) * unit - start : whole(-8 * unit, 15 * unit);
    const begins = start + from;
    const ends = (Math.floor(begins / unit) + whole(1, 25)) * unit;
    const timing = { from: from / unit, ...(next() < 0.8 ? { durationInFrames: (ends - begins) / unit } : {}), layout: "none" };
    return ["Sequence", timing, ["Probe", { id }], ...(depth > 0 ? [chain(depth - 1, begins, unit, `${id}a`)] : [])];
  };
  return { cases: [], trees: Array.from({ length: count }, () => chain(whole(1, 4), 0, next() < 0.7 ? 10 : 100, "a")) };
}

export const edges = draw(20270301, 200);
export const edges2 = draw(20270302, 200);
