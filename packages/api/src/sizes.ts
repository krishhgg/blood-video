// The sizes of elements, for a host that has the layout. Only it knows how large an element is, so the script stops until it has answered.
// pkg/js/README.md describes the call. Without it, or if frames can come in any order, a size behind a ref stays an error.
import { showAnimations } from "./animation.ts";
import { computed, pageScroll, sizes, visiblePart } from "./host.ts";
import { type Diagnostic, note, refuse } from "./problem.ts";
import type { FontRequest } from "./environment.ts";
import type { HostElement, HostNode } from "./tree.ts";

/** x, y, width and height. */
export type Box = readonly [x: number, y: number, width: number, height: number];
export interface Size {
  /** As getBoundingClientRect(): after all transforms, from the corner of the video. */
  rect: Box;
  /** offsetLeft, offsetTop, offsetWidth and offsetHeight: whole pixels, before transforms. */
  offset: Box;
  /** The number of the offsetParent in SceneOps, or -1. */
  offsetParent: number;
  /** clientLeft, clientTop, clientWidth and clientHeight. */
  client: Box;
  /** contentRect of a ResizeObserver. */
  content: Box;
  /** borderBoxSize of a ResizeObserver. */
  borderBox: readonly [width: number, height: number];
}
const COUNT = 19;
/** Of an element that is not in the page, as in a browser. https://drafts.csswg.org/cssom-view/#dom-element-getboundingclientrect */
const NOTHING: Size = { rect: [0, 0, 0, 0], offset: [0, 0, 0, 0], offsetParent: -1, client: [0, 0, 0, 0], content: [0, 0, 0, 0], borderBox: [0, 0] };

/** What the engine knows of the frame that is being made. */
export interface Measured {
  frame: number;
  /** Another number whenever the elements may have changed. */
  version: number;
  /** Whether React is just changing them. */
  isChanging: boolean;
  fonts: FontRequest[];
  /** What is in the picture now. */
  children: readonly HostNode[];
  /** Whether a script has put something into document.body, which the layout does not know. */
  hasMoreInBody: boolean;
  /** Everything since the last message, as a message. Null if it does not fit. The next one has only what comes after it. */
  changes: () => { bytes: Uint8Array | null; problems: Diagnostic[] };
}
let source: () => Measured | null = () => null;
export const measureWith = (given: typeof source): void => void (source = given);
/** What React has in the page now. Nothing while no frame of a composition is made. */
export const inPage = (): readonly HostNode[] => source()?.children ?? [];

/**
 * Code that changes and reads each element in turn needs a layout for each. A frame with thousands of them would take minutes without a
 * word. The number is our own choice.
 */
export const MOST_LAYOUTS = 100;
let layouts = { frame: -1, count: 0 };
/** What only the renderer knows of a computed style, because it has the cascade. */
export type AskedStyle = "background-color" | "animation-name";
/** The answers for one state of the page. */
let known: { version: number; fonts: string; shown: Set<HostNode>; answers: Map<HostElement, Size>; parts: Map<HostElement, Box | null>; styles: Record<AskedStyle, Map<HostElement, string>>; page: Map<null, readonly number[]> } | null = null;
/** Another object for each layout that anybody has asked for. */
export const lastLayout = (): object | null => known;
/** The version that the host has. */
let told = -1;

function shownIn(nodes: readonly HostNode[], found = new Set<HostNode>()): Set<HostNode> {
  for (const node of nodes) {
    found.add(node);
    if ("shownChildren" in node) shownIn(node.shownChildren, found);
  }
  return found;
}

const FIX = "Calculate the size from useVideoConfig(), or give the element a fixed one.";
/** `R` is the form in which the host answers. */
type Ask<R> = (changes: Uint8Array | null, node: number, fonts: string) => R;
/** What a report about a question says. */
interface Words {
  code: "elementSize" | "browserGlobal";
  feature: string;
  /** Such as "a size". */
  what: string;
  fix: string;
}
/**
 * The answer from before if nothing has changed since then. If `isAsked` is false, an observer
 * looks by itself. Such a layout does not count, because the rounds of the observers have a limit of their own. `node` is null for the page.
 */
