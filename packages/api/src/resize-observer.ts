// ResizeObserver, if the time follows the video and the host has a layout. engine.ts calls resizeStep() in every frame, also in those that
// nobody asked for, when everything else is at rest. So a change that comes and goes between two frames of the video is not seen.
// https://drafts.csswg.org/resize-observer/. What Chrome says is in test/fixtures/observers/.
import { elementOf } from "./element.ts";
import { refuse } from "./problem.ts";
import { lastLayout, Rect, type Size, sizeOf } from "./sizes.ts";
import type { HostElement } from "./tree.ts";

type BoxName = "content-box" | "border-box";
type Pair = readonly [width: number, height: number];
interface Observation {
  target: object;
  node: HostElement;
  box: BoxName;
  /** What was told last. Null before the first time, so that also an empty element is told. The specification starts with 0 x 0. */
  last: Pair | null;
}
const boxOf = ({ content, borderBox }: Size, box: BoxName): Pair => (box === "border-box" ? borderBox : [content[2], content[3]]);

/** https://drafts.csswg.org/resize-observer/#calculate-depth-for-node. All are in one page, so what is around the project does not matter. */
function depthOf(node: HostElement): number {
  let depth = 0;
  for (let up = node.parent; up !== null; up = up.parent) depth++;
  return depth;
}

/** An element whose size is another one than the last time. */
interface Changed {
  observation: Observation;
  depth: number;
  size: Size;
}
/** Those that watch something. */
const watching = new Set<ResizeObserver>();
let made = 0;
let orderOf: (observer: ResizeObserver) => number;
/** Notes for an observer what it is to be told, and says how deep the highest of these elements is. Null if there are none. */
let gather: (observer: ResizeObserver, deeperThan: number) => number | null;
let tell: (observer: ResizeObserver) => boolean;

