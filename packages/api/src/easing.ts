import { refuse } from "./problem.ts";
import { spring, type SpringConfig, springLength } from "./spring.ts";

export type EasingFunction = (t: number) => number;

// Sources. "Docs" is https://www.remotion.dev/docs/easing, and "recorded" is a value in test/observed-*.json or in
// fixtures/title-card/reference/. The docs say that this API is the same as the one of React Native. The formulas of elastic, back
// and bounce, with their numbers, are written from memory of React Native's public Easing (MIT). The others are general maths.
// All were compared with recorded values.

// Recorded, reference values: circle, bounce and bezier hold their end values outside 0 to 1.
const inside = (t: number) => Math.min(Math.max(t, 0), 1);
const square: EasingFunction = (t) => t * t;
const cube: EasingFunction = (t) => t * t * t;
const poly = (n: number): EasingFunction => (t) => Math.pow(t, n);

function bezier(x1: number, y1: number, x2: number, y2: number): EasingFunction {
  if (!(x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1)) throw new Error("bezier x values must be in [0, 1] range");
  // One coordinate of the curve from (0, 0) to (1, 1), as a polynomial in the curve parameter.
  const at = (p1: number, p2: number, s: number) => ((1 + 3 * p1 - 3 * p2) * s + (3 * p2 - 6 * p1)) * s * s + 3 * p1 * s;
  return (input) => {
    const x = inside(input);
    if ((x1 === y1 && x2 === y2) || x === 0 || x === 1 || Number.isNaN(x)) return x;
    // x(s) never falls between 0 and 1, so halving finds the parameter to the last bit.
    let low = 0;
    let high = 1;
    for (let step = 0; step < 60; step++) {
      const middle = (low + high) / 2;
      const reached = at(x1, x2, middle);
      if (reached === x) return at(y1, y2, middle);
      if (reached < x) low = middle;
      else high = middle;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

// Docs: the link under `ease` has these four numbers.
const ease = bezier(0.42, 0, 1, 1);

export interface EasingSpringConfig extends SpringConfig {
  durationRestThreshold?: number;
  allowTail?: boolean;
}

// Docs: "The spring is measured as if it takes 30 frames." Of how many frames per second is our choice, and it matches what was recorded.
const EASING_SPRING_FRAMES = 30;
const EASING_SPRING_FPS = 30;

export const Easing = {
  step0: (n: number): number => (n > 0 ? 1 : 0),
  step1: (n: number): number => (n >= 1 ? 1 : 0),
  linear: (t: number): number => t,
  ease: (t: number): number => ease(t),
  quad: square,
  cubic: cube,
  poly,
  sin: (t: number): number => 1 - Math.cos((t * Math.PI) / 2),
  circle: (t: number): number => 1 - Math.sqrt(1 - square(inside(t))),
  exp: (t: number): number => Math.pow(2, 10 * (t - 1)),
  elastic: (bounciness = 1): EasingFunction => (t) => 1 - cube(Math.cos((t * Math.PI) / 2)) * Math.cos(t * bounciness * Math.PI),
  back: (s = 1.70158): EasingFunction => (t) => t * t * ((s + 1) * t - s),
  bounce: (input: number): number => {
    const t = inside(input);
    // Four parabolas, each a quarter as high as the one before it.
    if (t < 1 / 2.75) return 7.5625 * t * t;
    const [centre, floor] = t < 2 / 2.75 ? [1.5 / 2.75, 0.75] : t < 2.5 / 2.75 ? [2.25 / 2.75, 0.9375] : [2.625 / 2.75, 0.984375];
    return 7.5625 * (t - centre) * (t - centre) + floor;
  },
  bezier,
  spring: ({ durationRestThreshold, allowTail, ...config }: EasingSpringConfig = {}): EasingFunction => {
    if (allowTail) refuse("apiPart", "Easing.spring({ allowTail })", "a spring that continues after its segment is not supported yet", "Remove allowTail, or animate this value with spring().");
    springLength("Easing.spring()", EASING_SPRING_FPS, config, durationRestThreshold); // Refuses here, where the project wrote it.
    return (t) => {
      // Recorded, development: both ends are exact, although the spring itself has not quite arrived.
      if (t <= 0 || t >= 1) return inside(t);
      return spring({
        frame: t * EASING_SPRING_FRAMES,
        fps: EASING_SPRING_FPS,
        config,
        durationInFrames: EASING_SPRING_FRAMES,
        ...(durationRestThreshold === undefined ? {} : { durationRestThreshold }),
      });
    };
  },
  in: (easing: EasingFunction): EasingFunction => easing,
  out: (easing: EasingFunction): EasingFunction => (t) => 1 - easing(1 - t),
  inOut: (easing: EasingFunction): EasingFunction => (t) => (t < 0.5 ? easing(t * 2) / 2 : 1 - easing((1 - t) * 2) / 2),
};
