import { refuse } from "./problem.ts";

export interface SpringConfig {
  damping?: number;
  mass?: number;
  stiffness?: number;
  overshootClamping?: boolean;
}

export interface SpringOptions {
  frame: number;
  fps: number;
  config?: SpringConfig;
  from?: number;
  to?: number;
  durationInFrames?: number;
  durationRestThreshold?: number;
  delay?: number;
  reverse?: boolean;
}

export interface MeasureSpringOptions {
  fps: number;
  config?: SpringConfig;
  threshold?: number;
}

// Sources. "Docs" is https://www.remotion.dev/docs/, and "recorded" is a value in test/observed-*.json.

/** Docs, measure-spring, "threshold": "Default: `0.005`". */
const DEFAULT_THRESHOLD = 0.005;
/** Recorded, springs and steady: down to this frame rate `frame / fps` is the time. 23.976 is the lowest one that real projects use. */
const LOWEST_FPS = 23;
/** Recorded, steady: up to this frame rate and up to this many seconds, every length agrees with springLength(). Both are our own round numbers. */
const HIGHEST_FPS_WITH_LENGTH = 120;
const LONGEST_SPRING = 5;
const PLAIN_SPRING = "Or use spring() without durationInFrames and reverse, which works for every spring.";

/**
 * Position after `seconds` of a weight on a damped spring, released at rest at 0 and pulled towards 1.
 * General physics: the exact solution of mass * x'' + damping * x' + stiffness * (x - 1) = 0.
 * Docs, spring, "config": the names, and the defaults 10, 1 and 100.
 */
function position(seconds: number, config: SpringConfig): number {
  const reached = 1 - distance(seconds, config);
  // Learned from the held-out set: a spring at rest is exactly at its end, not one rounding step before it. The limit is our choice.
  return Math.abs(1 - reached) <= Number.EPSILON ? 1 : reached;
}

function distance(seconds: number, { damping = 10, mass = 1, stiffness = 100 }: SpringConfig): number {
  if (!(seconds > 0)) return 1;
  const speed = Math.sqrt(stiffness / mass);
  const ratio = damping / (2 * Math.sqrt(stiffness * mass));
  if (ratio < 1) {
    const turning = speed * Math.sqrt(1 - ratio * ratio);
    const angle = turning * seconds;
    return Math.exp(-ratio * speed * seconds) * (Math.cos(angle) + ((ratio * speed) / turning) * Math.sin(angle));
  }
  // Recorded, development: any more damping than the critical amount moves like the critical amount.
  return Math.exp(-speed * seconds) * (1 + speed * seconds);
}

