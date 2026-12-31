// Animations that a project or a package hands to the browser: element.animate(), KeyframeEffect and Animation, by the time of the video.
// Only for what can be mixed number by number. Everything else is an error with its name. Only if the time follows the video.
// The rules are those of https://www.w3.org/TR/web-animations-1/ (WA below) and https://www.w3.org/TR/css-easing-2/.
// What `motion` asks for, and what Chrome shows, is in test/observed-animations.json.
import { EVERY_NUMBER, isUnknown, isUnsure, limitsOf, trimmed } from "./animation-values.ts";
import { Easing } from "./easing.ts";
import { elementOf } from "./element.ts";
import { videoTime } from "./environment.ts";
import { sheetText } from "./host.ts";
import { missingFunction } from "./missing-function.ts";
import { note, problem, refuse } from "./problem.ts";
import { cssName } from "./style.ts";
import { type HostElement, HostText } from "./tree.ts";
import { SAME } from "./video-time.ts";

type Values = Record<string, unknown>;
const FIX = "Calculate the value from useCurrentFrame(), and give it to the element in its style.";
const stop = (what: string, why = "this part of an animation is not supported"): never => refuse("browserGlobal", what, why, FIX);

// ---- Easing.

type Curve = (at: number) => number;
/** How steep the straight line is that goes on from the start. The end is the same, seen from there. Recorded for 15 curves, see animation-values.ts. */
const slopeOf = (x1: number, y1: number, x2: number, y2: number) => (x1 > 0 ? y1 / x1 : y1 !== 0 ? 0 : x2 > 0 ? y2 / x2 : y2 === 0 ? 1 : 0);
/** https://www.w3.org/TR/css-easing-2/#cubic-bezier-easing-functions. Unlike Easing.bezier(), it goes on before 0 and after 1. */
function bezier(x1: number, y1: number, x2: number, y2: number): Curve {
  const inside = Easing.bezier(x1, y1, x2, y2);
  const [start, end] = [slopeOf(x1, y1, x2, y2), slopeOf(1 - x2, 1 - y2, 1 - x1, 1 - y1)];
  return (at) => (at < 0 ? at * start : at > 1 ? 1 + (at - 1) * end : inside(at));
}
const WORDS: Record<string, Curve> = { linear: (at) => at, ease: bezier(0.25, 0.1, 0.25, 1), "ease-in": bezier(0.42, 0, 1, 1), "ease-out": bezier(0, 0, 0.58, 1), "ease-in-out": bezier(0.42, 0, 0.58, 1) };
const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const CURVE = new RegExp(`^(cubic-bezier|linear)\\(\\s*(${NUMBER}(?:\\s*,\\s*${NUMBER})*)\\s*\\)$`, "i");
function curveOf(given: unknown): Curve {
  const text = String(given).trim();
  const word = WORDS[text.toLowerCase()];
  if (word !== undefined) return word;
  const [, name, list] = CURVE.exec(text) ?? [];
  const numbers = (list ?? "").split(",").map(Number);
  const [x1, y1, x2, y2] = numbers as [number, number, number, number];
  if (name?.toLowerCase() === "cubic-bezier" && numbers.length === 4 && [x1, x2].every((x) => x >= 0 && x <= 1)) return bezier(x1, y1, x2, y2);
  // https://www.w3.org/TR/css-easing-2/#the-linear-easing-function: without percentages, all stops are equally far from each other.
  if (name?.toLowerCase() === "linear" && numbers.length > 1) {
    const last = numbers.length - 1;
    return (at) => {
      const from = Math.min(Math.max(Math.floor(at * last), 0), last - 1);
      return numbers[from]! + (numbers[from + 1]! - numbers[from]!) * (at * last - from);
    };
  }
  return stop(`the easing ${text}`, "this easing is not supported in an animation");
}

// ---- Keyframes.

