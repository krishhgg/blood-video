import { Easing, interpolate, measureSpring, spring } from "remotion";

// Every case calls one public function over many inputs. `call` is what a reader needs to repeat it.
export type Case = { id: string; call: string; options: unknown; inputs: number[]; run: (input: number) => unknown };

const grid = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => Number((from + i * step).toFixed(6)));

type EasingFunction = (t: number) => number;
const curves: [string, EasingFunction][] = [
  ["step0", Easing.step0],
  ["step1", Easing.step1],
  ["linear", Easing.linear],
  ["ease", Easing.ease],
  ["quad", Easing.quad],
  ["cubic", Easing.cubic],
  ["poly(4)", Easing.poly(4)],
  ["poly(2.5)", Easing.poly(2.5)],
  ["sin", Easing.sin],
  ["circle", Easing.circle],
  ["exp", Easing.exp],
  ["elastic()", Easing.elastic()],
  ["elastic(0)", Easing.elastic(0)],
  ["elastic(3)", Easing.elastic(3)],
  ["back()", Easing.back()],
  ["back(3)", Easing.back(3)],
  ["bounce", Easing.bounce],
  ["bezier(0.22, 0.61, 0.36, 1)", Easing.bezier(0.22, 0.61, 0.36, 1)],
  ["bezier(0.8, 0.22, 0.96, 0.65)", Easing.bezier(0.8, 0.22, 0.96, 0.65)],
  ["bezier(0.5, -0.6, 0.5, 1.6)", Easing.bezier(0.5, -0.6, 0.5, 1.6)],
  ["bezier(1, 0, 0, 1)", Easing.bezier(1, 0, 0, 1)],
  ["bezier(0, 0, 1, 1)", Easing.bezier(0, 0, 1, 1)],
  ["bezier(0.3, 0.3, 0.7, 0.7)", Easing.bezier(0.3, 0.3, 0.7, 0.7)],
];
const easingInputs = [-0.25, -0.05, ...grid(0, 1, 0.025), 1.05, 1.25];
const easingCases: Case[] = curves.flatMap(([name, curve]) =>
  (
    [
      [`Easing.${name}`, curve],
      [`Easing.in(Easing.${name})`, Easing.in(curve)],
      [`Easing.out(Easing.${name})`, Easing.out(curve)],
      [`Easing.inOut(Easing.${name})`, Easing.inOut(curve)],
    ] as [string, EasingFunction][]
  ).map(([call, run]) => ({ id: call, call: `${call}(input)`, options: null, inputs: easingInputs, run })),
);

type Extrapolate = "extend" | "clamp" | "wrap" | "identity";
type Options = { extrapolateLeft?: Extrapolate; extrapolateRight?: Extrapolate; posterize?: number; output?: "linear" | "perceptual-scale" };
const interpolation = (
  id: string,
  inputs: number[],
  inputRange: number[],
  outputRange: number[],
  options: Options = {},
  easing?: { name: string; value: EasingFunction | EasingFunction[] },
): Case => ({
  id: `interpolate ${id}`,
  call: "interpolate(input, inputRange, outputRange, options)",
  options: { inputRange, outputRange, ...options, ...(easing ? { easing: easing.name } : {}) },
  inputs,
  run: (input) => interpolate(input, inputRange, outputRange, { ...options, ...(easing ? { easing: easing.value } : {}) }),
});
const modes: Extrapolate[] = ["extend", "clamp", "wrap", "identity"];
const clamp: Options = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const wide = grid(-15, 45, 1.25);
const interpolateCases: Case[] = [
  ...modes.flatMap((extrapolateLeft) =>
    modes.map((extrapolateRight) =>
      interpolation(`${extrapolateLeft}/${extrapolateRight}`, wide, [0, 20], [3, 11], { extrapolateLeft, extrapolateRight }),
    ),
  ),
  interpolation("defaults", wide, [0, 20], [0, 1]),
  interpolation("four keyframes", grid(-5, 45, 1), [0, 10, 26, 35], [0, 1, 1, 0], clamp),
  interpolation("four keyframes extended", grid(-5, 45, 1), [0, 10, 26, 35], [0, 1, 0.5, 0]),
  interpolation("wrap over three keyframes", grid(-40, 80, 2.5), [0, 10, 30], [0, 100, 200], { extrapolateLeft: "wrap", extrapolateRight: "wrap" }),
  interpolation("falling output", wide, [0, 20], [260, -40], clamp),
  interpolation("negative and fractional ranges", grid(-1, 1, 0.05), [-0.7, -0.1, 0.35], [-2.5, 0.1, 9]),
  interpolation("flat output", wide, [0, 20], [5, 5]),
  interpolation("one keyframe", [-10, 0, 7, 10, 25], [7], [42]),
  interpolation("posterize 3", grid(-6, 24, 0.5), [0, 20], [0, 1], { posterize: 3 }),
  interpolation("posterize 2.5 clamped", grid(-6, 24, 0.5), [0, 20], [0, 1], { ...clamp, posterize: 2.5 }),
  interpolation("perceptual scale", grid(-5, 25, 1), [0, 20], [0, 1], { ...clamp, output: "perceptual-scale" }),
  interpolation("perceptual scale through zero", grid(-5, 25, 1), [0, 20], [-1, 2], { output: "perceptual-scale" }),
  interpolation("ease out cubic", grid(-5, 25, 0.5), [0, 20], [0, 1], clamp, { name: "Easing.out(Easing.cubic)", value: Easing.out(Easing.cubic) }),
  interpolation("ease out cubic extended", grid(-5, 25, 0.5), [0, 20], [0, 1], {}, { name: "Easing.out(Easing.cubic)", value: Easing.out(Easing.cubic) }),
  interpolation("bezier over keyframes", grid(-5, 105, 2.5), [0, 10, 40, 100], [0, 0.2, 0.6, 1], clamp, { name: "Easing.bezier(0.8, 0.22, 0.96, 0.65)", value: Easing.bezier(0.8, 0.22, 0.96, 0.65) }),
  interpolation("one easing per segment", grid(0, 200, 5), [0, 100, 200], [0, 1, 2], {}, { name: "[Easing.out(Easing.cubic), Easing.in(Easing.cubic)]", value: [Easing.out(Easing.cubic), Easing.in(Easing.cubic)] }),
  interpolation("odd inputs", [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0], [0, 20], [0, 1]),
  interpolation("odd inputs clamped", [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0], [0, 20], [0, 1], clamp),
  interpolation("error: lengths differ", [5], [0, 20], [0, 1, 2]),
  interpolation("error: input range repeats", [5], [0, 10, 10], [0, 1, 2]),
  interpolation("error: input range falls", [5], [20, 0], [0, 1]),
  interpolation("error: empty ranges", [5], [], []),
  interpolation("error: infinite input range", [5], [0, Number.POSITIVE_INFINITY], [0, 1]),
  interpolation("error: infinite output range", [5], [0, 10], [0, Number.POSITIVE_INFINITY]),
  interpolation("error: posterize 0", [5], [0, 10], [0, 1], { posterize: 0 }),
];