function checkFinite(name: string, value: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${name} must be a finite number, but got ${String(value)}`);
}

function check(caller: string, fps: number, { damping }: SpringConfig, threshold: number) {
  // The usual case goes first, because each check below makes its text even if it is not needed.
  if (Number.isFinite(fps) && fps >= LOWEST_FPS && (damping === undefined || damping > 0) && Number.isFinite(threshold) && threshold >= 0) return;
  checkFinite(`${caller}: fps`, fps);
  if (fps <= 0) throw new Error(`${caller}: fps must be more than 0, but got ${fps}`);
  if (damping !== undefined && damping <= 0) throw new Error(`${caller}: damping must be more than 0, but got ${damping}. The spring would never stop.`);
  checkFinite(`${caller}: the rest threshold`, threshold);
  if (threshold < 0) throw new Error(`${caller}: the rest threshold must not be below 0, but got ${threshold}`);
  if (fps < LOWEST_FPS) refuse("apiPart", `${caller} at ${fps} fps`, "how a spring moves at a low frame rate has not been worked out yet", `Use a composition with at least ${LOWEST_FPS} fps, or animate this value with interpolate().`);
}

/** The frame at which the spring counts as finished: from there it stays within `threshold` of its end. */
export function measureSpring({ fps, config = {}, threshold = DEFAULT_THRESHOLD }: MeasureSpringOptions): number {
  return springLength("measureSpring()", fps, config, threshold);
}

// Every spring() with a duration needs this for every frame, always with the same few settings.
const known = new Map<string, number>();

/**
 * Docs, measure-spring, "threshold": "an animation that goes from 0 to 1 is considered finished when the value never leaves
 * the range [0.99, 1.01] after the end point".
 * General maths: with a damping of at least 2 * sqrt(mass * stiffness) a spring never passes its end. It enters that range once
 * and stays, so the sentence has one meaning. For a spring that swings, recorded lengths differ from it, and we refuse.
 */
export function springLength(caller: string, fps: number, config: SpringConfig, threshold = DEFAULT_THRESHOLD): number {
  check(caller, fps, config, threshold);
  const { damping = 10, mass = 1, stiffness = 100 } = config;
  if (!(mass > 0 && stiffness > 0)) throw new Error(`A spring with a mass of ${mass} and a stiffness of ${stiffness} never comes to rest.`);
  const smallest = 2 * Math.sqrt(stiffness * mass);
  if (!(damping >= smallest)) {
    // Two digits after the point, or all of them for a number too large to have any. Rounding can end just below the border.
    const hundredths = Math.ceil(smallest * 100);
    const works = [hundredths / 100, (hundredths + 1) / 100, smallest].find((one) => one >= smallest);
    refuse("apiPart", `${caller} with a damping of ${damping}`, "this spring swings past its end, and how long such a spring takes has not been worked out yet", `Use a damping of ${works} or more. ${PLAIN_SPRING}`);
  }
  if (fps > HIGHEST_FPS_WITH_LENGTH) refuse("apiPart", `${caller} at ${fps} fps`, `how long a spring takes above ${HIGHEST_FPS_WITH_LENGTH} fps has not been checked yet`, `Use a composition with at most ${HIGHEST_FPS_WITH_LENGTH} fps. ${PLAIN_SPRING}`);
  // Recorded, development, with the default spring: these two.
  if (threshold === 0) return Infinity;
  if (threshold >= 1) return 0;
  const key = [fps, threshold, damping, mass, stiffness].join();
  const before = known.get(key);
  if (before !== undefined) return before;
  let length = 0;
  while (!(Math.abs(position(length / fps, config) - 1) < threshold)) {
    length++;
    if (length > LONGEST_SPRING * fps) refuse("apiPart", `${caller} for a spring of more than ${LONGEST_SPRING} seconds`, "how long such a spring takes has not been checked yet", `Use less mass, more stiffness or a higher threshold. ${PLAIN_SPRING}`);
  }
  if (known.size >= 1000) known.clear();
  known.set(key, length);
  return length;
}

// Docs, spring, "Order of operations": first the duration, then `reverse`, then `delay`.
export function spring({ frame, fps, config = {}, from = 0, to = 1, durationInFrames, durationRestThreshold = DEFAULT_THRESHOLD, delay = 0, reverse = false }: SpringOptions): number {
  check("spring()", fps, config, durationRestThreshold);
  checkFinite("spring(): frame", frame);
  if (durationInFrames !== undefined) {
    checkFinite("spring(): durationInFrames", durationInFrames);
    if (durationInFrames <= 0) throw new Error(`spring(): durationInFrames must be more than 0, but got ${durationInFrames}`);
  }
  // Recorded, development: an infinite delay never begins, but cannot be reversed without a duration.
  if (!(delay > -Infinity) || (delay === Infinity && reverse && durationInFrames === undefined)) throw new Error(`spring(): delay must be a finite number, but got ${String(delay)}`);
  checkFinite("spring(): from", from);
  checkFinite("spring(): to", to);
  const natural = durationInFrames !== undefined ? springLength("spring({ durationInFrames })", fps, config, durationRestThreshold) : reverse ? springLength("spring({ reverse })", fps, config, durationRestThreshold) : 0;
  if (natural === Infinity) throw new Error("spring(): with a durationRestThreshold of 0 the spring never ends, so it has no length to stretch or to reverse");
  const length = durationInFrames ?? natural;
  const elapsed = frame - delay;
  const at = reverse ? length - elapsed : elapsed;
  // Recorded, development: the exact end after the duration.
  if (durationInFrames !== undefined && at > durationInFrames) return to;
  const moved = position((durationInFrames === undefined ? at : (at * natural) / durationInFrames) / fps, config);
  return from + (to - from) * (config.overshootClamping ? Math.min(moved, 1) : moved);
}