/** Those that `motion` gives to a browser. */
const PROPERTIES = ["opacity", "transform", "filter", "clip-path"];
/** A share in percent is the same as a number: https://www.w3.org/TR/css-color-4/#transparency */
const opacityOf = (text: string): string => (new RegExp(`^${NUMBER}%$`, "i").test(text) ? written(Number(text.slice(0, -1)) / 100) : text);
interface Keyframe {
  at: number;
  value: string;
  curve: Curve;
}
/** Every value of an object with lists, such as { opacity: [0, 1], offset: [0, 1] }. https://www.w3.org/TR/web-animations-1/#processing-a-keyframes-argument */
function keyframesOf(given: unknown): Map<string, Keyframe[]> {
  if (Object(given) !== given || Symbol.iterator in (given as object)) return stop("animate() with a list of keyframes", "only an object with a list for each property is supported");
  const { offset, easing, composite, ...properties } = given as Values;
  if (composite !== undefined && composite !== "replace" && composite !== "auto") stop(`composite: ${String(composite)}`);
  const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);
  const curves = easing === undefined ? [WORDS["linear"]!] : listOf(easing).map(curveOf);
  return new Map(
    Object.entries(properties).flatMap(([key, value]): [string, Keyframe[]][] => {
      // Only names of JavaScript count, such as clipPath. A browser leaves this one out.
      if (/^[^-].*-/.test(key)) return [];
      const { name } = cssName(key);
      if (!PROPERTIES.includes(name)) stop(`${key} in animate()`, `only ${PROPERTIES.join(", ")} are supported in it`);
      const values = listOf(value);
      const places = offset === undefined || offset === null ? values.map((_, i) => (values.length === 1 ? 1 : i / (values.length - 1))) : listOf(offset).map(Number);
      const isRising = places.every((at, i) => at >= (places[i - 1] ?? 0) && at <= 1);
      if (places.length !== values.length || !isRising) stop(`offset: ${String(offset)}`, "each keyframe needs an offset from 0 to 1, in rising order");
      // A browser leaves out what CSS does not know, and shows the style below if nothing is left.
      const list = values.map((one, i) => ({ at: places[i]!, value: trimmed(String(one)), curve: curves[i % curves.length]! })).filter((one) => !isUnknown(name, one.value));
      return list.length === 0 ? [] : [[name, list.map((one) => ({ ...one, value: name === "opacity" ? opacityOf(one.value) : one.value }))]];
    }),
  );
}

/** Functions whose numbers are not mixed one by one, and colours. https://www.w3.org/TR/css-transforms-2/#interpolation-of-transform-functions */
const NOT_BY_NUMBER = /matrix|perspective|rotate3d|#|rgb|hsl|hwb|lab|lch|color|var\(|calc|url|path|polygon|shape/i;
/** 0.1 + 0.2 without its last digits, and never with an exponent. */
const written = (value: number) => String(Math.abs(value) < 1e-6 ? 0 : Number(value.toFixed(9)));
function mix(name: string, a: string, b: string, part: number): string {
  if (a === b) return a;
  const [before, after] = [a, b].map((text) => (text.match(EVERY_NUMBER) ?? []).map(Number)) as [number[], number[]];
  const [form, other] = [a, b].map((text) => text.replace(EVERY_NUMBER, "0").replace(/\s+/g, " "));
  if (form !== other || NOT_BY_NUMBER.test(a) || isUnsure(a) || isUnsure(b) || before.length === 0) return stop(`${name} from ${a} to ${b} in animate()`, "only values with the same functions and units in the same order can be mixed");
  // A spring goes past its end. A filter and a shape hold what was given at the limits too, before it is mixed, but an opacity does not.
  const limits = limitsOf(name, a);
  const hold = (value: number, at: number) => Math.min(Math.max(value, limits[at]![0]), limits[at]![1]);
  const given = name === "opacity" ? (value: number) => value : hold;
  let i = -1;
  return a.replace(EVERY_NUMBER, () => {
    i++;
    const [from, to] = [given(before[i]!, i), given(after[i]!, i)];
    return written(hold(from + (to - from) * part, i));
  });
}

// ---- Timing.