function askFor<T, R, N extends HostElement | null = HostElement>(node: N, { code, feature, what, fix: usual }: Words, ask: Ask<R> | null, without: string, answersOf: (now: NonNullable<typeof known>) => Map<N, T>, elsewhere: () => T, read: (given: R) => T | undefined, isAsked = true): T {
  const stop = (why: string, fix = usual) => refuse(code, feature, why, fix, node?.source ?? null);
  if (ask === null) return stop(`whoever renders this video does not say ${without}`);
  if (node?.isInBody === true) return stop("a script has put it into document.body, and the layout does not know it there");
  showAnimations(); // One that has just been cancelled counts no more.
  const now = source();
  if (now === null) return stop(`there is ${what} only while a frame of a composition is made`);
  if (node === null && now.hasMoreInBody) return stop("a script has put an element into document.body, and the layout does not know it there");
  if (now.isChanging) return stop("it is asked for while React changes the elements, so some are new and some are old", "Ask in an effect, and not in the function that cleans it up.");
  const fonts = JSON.stringify(now.fonts);
  if (known === null || known.version !== now.version || known.fonts !== fonts) known = { version: now.version, fonts, shown: shownIn(now.children), answers: new Map(), parts: new Map(), styles: { "background-color": new Map(), "animation-name": new Map() }, page: new Map() };
  if (node !== null && !known.shown.has(node)) return elsewhere();
  const answers = answersOf(known);
  if (answers.has(node)) return answers.get(node) as T;

  if (isAsked && known.answers.size === 0 && known.parts.size === 0 && known.page.size === 0 && Object.values(known.styles).every(({ size }) => size === 0)) {
    if (layouts.frame !== now.frame) layouts = { frame: now.frame, count: 0 };
    if (++layouts.count > MOST_LAYOUTS) return stop(`the project changes something and then asks for ${what}, more than ${MOST_LAYOUTS} times in this frame`, "Read everything first, and then change the elements.");
  }
  let changes: Uint8Array | null = null;
  if (told !== now.version) {
    const { bytes, problems } = now.changes();
    // They may be gone in the picture, but this answer would be wrong because of them.
    for (const found of problems) if (found.severity === "error") note(found);
    if (bytes === null) return stop("the changes in this frame do not fit in one message", "Use fewer elements.");
    changes = bytes;
    told = now.version;
  }
  let given: R;
  try {
    given = ask(changes, node?.id ?? -1, fonts);
  } catch (error) {
    return stop(`the layout cannot say it: ${error instanceof Error ? error.message : String(error)}`);
  }
  const answer = read(given);
  if (answer === undefined) return stop("the layout did not answer in the expected form", "Use the same version of all parts of Blood Video.");
  answers.set(node, answer);
  return answer;
}
const sizeWords = (node: HostElement, part: string): Words => ({ code: "elementSize", feature: `${node.tag} ref: ${part}`, what: "a size", fix: FIX });
export const sizeOf = (node: HostElement, part: string, isAsked = true): Size => askFor(node, sizeWords(node, part), sizes, "how large an element is", ({ answers }) => answers, () => NOTHING, (numbers) => sizeFrom(numbers) ?? undefined, isAsked);
/** For an observer: what is left of its border box after everything around it has cut off its part. Null if nothing is, also of an element that is not in the page. */
export const visiblePartOf = (node: HostElement, part: string): Box | null =>
  askFor<Box | null, readonly number[]>(node, sizeWords(node, part), visiblePart, "which part of an element is in view", ({ parts }) => parts, () => null, (all) => (all.length !== 4 ? undefined : all[2]! < 0 || all[3]! < 0 ? null : [all[0]!, all[1]!, all[2]!, all[3]!]), false);