/** A DOMRectReadOnly: without the setters. https://drafts.fxtf.org/geometry/#domrectreadonly */
class FixedRect extends Rect {
  override get x() { return super.x; }
  override get y() { return super.y; }
  override get width() { return super.width; }
  override get height() { return super.height; }
}
/** As in a browser, its parts cannot be written. */
class Entry {
  readonly #target: object;
  readonly #rect: Rect;
  readonly #boxes: Record<BoxName, readonly object[]>;
  constructor({ target }: Observation, size: Size) {
    this.#target = target;
    this.#rect = new FixedRect(size.content);
    const one = (box: BoxName) => {
      const [inlineSize, blockSize] = boxOf(size, box);
      return Object.freeze([Object.freeze({ inlineSize, blockSize })]);
    };
    this.#boxes = { "content-box": one("content-box"), "border-box": one("border-box") };
  }
  get target() { return this.#target; }
  get contentRect() { return this.#rect; }
  get contentBoxSize() { return this.#boxes["content-box"]; }
  get borderBoxSize() { return this.#boxes["border-box"]; }
  /** There is one pixel of the page for each of the video: devicePixelRatio is 1. But a browser rounds here by where the box is. */
  get devicePixelContentBoxSize(): never {
    return refuse("browserGlobal", "ResizeObserverEntry.devicePixelContentBoxSize", "it is not supported", "Use contentBoxSize.");
  }
}

const NAME = "ResizeObserver";
export class ResizeObserver {
  readonly #run: (entries: object[], observer: ResizeObserver) => unknown;
  readonly #order = made++;
  /** In the order in which they were added. */
  #observations: Observation[] = [];
  /** What it is to be told in this step. */
  #active: Changed[] = [];
  static {
    orderOf = (observer) => observer.#order;
    // https://drafts.csswg.org/resize-observer/#gather-active-observations-h
    gather = (observer, deeperThan) => {
      const found: Changed[] = [];
      for (const observation of observer.#observations) {
        const depth = depthOf(observation.node);
        if (depth <= deeperThan) continue;
        const size = sizeOf(observation.node, NAME);
        const [width, height] = boxOf(size, observation.box);
        if (observation.last === null || width !== observation.last[0] || height !== observation.last[1]) found.push({ observation, depth, size });
      }
      observer.#active = found;
      return found.length === 0 ? null : Math.min(...found.map(({ depth }) => depth));
    };
    // https://drafts.csswg.org/resize-observer/#broadcast-active-observations. False if another call has taken everything away.
    tell = (observer) => {
      const active = observer.#active;
      observer.#active = [];
      if (active.length === 0) return false;
      // An earlier call may have changed the page. A browser sees that here only if the project has asked for a size since then.
      const isOld = lastLayout() !== telling!.layout;
      const entries = active.map(({ observation: one, size: before }) => {
        const size = isOld ? sizeOf(one.node, NAME) : before;
        one.last = boxOf(size, one.box);
        return new Entry(one, size);
      });
      try {
        Reflect.apply(observer.#run, observer, [entries, observer]);
      } catch (error) {
        // As for every callback: it is reported, and the others go on.
        (globalThis as unknown as { reportError: (error: unknown) => void }).reportError(error);
      }
      return true;
    };
  }
  constructor(run: unknown) {
    if (typeof run !== "function") throw new TypeError(`${NAME} needs a function`);
    this.#run = run as (entries: object[], observer: ResizeObserver) => unknown;
  }
  observe(target: unknown, options?: unknown): void {
    const box = Object(options) === options ? ((options as { box?: unknown }).box ?? "content-box") : "content-box";
    const node = this.#nodeOf(target, "observe");
    if (box === "device-pixel-content-box") refuse("browserGlobal", `${NAME}.observe() with this box`, `"${box}" is not supported`, 'Use "content-box" or "border-box".');
    if (box !== "content-box" && box !== "border-box") throw new TypeError(`${NAME}.observe() knows no box "${String(box)}"`);
    // Only the outermost <svg> has a box of CSS. The others tell the size of their shape.
    if (node.isSvg && (node.tag !== "svg" || node.parent?.isSvg)) refuse("browserGlobal", `${NAME}.observe()`, `the size of an <${node.tag}> in an <svg> is not known here`, "Watch the outer <svg>.", node.source);
    // Chrome keeps one that is watched with the same box. By the specification, it would begin anew.
    if (this.#observations.some((one) => one.node === node && one.box === box)) return;
    this.unobserve(target);
    this.#observations.push({ target: target as object, node, box, last: null });
    watching.add(this);
  }
  unobserve(target: unknown): void {
    const node = this.#nodeOf(target, "unobserve");
    this.#observations = this.#observations.filter((one) => one.node !== node);
    // Chrome does not tell it any more either. By the specification, only disconnect() does that.
    this.#active = this.#active.filter(({ observation }) => observation.node !== node);
    if (this.#observations.length === 0) watching.delete(this);
  }
  disconnect(): void {
    this.#observations = [];
    this.#active = [];
    watching.delete(this);
  }
  #nodeOf(target: unknown, method: string): HostElement {
    const node = elementOf(target);
    if (node !== null) return node;
    // The page itself is an element too.
    const page = (globalThis as { document?: { documentElement: unknown; body: unknown } }).document;
    if (page !== undefined && (target === page.documentElement || target === page.body)) refuse("browserGlobal", `${NAME}.${method}()`, "the size of the page is not known here", "Watch an element of the project.");
    throw new TypeError(`${NAME}.${method}() needs an element`);
  }
}

/** How often everything may be told in one frame. In a browser, the changes would go on in its next frames. The number is our own choice. */
export const MOST_ROUNDS = 10;
let rounds = { frame: -1, count: 0 };
/** While it is told: who comes next, how deep the highest element was, and the layout that this comes from. */
let telling: { rest: ResizeObserver[]; depth: number; layout: object | null } | null = null;
/** Whether a round is not over. React does not work in between, as in a browser, where that comes after the frame. */
export const isTelling = (): boolean => telling !== null;

/**
 * Tells the next observer, and says whether there was one. The promise jobs have to run after each. An element that is not deeper than those
 * before has to wait for the next round. https://drafts.csswg.org/resize-observer/#html-event-loop
 */
export function resizeStep(frame: number): boolean {
  const isNew = telling === null;
  if (telling !== null) {
    for (let next = telling.rest.shift(); next !== undefined; next = telling.rest.shift()) if (tell(next)) return true;
  }
  const depths = new Map<ResizeObserver, number>();
  for (const observer of [...watching].sort((a, b) => orderOf(a) - orderOf(b))) {
    const depth = gather(observer, telling?.depth ?? -1);
    if (depth !== null) depths.set(observer, depth);
  }
  if (depths.size === 0) {
    telling = null;
    return !isNew;
  }
  if (isNew) {
    if (rounds.frame !== frame) rounds = { frame, count: 0 };
    if (++rounds.count > MOST_ROUNDS) refuse("neverSettles", NAME, `the sizes changed again after each of ${MOST_ROUNDS} rounds of calls in one frame`, "Do not let the function change the size of what it watches.");
  }
  telling = { rest: [...depths.keys()], depth: Math.min(...depths.values()), layout: lastLayout() };
  return resizeStep(frame);
}
/** When the tree goes away. An observer at the top of a module would hold on to its elements. */
export function forgetObservers(): void {
  telling = null;
  rounds = { frame: -1, count: 0 };
  for (const observer of watching) observer.disconnect();
}