type SpringOptions = Omit<Parameters<typeof spring>[0], "frame">;
const springFrames = [-5, -1, -0.5, 0, 0.25, 0.5, ...grid(1, 45, 1), 50, 60, 75, 90, 120, 300];
const springCase = (id: string, options: SpringOptions, inputs = springFrames): Case => ({
  id: `spring ${id}`,
  call: "spring({ frame: input, ...options })",
  options,
  inputs,
  run: (frame) => spring({ frame, ...options }),
});
const configs = {
  default: {},
  "damping 200": { damping: 200 },
  "damping 18, stiffness 110": { damping: 18, stiffness: 110 },
  "damping 16, stiffness 90, mass 0.9": { damping: 16, stiffness: 90, mass: 0.9 },
  "damping 20 (critical)": { damping: 20 },
  "damping 3": { damping: 3 },
  "mass 3": { mass: 3 },
  "stiffness 300": { stiffness: 300 },
  "overshootClamping": { damping: 6, overshootClamping: true },
};
const springCases: Case[] = [
  ...Object.entries(configs).flatMap(([name, config]) => [24, 25, 29.97, 30, 60].map((fps) => springCase(`${name}, ${fps} fps`, { fps, config }))),
  springCase("from 100 to 20", { fps: 30, from: 100, to: 20 }),
  springCase("from 5 to 5", { fps: 30, from: 5, to: 5 }),
  springCase("overshootClamping, falling", { fps: 30, from: 1, to: 0, config: { damping: 6, overshootClamping: true } }),
  springCase("durationInFrames 20", { fps: 30, durationInFrames: 20, config: { damping: 200 } }),
  springCase("durationInFrames 40, bouncy", { fps: 30, durationInFrames: 40 }),
  springCase("durationInFrames 20, rest threshold 0.05", { fps: 30, durationInFrames: 20, durationRestThreshold: 0.05 }),
  springCase("reverse", { fps: 30, reverse: true }),
  springCase("reverse, durationInFrames 25", { fps: 30, reverse: true, durationInFrames: 25 }),
  springCase("delay 10", { fps: 30, delay: 10 }),
  springCase("delay 7.5", { fps: 30, delay: 7.5 }),
  springCase("delay, reverse and durationInFrames", { fps: 30, delay: 8, reverse: true, durationInFrames: 25, from: 2, to: 6 }),
  springCase("error: damping 0", { fps: 30, config: { damping: 0 } }, [0, 5]),
  springCase("error: damping -1", { fps: 30, config: { damping: -1 } }, [0, 5]),
  springCase("error: fps 0", { fps: 0 }, [0, 5]),
];
const measureCases: Case[] = Object.entries(configs).flatMap(([name, config]) =>
  [undefined, 0.001, 0.05].map((threshold) => ({
    id: `measureSpring ${name}, threshold ${threshold ?? "default"}`,
    call: "measureSpring({ fps: input, ...options })",
    options: { config, ...(threshold === undefined ? {} : { threshold }) },
    inputs: [24, 25, 29.97, 30, 60],
    run: (fps: number) => measureSpring({ fps, config, ...(threshold === undefined ? {} : { threshold }) }),
  })),
);

export const groups: Record<string, Case[]> = {
  easing: easingCases,
  interpolate: interpolateCases,
  spring: [...springCases, ...measureCases],
};
