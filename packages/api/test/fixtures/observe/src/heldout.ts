// Cases drawn from a fixed seed. Their results were recorded only after the code was finished. See the README.
import type { Case, Curve, Tree } from "./evaluate.ts";

let state = 0;
let fractions = 0;
let freezes = 0;
/** Starts the sequence again from this seed. */
export const restart = (seed: number) => void (state = seed);
/** Between 0 and 1, the same sequence everywhere: a 32-bit linear congruential generator, high bits first. */
function next(): number {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
}
export const between = (low: number, high: number, digits = 3) => Number((low + next() * (high - low)).toFixed(digits));
export const whole = (low: number, high: number) => Math.floor(low + next() * (high - low + 1));
export const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!;
export const maybe = <T>(chance: number, value: () => T): T | undefined => (next() < chance ? value() : undefined);
export const many = <T>(count: number, make: () => T): T[] => Array.from({ length: count }, make);
/** Leaves out the keys that were not chosen. */
export const given = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

export const springConfig = () =>
  given({
    damping: maybe(0.8, () => between(2, 60, 2)),
    mass: maybe(0.5, () => between(0.2, 4, 2)),
    stiffness: maybe(0.6, () => between(10, 400, 1)),
    overshootClamping: maybe(0.25, () => true),
  });

function curve(depth = 0): Curve {
  if (depth < 2 && next() < 0.45) return [pick(["in", "out", "inOut"]), curve(depth + 1)];
  const simple: (() => Curve)[] = [
    ...["linear", "ease", "quad", "cubic", "sin", "circle", "exp", "bounce", "step0", "step1"].map((name) => (): Curve => [name]),
    () => ["poly", between(0.5, 6, 2)],
    () => ["elastic", between(0, 4, 2)],
    () => ["back", between(-1, 4, 2)],
    () => ["spring", springConfig()],
    ...many(4, () => (): Curve => ["bezier", between(0, 1), between(-1, 2), between(0, 1), between(-1, 2)]),
  ];
  return pick(simple)();
}

function interpolation(): Case {
  const count = pick([2, 2, 3, 4, 6]);
  let at = between(-50, 50, 1);
  const inputRange = many(count, () => (at = Number((at + between(0.5, 30, 1)).toFixed(1))));
  const scale = pick([1, 1, 100, 1000]);
  const easing = maybe(0.6, () => (next() < 0.4 ? many(count - 1, () => curve()) : curve()));
  return {
    call: "interpolate",
    inputRange,
    outputRange: many(count, () => between(-scale, scale, 2)),
    options: given({
      extrapolateLeft: maybe(0.8, () => pick(["extend", "clamp", "wrap", "identity"])),
      extrapolateRight: maybe(0.8, () => pick(["extend", "clamp", "wrap", "identity"])),
      posterize: maybe(0.15, () => between(0.5, 8, 1)),
      output: maybe(0.15, () => "perceptual-scale"),
    }),
    ...(easing ? { easing } : {}),
    inputs: [...inputRange, ...many(14, () => between(inputRange[0]! - 40, inputRange[count - 1]! + 40, 2))],
  };
}

const springCase = (): Case => ({
  call: "spring",
  options: given({
    fps: pick([12, 23.976, 24, 25, 30, 50, 60, 120]),
    config: maybe(0.9, springConfig),
    from: maybe(0.4, () => between(-200, 200, 1)),
    to: maybe(0.4, () => between(-200, 200, 1)),
    durationInFrames: maybe(0.4, () => whole(2, 90)),
    durationRestThreshold: maybe(0.2, () => between(0.0005, 0.2, 4)),
    delay: maybe(0.3, () => whole(-10, 40)),
    reverse: maybe(0.3, () => true),
  }),
  vary: "frame",
  inputs: [...many(16, () => whole(-10, 130)), ...many(4, () => between(-3, 60, 2))],
});

const measureCase = (): Case => ({
  call: "measureSpring",
  options: given({ config: springConfig(), threshold: maybe(0.6, () => between(0.0005, 0.3, 4)) }),
  vary: "fps",
  inputs: [12, 23.976, 25, 30, 50, 60],
});

function sequence(id: string, depth: number): Tree {
  const timing = given({
    from: maybe(0.8, () => (next() < fractions ? between(-10, 30, 1) : whole(-15, 30))),
    durationInFrames: maybe(0.7, () => (next() < fractions ? between(1, 40, 1) : whole(1, 45))),
    trimBefore: maybe(0.15, () => whole(0, 20)),
    freeze: maybe(freezes, () => whole(0, 20)),
    layout: maybe(0.3, () => "none"),
  });
  return ["Sequence", timing, ["Probe", { id: `${id}a` }], ...(depth > 0 ? [sequence(`${id}b`, depth - 1)] : []), ...(next() < 0.3 ? [sequence(`${id}c`, 0)] : [])];
}

/** How many of each kind to draw, and how often a Sequence gets a time that is not a whole frame, or stands still. */
export function draw(seed: number, count: { easing: number; interpolate: number; spring: number; measure: number; trees: number }, fraction: number, freeze: number): { cases: Case[]; trees: Tree[] } {
  state = seed;
  fractions = fraction;
  freezes = freeze;
  const cases = [
    ...many(count.easing, (): Case => ({ call: "easing", curve: curve(), inputs: [0, 1, ...many(18, () => between(-0.3, 1.3, 4))] })),
    ...many(count.interpolate, interpolation),
    ...many(count.spring, springCase),
    ...many(count.measure, measureCase),
  ];
  return { cases, trees: many(count.trees, () => sequence("", whole(0, 3))) };
}

export const { cases, trees } = draw(20261228, { easing: 50, interpolate: 90, spring: 90, measure: 30, trees: 40 }, 0.1, 0.08);
