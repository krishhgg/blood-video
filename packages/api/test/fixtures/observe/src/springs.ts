// A held-out set for spring() and measureSpring() as they are now: from 23 fps on, and lengths of up to 5 seconds.
// This choice was committed before anything was recorded. It uses no result of our own code: a case whose length turns out
// to be more than 5 seconds stays in the set, and the test counts it as refused.
import type { Case } from "./evaluate.ts";
import { between, given, many, maybe, pick, restart, springConfig, whole } from "./heldout.ts";

restart(20270315);

const RATES = [23, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120, 144, 240];
const threshold = () => maybe(0.5, () => between(0.0005, 0.1, 4));
const lengths = (config: Record<string, unknown>, inputs: number[]): Case => ({ call: "measureSpring", options: given({ config, threshold: threshold() }), vary: "fps", inputs });

/** Swings many times before it rests. */
const lowDamping = () => ({ damping: between(1.5, 8, 2), mass: between(0.2, 1.5, 2), stiffness: between(50, 400, 1) });
/** From 0.8 to 1.2 times the damping at which a spring stops swinging. */
function nearCritical() {
  const [mass, stiffness] = [between(0.2, 4, 2), between(10, 400, 1)];
  return { damping: Number((2 * Math.sqrt(mass * stiffness) * between(0.8, 1.2)).toFixed(3)), mass, stiffness };
}

const motion = (config: () => Record<string, unknown>, rates: number[]): Case => ({
  call: "spring",
  options: given({
    fps: pick(rates),
    config: config(),
    from: maybe(0.3, () => between(-200, 200, 1)),
    to: maybe(0.3, () => between(-200, 200, 1)),
    durationInFrames: maybe(0.5, () => whole(2, 200)),
    durationRestThreshold: threshold(),
    delay: maybe(0.2, () => whole(-10, 40)),
    reverse: maybe(0.4, () => true),
  }),
  vary: "frame",
  inputs: [...many(16, () => whole(-10, 300)), ...many(4, () => between(-3, 120, 2))],
});

export const cases: Case[] = [
  ...many(100, () => lengths(springConfig(), RATES)),
  ...many(200, () => lengths(lowDamping(), [120])),
  ...many(50, () => lengths(lowDamping(), RATES)),
  ...many(50, () => lengths(nearCritical(), RATES)),
  ...many(80, () => motion(springConfig, RATES)),
  ...many(40, () => motion(lowDamping, [60, 120, 240])),
];
export const trees = [];

// The second set: are lengths at 59.94 and 60 fps right for thresholds of up to the default, 0.005? It was chosen after the set
// above had been recorded, and committed before it was recorded itself. If one length differs, lengths above 50 fps are refused.
restart(20270401);

/** Every order of size is equally likely. */
const wide = (low: number, high: number) => Number(Math.exp(between(Math.log(low), Math.log(high), 6)).toPrecision(4));
const anySpring = (low: number, high: number, most: number, inputs: number[]): Case => ({
  call: "measureSpring",
  options: given({ config: { damping: between(low, high, 2), mass: wide(0.05, 5), stiffness: wide(5, 1000) }, threshold: maybe(0.75, () => between(0.0005, most, 5)) }),
  vary: "fps",
  inputs,
});
export const springs60 = { cases: [...many(1000, () => anySpring(0.5, 6, 0.005, [59.94, 60])), ...many(1000, () => anySpring(6, 80, 0.005, [59.94, 60]))], trees: [] };

// The third set: the same wide range at the frame rates where lengths are still returned, with any threshold up to 0.1. It was
// chosen after lengths at 60 fps had turned out to be wrong, and committed before it was recorded.
restart(20270402);
const COMMON = [23.976, 24, 25, 29.97, 30, 48, 50];
export const springs50 = { cases: [...many(1000, () => anySpring(0.5, 6, 0.1, COMMON)), ...many(1000, () => anySpring(6, 80, 0.1, COMMON))], trees: [] };