/** What a browser says about a style of an element, with everything that a style sheet, a variable or an animation does to it. */
export function styleOf(node: HostElement, name: AskedStyle, feature: string, fix: string): string {
  const elsewhere = () => refuse("browserGlobal", feature, "the element is not in the page", fix, node.source);
  const ask = computed && ((changes: Uint8Array | null, id: number, fonts: string) => computed!(changes, id, fonts, name));
  return askFor<string, unknown>(node, { code: "browserGlobal", feature, what: "a computed style", fix }, ask, "which style an element has", ({ styles }) => styles[name], elsewhere, (text) => (typeof text === "string" && text !== "" ? text : undefined));
}
/** How far the page reaches, as far as the contents of the composition make it longer: https://drafts.csswg.org/cssom-view/#dom-element-scrollwidth, for the root. */
export function pageReach(part: "scrollWidth" | "scrollHeight"): number {
  const feature = `document.documentElement.${part}`;
  const fix = "Use the size from useVideoConfig(). Nobody scrolls the page in a video.";
  const ask = pageScroll && ((changes: Uint8Array | null, _: number, fonts: string) => pageScroll!(changes, fonts));
  const both = askFor<readonly number[], readonly number[], null>(null, { code: "browserGlobal", feature, what: "a size of the page", fix }, ask, "how far the page reaches", ({ page }) => page, () => [], (all) => (all.length === 2 ? all : undefined));
  const one = both[part === "scrollWidth" ? 0 : 1]!;
  return one >= 0 ? one : refuse("browserGlobal", feature, "the layout cannot tell it for these elements", fix);
}
/** In the order of the fields of Size. */
function sizeFrom(all: readonly number[]): Size | null {
  if (all.length !== COUNT) return null;
  const box = (at: number): Box => [all[at]!, all[at + 1]!, all[at + 2]!, all[at + 3]!];
  return { rect: box(0), offset: box(4), offsetParent: all[8]!, client: box(9), content: box(13), borderBox: [all[17]!, all[18]!] };
}

/** https://drafts.fxtf.org/geometry/#domrect. As in a browser it has no parts of its own, so `{ ...rect }` is empty. */
export class Rect {
  #box: [number, number, number, number];
  constructor([x, y, width, height]: Box) {
    this.#box = [x, y, width, height];
  }
  get x() { return this.#box[0]; }
  set x(value: number) { this.#box[0] = Number(value); }
  get y() { return this.#box[1]; }
  set y(value: number) { this.#box[1] = Number(value); }
  get width() { return this.#box[2]; }
  set width(value: number) { this.#box[2] = Number(value); }
  get height() { return this.#box[3]; }
  set height(value: number) { this.#box[3] = Number(value); }
  get left() { return Math.min(this.x, this.x + this.width); }
  get right() { return Math.max(this.x, this.x + this.width); }
  get top() { return Math.min(this.y, this.y + this.height); }
  get bottom() { return Math.max(this.y, this.y + this.height); }
  toJSON() {
    const { x, y, width, height, top, right, bottom, left } = this;
    return { x, y, width, height, top, right, bottom, left };
  }
}

/** A DOMRectReadOnly: without the setters. https://drafts.fxtf.org/geometry/#domrectreadonly */
export class FixedRect extends Rect {
  override get x() { return super.x; }
  override get y() { return super.y; }
  override get width() { return super.width; }
  override get height() { return super.height; }
}

const OFFSET = ["offsetLeft", "offsetTop", "offsetWidth", "offsetHeight"];
const CLIENT = ["clientLeft", "clientTop", "clientWidth", "clientHeight"];
/** A part of an element that says where it is or how large. Null for every other name, and if the host does not know sizes. */
export function layoutPart(node: HostElement, name: string): { value: unknown } | null {
  if (sizes === null) return null;
  if (name === "getBoundingClientRect") return { value: () => new Rect(sizeOf(node, "getBoundingClientRect()").rect) };
  // An element of SVG has no offsetWidth in a browser, and hardly anybody means the clientWidth of one.
  if (node.isSvg) return null;
  if (OFFSET.includes(name)) return { value: sizeOf(node, name).offset[OFFSET.indexOf(name)] };
  if (CLIENT.includes(name)) return { value: sizeOf(node, name).client[CLIENT.indexOf(name)] };
  return null;
}
