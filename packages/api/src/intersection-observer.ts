// IntersectionObserver, if the time follows the video and the host says which part of an element is in view. engine.ts calls
// intersectionStep() in every frame of the video, after the calls of ResizeObserver. Only the page can be the root.
// https://w3c.github.io/IntersectionObserver/. What Chrome says is in test/fixtures/observers/.
import { classString } from "./kinds.ts";
import { exception } from "./exception.ts";
import { elementOf } from "./element.ts";
import { pageSize, videoTime } from "./environment.ts";
import { refuse } from "./problem.ts";
import { type Box, FixedRect, sizeOf, visiblePartOf } from "./sizes.ts";
import type { HostElement } from "./tree.ts";

const NAME = "IntersectionObserver";
interface Observation {
  target: object;
  node: HostElement;
  /** How many thresholds were reached when it was told last, or -1. */
  last: number;
}
interface Seen {
  target: object;
  time: number;
  root: Box;
  box: Box;
  part: Box | null;
  ratio: number;
  isIn: boolean;
}
/** As in a browser, its parts cannot be written. */
class Entry {
  readonly #seen: Seen;
  readonly #rects: readonly [root: FixedRect, box: FixedRect, part: FixedRect];
  constructor(seen: Seen) {
    this.#seen = seen;
    this.#rects = [new FixedRect(seen.root), new FixedRect(seen.box), new FixedRect(seen.part ?? [0, 0, 0, 0])];
  }
  get target() { return this.#seen.target; }
  get time() { return this.#seen.time; }
  get rootBounds() { return this.#rects[0]; }
  get boundingClientRect() { return this.#rects[1]; }
  get intersectionRect() { return this.#rects[2]; }
  get isIntersecting() { return this.#seen.isIn; }
  get intersectionRatio() { return this.#seen.ratio; }
  /** Only for trackVisibility, which is an error here. */
  get isVisible() { return false; }
}

interface Length {
  value: number;
  isShare: boolean;
}
/** Top, right, bottom and left. https://w3c.github.io/IntersectionObserver/#parse-a-margin */
function marginFrom(text: string): [Length, Length, Length, Length] {
  const all = text.split(/[ \t\n\r\f]+/).filter((one) => one !== "").map((one): Length => {
    const [, value, unit] = /^([+-]?(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?)(px|%)$/i.exec(one) ?? [];
    if (value === undefined) throw exception("rootMargin must be specified in pixels or percent.", "SyntaxError", 12);
    return { value: Number(value), isShare: unit === "%" };
  });
  if (all.length > 4) throw exception("rootMargin has more than four lengths.", "SyntaxError", 12);
  const [top = { value: 0, isShare: false }, right = top, bottom = top, left = right] = all;
  return [top, right, bottom, left];
}
/** https://w3c.github.io/IntersectionObserver/#initialize-a-new-intersectionobserver, steps 5 to 7. Chrome has numbers of 32 bits. */
function thresholdsFrom(given: unknown): readonly number[] {
  const all = (Object(given) === given && Symbol.iterator in (given as object) ? [...(given as Iterable<unknown>)] : [given]).map(Number);
  if (!all.every(Number.isFinite)) throw new TypeError(`${NAME}: a threshold must be a number`);
  if (all.some((one) => one < 0 || one > 1)) throw new RangeError(`${NAME}: a threshold must be from 0 to 1`);
  return Object.freeze(all.length === 0 ? [0] : all.map(Math.fround).sort((a, b) => a - b));
}
/** Null if they do not even touch. An edge in common counts. */
function common([ax, ay, aw, ah]: Box, [bx, by, bw, bh]: Box): Box | null {
  const [x, y, right, bottom] = [Math.max(ax, bx), Math.max(ay, by), Math.min(ax + aw, bx + bw), Math.min(ay + ah, by + bh)];
  return right < x || bottom < y ? null : [x, y, right - x, bottom - y];
}

let made = 0;
/** Those that watch something, or still have something to tell. */
const active = new Set<IntersectionObserver>();
let orderOf: (observer: IntersectionObserver) => number;
let isDone: (observer: IntersectionObserver) => boolean;
let look: (observer: IntersectionObserver, page: Box, time: number) => boolean;
let tell: (observer: IntersectionObserver) => boolean;

export class IntersectionObserver {
  static {
    Object.defineProperties(this.prototype, classString("IntersectionObserver"));
  }
  readonly #run: (entries: object[], observer: IntersectionObserver) => unknown;
  readonly #order = made++;
  readonly #margin: [Length, Length, Length, Length];
  readonly #thresholds: readonly number[];
  #observations: Observation[] = [];
  #entries: Entry[] = [];
  static {
    orderOf = (observer) => observer.#order;
    isDone = (observer) => observer.#observations.length === 0 && observer.#entries.length === 0;
    look = (observer, page, time) => observer.#look(page, time);
    // https://w3c.github.io/IntersectionObserver/#notify-intersection-observers-algo
    tell = (observer) => {
      const entries = observer.takeRecords();
      if (entries.length === 0) return false;
      try {
        Reflect.apply(observer.#run, observer, [entries, observer]);
      } catch (error) {
        (globalThis as unknown as { reportError: (error: unknown) => void }).reportError(error);
      }
      return true;
    };
  }
  constructor(run: unknown, options?: unknown) {
    if (typeof run !== "function") throw new TypeError(`${NAME} needs a function`);
    this.#run = run as (entries: object[], observer: IntersectionObserver) => unknown;
    const { root = null, rootMargin = "", threshold = 0, scrollMargin, trackVisibility = false } = Object(options ?? {}) as { root?: unknown; rootMargin?: unknown; threshold?: unknown; scrollMargin?: unknown; trackVisibility?: unknown };
    if (root !== null) {
      if (elementOf(root) === null && root !== (globalThis as { document?: unknown }).document) throw new TypeError(`${NAME}: root must be an element`);
      refuse("browserGlobal", `new ${NAME}() with a root`, "it can only be compared with the page here", "Leave out root.");
    }
    if (scrollMargin !== undefined || trackVisibility) refuse("browserGlobal", `new ${NAME}() with ${trackVisibility ? "trackVisibility" : "scrollMargin"}`, "this option is not supported", "Leave it out.");
    this.#margin = marginFrom(String(rootMargin));
    this.#thresholds = thresholdsFrom(threshold);
  }
  get root() { return null; }
  get rootMargin() { return this.#margin.map(({ value, isShare }) => `${value}${isShare ? "%" : "px"}`).join(" "); }
  get scrollMargin() { return "0px 0px 0px 0px"; }
  get thresholds() { return this.#thresholds; }
  get delay() { return 0; }
  get trackVisibility() { return false; }

  observe(target: unknown): void {
    const node = this.#nodeOf(target, "observe");
    // https://w3c.github.io/IntersectionObserver/#observe-target-element: one that is watched already stays as it is.
    if (this.#observations.some((one) => one.node === node)) return;
    this.#observations.push({ target: target as object, node, last: -1 });
    active.add(this);
  }
  unobserve(target: unknown): void {
    const node = this.#nodeOf(target, "unobserve");
    this.#observations = this.#observations.filter((one) => one.node !== node);
    // Chrome does not tell it any more either. By the specification, what is noted stays.
    this.#entries = this.#entries.filter((entry) => elementOf(entry.target) !== node);
  }
  disconnect(): void {
    this.#observations = [];
    this.#entries = [];
  }
  takeRecords(): Entry[] {
    return this.#entries.splice(0);
  }
  #nodeOf(target: unknown, method: string): HostElement {
    const node = elementOf(target);
    const page = (globalThis as { document?: { documentElement: unknown; body: unknown } }).document;
    if (node === null && page !== undefined && (target === page.documentElement || target === page.body)) refuse("browserGlobal", `${NAME}.${method}()`, "the size of the page is not known here", "Watch an element of the project.");
    if (node === null) throw new TypeError(`${NAME}.${method}() needs an element`);
    // Its box is the shape and not a box of CSS.
    if (node.isSvg && (node.tag !== "svg" || node.parent?.isSvg)) refuse("browserGlobal", `${NAME}.${method}()`, `which part of an <${node.tag}> in an <svg> is in view is not known here`, "Watch the outer <svg>.", node.source);
    return node;
  }
  /** https://w3c.github.io/IntersectionObserver/#update-intersection-observations-algo */
  #look([x, y, width, height]: Box, time: number): boolean {
    const [top, right, bottom, left] = this.#margin.map(({ value, isShare }, side) => (isShare ? (value / 100) * (side % 2 === 0 ? height : width) : value)) as [number, number, number, number];
    const root: Box = [x - left, y - top, width + left + right, height + top + bottom];
    for (const one of this.#observations) {
      const box = sizeOf(one.node, NAME, false).rect;
      const inside = visiblePartOf(one.node, NAME);
      const part = inside === null ? null : common(inside, root);
      const area = box[2] * box[3];
      const ratio = part === null ? 0 : area > 0 ? Math.min(1, Math.fround((part[2] * part[3]) / area)) : 1;
      const reached = this.#thresholds.findIndex((threshold) => threshold > ratio);
      const index = part === null ? 0 : reached === -1 ? this.#thresholds.length : reached;
      // Chrome. By the specification, any part of it is enough, and so is an edge.
      const isIn = index > 0;
      if (index === one.last) continue;
      one.last = index;
      this.#entries.push(new Entry({ target: one.target, time, root, box, part, ratio, isIn }));
    }
    return this.#entries.length > 0;
  }
}

/** How often everything may be told in one frame, as in resize-observer.ts. */
export const MOST_ROUNDS = 10;
let rounds = { frame: -1, count: 0 };
/** Who comes next. */
let telling: IntersectionObserver[] | null = null;
export const isTellingViews = (): boolean => telling !== null;
/** Tells the next observer, and says whether there was one. The promise jobs have to run after each. */
export function intersectionStep(frame: number): boolean {
  if (telling === null) {
    for (const one of active) if (isDone(one)) active.delete(one);
    if (active.size === 0) return false;
    const { width, height } = pageSize(NAME);
    const all = [...active].sort((a, b) => orderOf(a) - orderOf(b));
    // All of them look before anybody is told.
    const found = all.filter((observer) => look(observer, [0, 0, width, height], videoTime!.now));
    if (found.length === 0) return false;
    if (rounds.frame !== frame) rounds = { frame, count: 0 };
    if (++rounds.count > MOST_ROUNDS) refuse("neverSettles", NAME, `what is in view changed again after each of ${MOST_ROUNDS} rounds of calls in one frame`, "Do not let the function move what it watches in and out of view.");
    telling = found;
  }
  for (let next = telling.shift(); next !== undefined; next = telling.shift()) if (tell(next)) return true;
  telling = null;
  return true;
}
/** When the tree goes away. */
export function forgetViews(): void {
  telling = null;
  rounds = { frame: -1, count: 0 };
  for (const observer of active) observer.disconnect();
  active.clear();
}