// The fourth set decides whether lengths are returned at all: only up to 50 fps, with a damping of 6 or more, a threshold of up to
// 0.1 and up to 5 seconds. It was committed before it was recorded. If one length differs, every length is refused, and the
// limits are not moved to fit.
restart(20270403);
const anyThreshold = () => maybe(0.75, () => (pick([true, false]) ? between(0.0005, 0.1, 5) : wide(0.0005, 0.1)));
const limited = (damping: number, mass: number, stiffness: number, threshold = anyThreshold()): Case => ({ call: "measureSpring", options: given({ config: { damping, mass, stiffness }, threshold }), vary: "fps", inputs: COMMON });
/** Swings, and comes within the threshold after about 4 to 5.3 seconds: general maths, the swings shrink like exp(-damping * t / (2 * mass)). */
function nearFiveSeconds(): Case {
  const threshold = wide(0.0005, 0.1);
  const damping = between(6, 10, 2);
  const mass = Math.min(5, Number(((damping * between(4, 5.3)) / (2 * Math.log(1 / threshold))).toFixed(4)));
  return limited(damping, mass, wide(Math.max(5, (damping * damping) / mass), 1000), threshold);
}
const SMALL_AND_LARGE = { mass: [[0.05, 1], [1, 5]], stiffness: [[5, 100], [100, 1000]] } as const;
export const limits = {
  cases: [
    ...SMALL_AND_LARGE.mass.flatMap((mass) => SMALL_AND_LARGE.stiffness.flatMap((stiffness) => many(300, () => limited(between(6, 8, 3), wide(...mass), wide(...stiffness))))),
    ...many(600, () => limited(6, wide(0.05, 5), wide(5, 1000))),
    ...many(300, () => limited(wide(6, 200), wide(0.05, 5), wide(5, 1000), 0.1)),
    ...many(100, () => limited(6, wide(0.05, 5), wide(5, 1000), 0.1)),
    ...many(500, nearFiveSeconds),
    ...many(900, () => limited(wide(6, 200), wide(0.05, 5), wide(5, 1000))),
  ],
  trees: [],
};

// The fifth set, for springs that never pass their end: a damping of at least 2 * sqrt(mass * stiffness), which is general maths.
// Such a spring enters the documented range once and stays. It was committed before it was recorded. Only if every value agrees
// is the length of such a spring returned.
restart(20270404);
const RATES_120 = [23, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];
const border = (mass: number, stiffness: number) => 2 * Math.sqrt(mass * stiffness);
const roundedUp = (value: number) => Math.ceil(value * 10000) / 10000;
const lowThreshold = () => (pick([true, false]) ? between(0.0001, 0.1, 5) : wide(0.0001, 0.1));

/** A mass and a stiffness for a spring that comes within the threshold after about 4 to 5.3 seconds, by general maths. */
function slow(threshold: number): [mass: number, stiffness: number] {
  let far = 1;
  while ((1 + far) * Math.exp(-far) > threshold) far += 0.01;
  const speed = far / between(4, 5.3);
  const mass = wide(Math.min(5, 5 / (speed * speed)), 5);
  return [mass, Math.max(5, Number((mass * speed * speed).toPrecision(4)))];
}

type Kind = "at" | "just above" | "far above";
function neverPasses(kind: Kind): { config: Record<string, number>; threshold: number | undefined } {
  const threshold = maybe(0.8, lowThreshold);
  // Squares whose roots have few binary digits, so that the border is a number without any rounding.
  if (kind === "at" && pick([true, false])) {
    const [p, q] = [whole(2, 17) / 8, whole(3, 31)];
    return { config: { damping: 2 * p * q, mass: p * p, stiffness: q * q }, threshold };
  }
  const [mass, stiffness] = pick([1, 2, 3, 4, 5]) === 1 ? slow(threshold ?? 0.005) : [wide(0.05, 5), wide(5, 1000)];
  const times = kind === "at" ? 1 : kind === "just above" ? between(1, 1.05, 5) : wide(1.05, 20);
  return { config: { damping: roundedUp(border(mass, stiffness) * times), mass, stiffness }, threshold };
}

const KINDS: Kind[] = ["at", "just above", "far above"];
export const steady = {
  cases: [
    ...KINDS.flatMap((kind) =>
      many(1100, (): Case => {
        const { config, threshold } = neverPasses(kind);
        return { call: "measureSpring", options: given({ config, threshold }), vary: "fps", inputs: RATES_120 };
      }),
    ),
    ...KINDS.flatMap((kind) =>
      many(250, (): Case => {
        const { config, threshold } = neverPasses(kind);
        const way = pick(["duration", "reverse", "both"]);
        return {
          call: "spring",
          options: given({
            fps: pick(RATES_120),
            config: { ...config, ...(pick([1, 2, 3, 4]) === 1 ? { overshootClamping: true } : {}) },
            from: maybe(0.3, () => between(-200, 200, 1)),
            to: maybe(0.3, () => between(-200, 200, 1)),
            durationInFrames: way === "reverse" ? undefined : whole(2, 200),
            durationRestThreshold: threshold,
            delay: maybe(0.2, () => whole(-10, 40)),
            reverse: way === "duration" ? undefined : true,
          }),
          vary: "frame",
          inputs: [...many(12, () => whole(-10, 250)), ...many(4, () => between(-3, 100, 2))],
        };
      }),
    ),
  ],
  trees: [],
};
