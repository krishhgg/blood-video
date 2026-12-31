// Cases as data, and the one function that runs them. The observation project runs it with the installed Remotion,
// and our tests run it with our own API. It imports nothing, so both sides share this exact file.

/** `Easing.out(Easing.poly(4))` is ["out", ["poly", 4]]. */
export type Curve = [name: string, ...args: unknown[]];
export type Case =
  | { call: "easing"; curve: Curve; inputs: Value[] }
  | { call: "interpolate"; inputRange: Value[]; outputRange: Value[]; options?: Record<string, unknown>; easing?: Curve | Curve[]; inputs: Value[] }
  | { call: "spring" | "measureSpring"; options: Record<string, unknown>; vary: string; inputs: Value[] }
  | { call: "interpolateColors"; inputRange: Value[]; outputRange: unknown[]; options?: Record<string, unknown>; easing?: Curve | Curve[]; inputs: Value[] }
  | { call: "timingLength"; timing: [name: string, options?: Record<string, unknown>]; inputs: Value[] }
  | { call: "timingProgress"; timing: [name: string, options?: Record<string, unknown>]; fps: number; inputs: Value[] }
  | { call: "staticFile"; inputs: unknown[] };
/** JSON has no NaN, infinities, negative zero or undefined, so these are written as "#NaN" and so on. */
export type Value = number | string;
export type Observed = Case & { outputs: unknown[] };

type Easings = Record<string, (...args: never[]) => unknown>;
export interface Api {
  Easing: object;
  interpolate: (...args: never[]) => unknown;
  interpolateColors: (...args: never[]) => unknown;
  spring: (...args: never[]) => unknown;
  measureSpring: (...args: never[]) => unknown;
  staticFile: (...args: never[]) => unknown;
  linearTiming: (...args: never[]) => unknown;
  springTiming: (...args: never[]) => unknown;
}
export interface Timing {
  getDurationInFrames(options: { fps: number }): number;
  getProgress(options: { frame: number; fps: number }): number;
}

const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const SPECIAL: [string, unknown][] = [["IMAGE", PIXEL], ["#NaN", NaN], ["#Infinity", Infinity], ["#-Infinity", -Infinity], ["#-0", -0], ["#undefined", undefined]];

export function plain(value: unknown): unknown {
  const special = SPECIAL.find(([, known]) => Object.is(known, value));
  if (special) return special[0];
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]));
  return value;
}

export function real(value: unknown): unknown {
  const special = SPECIAL.find(([name]) => name === value);
  if (special) return special[1];
  if (Array.isArray(value)) return value.map(real);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, real(inner)]));
  return value;
}

const MAKERS = ["poly", "elastic", "back", "bezier", "spring", "in", "out", "inOut"];

function curveOf(easing: Easings, [name, ...args]: Curve): (t: number) => unknown {
  const member = easing[name] as (...args: unknown[]) => unknown;
  if (!MAKERS.includes(name)) return member;
  return member(...args.map((arg) => (Array.isArray(arg) ? curveOf(easing, arg as Curve) : real(arg)))) as (t: number) => unknown;
}

function run(api: Api, item: Case, input: unknown): unknown {
  const easing = api.Easing as Easings;
  const call = (name: keyof Omit<Api, "Easing">, ...args: unknown[]) => (api[name] as (...args: unknown[]) => unknown)(...args);
  switch (item.call) {
    case "easing":
      return curveOf(easing, item.curve)(input as number);
    case "interpolate":
    case "interpolateColors": {
      const curve = item.easing && (typeof item.easing[0] === "string" ? curveOf(easing, item.easing as Curve) : (item.easing as Curve[]).map((one) => curveOf(easing, one)));
      return call(item.call, input, real(item.inputRange), real(item.outputRange), { ...(real(item.options ?? {}) as object), ...(curve ? { easing: curve } : {}) });
    }
    case "spring":
    case "measureSpring": {
      // "config.damping" varies one part of the configuration.
      const options = real(structuredCopy(item.options)) as Record<string, unknown>;
      const [outer = "", inner] = item.vary.split(".");
      if (inner === undefined) options[outer] = input;
      else options[outer] = { ...(options[outer] as object), [inner]: input };
      return call(item.call, options);
    }
    case "timingLength":
      return timingOf(api, item.timing).getDurationInFrames({ fps: input as number });
    case "timingProgress":
      return timingOf(api, item.timing).getProgress({ frame: input as number, fps: item.fps });
    case "staticFile":
      return call("staticFile", input);
  }
}

/** ["linear", options] and ["spring", options]. "own" goes from one number to another in even steps. */
export function timingOf(api: Pick<Api, "Easing" | "linearTiming" | "springTiming">, [name, given = {}]: [name: string, options?: Record<string, unknown>]): Timing {
  const options = real(given) as Record<string, unknown>;
  if (options["easing"]) options["easing"] = curveOf(api.Easing as Easings, options["easing"] as Curve);
  if (name !== "own") return ((name === "linear" ? api.linearTiming : api.springTiming) as (options: unknown) => Timing)(options);
  const { frames, from = 0, to = 1 } = options as { frames: number; from?: number; to?: number };
  return { getDurationInFrames: () => frames, getProgress: ({ frame }) => from + ((to - from) * frame) / frames };
}

const structuredCopy = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

export const observe = (api: Api, item: Case): unknown[] =>
  item.inputs.map((input) => {
    try {
      return plain(run(api, item, real(input)));
    } catch {
      return { error: true }; // Only that it failed. The wording belongs to whoever threw it.
    }
  });

/** A tree of components as data: [name, props, ...children]. "Probe" shows what the timing hooks return, and "#list" is an array of its children. */
export type Tree = [name: string, props?: Record<string, unknown> | null, ...children: (Tree | string | null)[]];

export function build(createElement: (...args: never[]) => unknown, parts: Record<string, unknown>, [name, props, ...children]: Tree): unknown {
  const create = createElement as (...args: unknown[]) => unknown;
  const prepare = parts[`#${name}`] as ((props: object) => object) | undefined;
  const given = real(props ?? {}) as object;
  return create(parts[name] ?? name, prepare ? prepare(given) : given, ...children.map((child) => {
    if (typeof child === "string" || child === null) return child;
    if (child[0] !== "#list") return build(createElement, parts, child);
    return (child.slice(2) as Tree[]).map(([name, props, ...inner], key) => build(createElement, parts, [name, { ...props, key }, ...inner]));
  }));
}