interface Timing {
  delay: number;
  endDelay: number;
  duration: number;
  iterations: number;
  direction: string;
  fill: string;
  curve: Curve;
}
const EMPTY = { iterationStart: 0, iterationComposite: "replace", composite: "replace", id: "", pseudoElement: null } as Values;
function timingOf(given: unknown): Timing {
  const options = (typeof given === "number" ? { duration: given } : (given ?? {})) as Values;
  const { delay = 0, endDelay = 0, duration = 0, iterations = 1, direction = "normal", fill = "auto", easing = "linear", ...more } = options;
  for (const [name, value] of Object.entries(more)) if (name !== "id" && value !== undefined && value !== EMPTY[name]) stop(`${name} in animate()`);
  const numbers = { delay, endDelay, duration: duration === "auto" ? 0 : duration, iterations } as Record<"delay" | "endDelay" | "duration" | "iterations", number>;
  // https://www.w3.org/TR/web-animations-1/#dom-animationeffect-updatetiming
  for (const [name, value] of Object.entries(numbers)) {
    if (typeof value !== "number" || Number.isNaN(value) || (name !== "iterations" && !Number.isFinite(value)) || (!/delay/i.test(name) && value < 0)) throw new TypeError(`${name} is not valid: ${String(value)}`);
  }
  if (!["normal", "reverse", "alternate", "alternate-reverse"].includes(String(direction))) throw new TypeError(`direction is not valid: ${String(direction)}`);
  if (!["auto", "none", "forwards", "backwards", "both"].includes(String(fill))) throw new TypeError(`fill is not valid: ${String(fill)}`);
  return { ...numbers, direction: String(direction), fill: String(fill), curve: curveOf(easing) };
}
const activeOf = ({ duration, iterations }: Timing) => (duration === 0 || iterations === 0 ? 0 : duration * iterations);
const endOf = (timing: Timing) => Math.max(0, timing.delay + activeOf(timing) + timing.endDelay);

/** WA 4.8.3 to 4.10: how far it is at this time, or null if it has no effect then. */
function progressOf(timing: Timing, given: number): number | null {
  const { delay, duration, iterations, direction, fill, curve } = timing;
  const [active, end] = [activeOf(timing), endOf(timing)];
  // 1.1 * 1000 is a little more than 1100, so what is as good as an edge is one.
  const time = [delay, delay + active, end].find((edge) => Math.abs(given - edge) < SAME) ?? given;
  const isBefore = time < Math.max(Math.min(delay, end), 0);
  const isAfter = !isBefore && time >= Math.max(Math.min(delay + active, end), 0);
  if (isBefore ? !["backwards", "both"].includes(fill) : isAfter && !["forwards", "both"].includes(fill)) return null;
  const inside = isBefore ? Math.max(time - delay, 0) : time === delay + active ? active : isAfter ? Math.max(Math.min(time - delay, active), 0) : time - delay;
  const rounds = duration === 0 ? (isBefore ? 0 : iterations) : inside / duration;
  const overall = Math.abs(rounds - Math.round(rounds)) * duration < SAME ? Math.round(rounds) : rounds;
  const rest = overall === Infinity ? 0 : overall % 1;
  // At the end of a round it is at 1, and not at the start of a next one that does not come.
  const simple = rest === 0 && !isBefore && inside === active && iterations !== 0 ? 1 : rest;
  const round = isAfter && iterations === Infinity ? Infinity : simple === 1 ? Math.floor(overall) - 1 : Math.floor(overall);
  const isOdd = round !== Infinity && round % 2 === 1;
  const isBack = direction === "reverse" || (direction === "alternate" && isOdd) || (direction === "alternate-reverse" && !isOdd);
  return curve(isBack ? 1 - simple : simple);
}

/** All that Chrome 161.0.8219.4 has on them, recorded on Linux arm64. Any other name is not there, as in a browser. */
const ANIMATION = "constructor currentTime effect finished id oncancel onfinish onremove overallProgress pending playState playbackRate rangeEnd rangeStart ready replaceState startTime timeline";
const ANIMATION_METHODS = "addEventListener cancel commitStyles dispatchEvent finish pause persist play removeEventListener reverse updatePlaybackRate when";
const EFFECT = "composite constructor pseudoElement target";
const EFFECT_METHODS = "getComputedTiming getKeyframes getTiming setKeyframes updateTiming";
const EVENT = "AT_TARGET BUBBLING_PHASE CAPTURING_PHASE NONE bubbles cancelBubble cancelable composed constructor currentTarget currentTime defaultPrevented eventPhase returnValue srcElement target timeStamp timelineTime type";
const EVENT_METHODS = "composedPath initEvent preventDefault stopImmediatePropagation stopPropagation";
/** For the end of a prototype chain. What a browser has and we do not is an error with its name, also when it is only read. */
function others(name: string, all: string, methods: string): object {
  const parts = methods.split(" ");
  const known = new Set([...all.split(" "), ...parts]);
  // Packages look whether a method is there. Only a use is an error.
  const missing = Object.fromEntries(parts.map((part) => [part, missingFunction(`${name}.${part}`, "this part of an animation is not supported", FIX)]));
  return new Proxy(Object.prototype, {
    get: (target, part, receiver) => (typeof part === "string" && Object.hasOwn(missing, part) ? missing[part] : known.has(String(part)) && part !== "constructor" ? stop(`${name}.${String(part)}`) : (Reflect.get(target, part, receiver) as unknown)),
    set: (_, part, value, receiver) => (known.has(String(part)) ? stop(`${name}.${String(part)} =`) : Reflect.defineProperty(receiver as object, part, { value, writable: true, enumerable: true, configurable: true })),
    has: (target, part) => known.has(String(part)) || part in target,
  });
}

/** Whether there may be an edge or a letter in it. Where a style sheet has a say, only the renderer knows. */
const PAINTS = /^(?:background|border|outline|box-shadow)/;
const mayPaint = (node: HostElement): boolean => sheetText !== "" || /^(?:img|svg|canvas|video|hr)$/i.test(node.tag) || node.writable.style.names.some((name) => PAINTS.test(name)) || node.shownChildren.some((one) => (one instanceof HostText ? one.text.trim() !== "" : mayPaint(one)));

export class KeyframeEffect {
  readonly #node: HostElement;
  readonly #keyframes: Map<string, Keyframe[]>;
  readonly #timing: Timing;
  constructor(target: unknown, keyframes: unknown, options?: unknown) {
    this.#node = elementOf(target) ?? stop("new KeyframeEffect() without an element");
    this.#keyframes = keyframesOf(keyframes);
    this.#timing = timingOf(options);
  }
  static nodeOf = (effect: KeyframeEffect): HostElement => effect.#node;
  static endOf = (effect: KeyframeEffect): number => endOf(effect.#timing);
  /** While a browser moves a scale by itself, it paints edges and letters in another way than in a picture that stands still. Recorded: docs/css.md. */
  static tellScale(effect: KeyframeEffect): void {
    const scales = (effect.#keyframes.get("transform") ?? []).map(({ value }) => (value.match(/scale[^)]*/gi) ?? []).join());
    if (new Set(scales).size < 2 || activeOf(effect.#timing) === 0 || !mayPaint(effect.#node)) return;
    const message = "a script scales this element with animate(), as motion does, so the picture may differ while the scale runs. A browser paints the edges of boxes and letters in another way then. The picture before and after it is not meant";
    note(problem("mayDiffer", "scale in animate()", message, "Look at edges and letters while it runs. If they matter, calculate the scale from useCurrentFrame(), and give it to the element in its style.", effect.#node.source, "warning"));
  }
  /** The value of each property at this time. */
  static valuesOf(effect: KeyframeEffect, time: number): [string, string][] {
    const at = progressOf(effect.#timing, time);
    if (at === null) return [];
    return [...effect.#keyframes].map(([name, list]) => {
      if (list.length < 2 || list[0]!.at !== 0 || list.at(-1)!.at !== 1) return stop(`${name} in animate()`, "it needs a value at the start and one at the end");
      // The last one that has begun, but never the end itself. A spring goes past both ends.
      const from = Math.max(list.findLastIndex((one, i) => one.at <= at + 1e-9 && i < list.length - 1 && one.at < 1), 0);
      const [a, b] = [list[from]!, list[from + 1]!];
      return [name, mix(name, a.value, b.value, b.at === a.at ? 1 : a.curve((at - a.at) / (b.at - a.at)))];
    });
  }
}
Object.setPrototypeOf(KeyframeEffect.prototype, others("KeyframeEffect", EFFECT, EFFECT_METHODS));

// ---- Animations.

/** In the order in which they were made. Of two for one property, the later one counts: WA 5.4.2. */
const running = new Set<Animation>();
/** The elements that show one. */
let shown = new Set<HostElement>();
/** The time of `document.timeline`. Recorded with Chrome's own clock, 20 of 20 pages: between two animation frames it stands still, also for a timer. */
const now = () => videoTime!.shown;
let made = 0;

export class Animation {
  readonly #effect: KeyframeEffect;
  readonly #number = ++made;
  #start: number | null = null;
  /** It begins with the next picture. Recorded as above: from a timer that is the next animation frame, and from an animation frame it is this one. */
  #isPending = false;
  /** Whether `onfinish` has been called for this run. */
  #hasEnded = false;
  /** How often, since the last animation frame. */
  #cancels = 0;
  onfinish: unknown = null;
  oncancel: unknown = null;
  constructor(effect: unknown, timeline?: unknown) {
    if (!(effect instanceof KeyframeEffect)) stop("new Animation() without a KeyframeEffect");
    if (timeline !== undefined) stop("the timeline of an animation");
    this.#effect = effect as KeyframeEffect;
  }
  get effect(): object {
    return this.#effect;
  }
  get startTime(): number | null {
    return this.#start;
  }
  /** Also in the past. WA 4.4.5: it then runs, also if nobody has called play(). */
  set startTime(given: unknown) {
    if (typeof given !== "number" || !Number.isFinite(given)) stop(`startTime = ${String(given)}`);
    this.#start = given as number;
    this.#isPending = false;
    this.#hasEnded = false;
    // At its start and not in a picture: whoever renders only later frames has to say the same.
    KeyframeEffect.tellScale(this.#effect);
    // It keeps its place in the order.
    if (!running.has(this)) {
      const all = [...running, this].sort((a, b) => a.#number - b.#number);
      running.clear();
      for (const one of all) running.add(one);
    }
  }
  begin(): void {
    this.startTime = now();
    if (videoTime!.now !== now()) [this.#start, this.#isPending] = [null, true];
  }
  /** How long it runs. The one place that says so, for its value, its state and its events. Null if it does not run. */
  get #passed(): number | null {
    return this.#isPending ? 0 : this.#start === null ? null : videoTime!.since(this.#start);
  }
  get #isOver(): boolean {
    return this.#passed !== null && this.#passed >= KeyframeEffect.endOf(this.#effect) - SAME;
  }
  get currentTime(): number | null {
    return this.#passed === null ? null : this.#isOver ? KeyframeEffect.endOf(this.#effect) : this.#passed;
  }
  get playState(): string {
    return this.#passed === null ? "idle" : this.#isOver ? "finished" : "running";
  }
  cancel(): void {
    if (this.#start === null && !this.#isPending) return;
    this.#start = null;
    this.#isPending = false;
    this.#cancels++;
  }

  /** Whether the next animation frame changes anything for it. */
  static waits = (one: Animation): boolean => one.#cancels > 0 || one.#isPending || !one.#hasEnded;
  /**
   * What is to be called in an animation frame, before the callbacks of requestAnimationFrame(). WA 4.4.18. Of two that end in one frame, the one
   * that was made first comes first, also if it ends later: recorded as above.
   */
  static events(): (() => void)[] {
    const calls: (() => void)[] = [];
    const call = (one: Animation, name: "onfinish" | "oncancel") => () => {
      const run = one[name];
      if (typeof run === "function") (run as (this: unknown, event: object) => void).call(one, Object.create(others(`the event of ${name}`, EVENT, EVENT_METHODS)) as object);
    };
    for (const one of [...running]) {
      if (one.#isPending) [one.#start, one.#isPending] = [now(), false];
      if (one.#cancels > 0) {
        if (one.#start === null && !one.#isPending) running.delete(one);
        for (; one.#cancels > 0; one.#cancels--) calls.push(call(one, "oncancel"));
      } else if (!one.#hasEnded && one.#isOver) {
        one.#hasEnded = true;
        calls.push(call(one, "onfinish"));
      }
    }
    return calls;
  }
  /** Puts the values of this moment over the styles of the elements. */
  static show(): void {
    if (running.size === 0 && shown.size === 0) return;
    const values = new Map<HostElement, Map<string, string>>();
    for (const one of running) {
      const passed = one.#passed;
      if (passed === null) continue;
      const node = KeyframeEffect.nodeOf(one.#effect);
      for (const [name, value] of KeyframeEffect.valuesOf(one.#effect, passed)) values.set(node, (values.get(node) ?? new Map<string, string>()).set(name, value));
    }
    for (const node of shown) if (!values.has(node)) node.animate(null);
    for (const [node, all] of values) node.animate(all);
    shown = new Set(values.keys());
  }
}
Object.setPrototypeOf(Animation.prototype, others("Animation", ANIMATION, ANIMATION_METHODS));

/** https://www.w3.org/TR/web-animations-1/#dom-animatable-animate */
export function animate(element: unknown, keyframes: unknown, options?: unknown): Animation {
  const { timeline, ...timing } = (Object(options) === options ? options : { duration: options ?? 0 }) as Values;
  const animation = new Animation(new KeyframeEffect(element, keyframes, timing), timeline);
  animation.begin();
  return animation;
}
export const animationEvents = { areWaiting: (): boolean => [...running].some(Animation.waits), take: Animation.events };
export const showAnimations = (): void => Animation.show();
