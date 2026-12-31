// The 2D context of a <canvas>, if the time follows the video. It keeps what is drawn as a list of shapes and has no pixels: only the renderer
// can draw them. So it knows whole rectangles, circles and ellipses and shapes with four corners, and everything else is an error with its name.
// Sections are those of https://html.spec.whatwg.org/multipage/canvas.html.
import { refuse } from "./problem.ts";
import type { HostElement } from "./tree.ts";

/** Our own choices. A canvas that is never cleared would grow with every frame. */
export const MOST_SHAPES = 100_000;
export const LARGEST = 16_384;

/** An ellipse and a quadrilateral need more than four numbers, so each has a second entry with the kind after its own. */
export const [RECTANGLE, CIRCLE, ELLIPSE, QUADRILATERAL] = [0, 1, 2, 4];
/** Numbers of 8 bytes for each entry. The first one holds two of 4 bytes: the place of its colour, and what it is. */
export const WORDS = 5;
const OPAQUE = 255;

/** What is on a canvas, in the pixels of the canvas. */
export class Drawing {
  readonly #node: HostElement;
  /** Another number whenever something was drawn or cleared. */
  version = 0;
  count = 0;
  #numbers = new Float64Array(WORDS * 16);
  #wholes = new Uint32Array(this.#numbers.buffer);
  /** Each is red, green, blue and alpha, with red in the lowest byte. */
  #colors: number[] = [];
  #places = new Map<number, number>();
  context: Context | null = null;

  constructor(node: HostElement) {
    this.#node = node;
  }
  get width(): number { return sizeIn(this.#node, "width"); }
  get height(): number { return sizeIn(this.#node, "height"); }
  /** #concept-canvas-set-bitmap-dimensions: writing a size clears everything, also if it is the same one. */
  reset(): void {
    this.clear();
    this.context?.reset();
  }
  clear(): void {
    this.version++;
    this.count = 0;
    this.#colors = [];
    this.#places.clear();
  }
  add(kind: number, color: number, a: number, b: number, c: number, d: number): void {
    const at = this.count * WORDS;
    if (at === this.#numbers.length) {
      const larger = new Float64Array(at * 2);
      larger.set(this.#numbers);
      this.#numbers = larger;
      this.#wholes = new Uint32Array(larger.buffer);
    }
    let place = this.#places.get(color);
    if (place === undefined) {
      place = this.#colors.push(color) - 1;
      this.#places.set(color, place);
    }
    this.#wholes[at * 2] = place;
    this.#wholes[at * 2 + 1] = kind;
    this.#numbers[at + 1] = a + 0; // The contract has no negative zero.
    this.#numbers[at + 2] = b + 0;
    this.#numbers[at + 3] = c + 0;
    this.#numbers[at + 4] = d + 0;
    this.count++;
    this.version++;
  }
  get colors(): Uint32Array { return Uint32Array.from(this.#colors); }
  /** A view that holds until something else is drawn. */
  get shapes(): Float64Array { return this.#numbers.subarray(0, this.count * WORDS); }
  /** The colour of the whole canvas, if it is certain. Null if not. */
  get onlyColor(): number | null {
    if (this.count === 0) return 0;
    const [, x, y, width, height] = this.#numbers as unknown as [number, number, number, number, number];
    const covers = this.#wholes[1] === RECTANGLE && x <= 0 && y <= 0 && x + width >= this.width && y + height >= this.height;
    return this.count === 1 && covers && this.#colors[0]! >>> 24 === OPAQUE ? this.#colors[0]! : null;
  }
}

/** #attr-canvas-width, and https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#rules-for-parsing-non-negative-integers */
const FIRST = { width: 300, height: 150 };
const MOST_WHOLE = 2_147_483_647;
export type Side = keyof typeof FIRST;
export const isSide = (name: string): name is Side => name === "width" || name === "height";
export const isCanvas = (node: HostElement): boolean => node.tag === "canvas" && !node.isSvg;
export function sizeIn(node: HostElement, side: Side): number {
  // -0 is 0, and any other number below it is none.
  const found = /^[\t\n\f\r ]*(\+?\d+|-0+(?!\d))/.exec(node.writable.attributes.get(side) ?? "");
  const size = found === null ? FIRST[side] : Math.abs(Number(found[1]));
  return size > MOST_WHOLE ? FIRST[side] : size;
}
/** The text of the attribute after a number was written to `width` or `height`. https://webidl.spec.whatwg.org/#es-unsigned-long */
export function sizeText(side: Side, value: unknown): string {
  const whole = Number(value) >>> 0;
  return String(whole > MOST_WHOLE ? FIRST[side] : whole);
}

/** https://drafts.csswg.org/css-syntax-3/#whitespace, and less than the `\\s` of JavaScript. */
const SPACE = String.raw`[\t\n\f\r ]`;
/** #consume-number: a digit has to follow the dot. */
const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`;
const WHOLE = `${SPACE}*([+-]?\\d+)${SPACE}*`;
const OLD = new RegExp(`^rgba?\\(${WHOLE},${WHOLE},${WHOLE}(?:,${SPACE}*(${NUMBER})${SPACE}*)?\\)$`, "i");
const NEW = new RegExp(`^rgba?\\(${SPACE}*([+-]?\\d+)${SPACE}+([+-]?\\d+)${SPACE}+([+-]?\\d+)${SPACE}*(?:/${SPACE}*(${NUMBER})${SPACE}*)?\\)$`, "i");
const AROUND = new RegExp(`^${SPACE}+|${SPACE}+$`, "g");
const NAMES: Record<string, number> = { black: 0xff000000, white: 0xffffffff, transparent: 0 };
const pack = (red: number, green: number, blue: number, alpha: number) => (red | (green << 8) | (blue << 16) | (alpha << 24)) >>> 0;
const byte = (value: number) => Math.round(Math.min(255, Math.max(0, value)));
/**
 * Recorded with numbers of 5 to 10 decimals where only the last one makes the difference: a browser cuts an alpha after its seventh decimal, and
 * then takes the nearest of 256 steps. So 0.09999999999999999 is one step below 0.1. Null for an exponent that is not so small that it gives 0, because that was not recorded.
 */
function alphaOf(text: string): number | null {
  if (/e/i.test(text)) return Math.abs(Number(text)) < 1e-6 ? 0 : null;
  return byte(Number(text.replace(/(\.\d{7})\d+/, "$1")) * 255);
}
/** Null for a text that is not certainly a colour that we know. A browser holds these forms in 8 bits each. */
export function colorOf(given: string): number | null {
  const text = given.replace(AROUND, "");
  // Only letters from a to z, because toLowerCase() also makes a k of the sign for kelvin.
  const name = /^[a-z]+$/i.test(text) ? text.toLowerCase() : "";
  if (Object.hasOwn(NAMES, name)) return NAMES[name]!;
  const [, hex] = /^#([\da-f]{3,8})$/i.exec(text) ?? [];
  if (hex !== undefined) {
    if (hex.length === 5 || hex.length === 7) return null;
    const pairs = hex.length < 5 ? [...hex].map((digit) => digit + digit) : hex.match(/../g)!;
    const [red, green, blue, alpha = 255] = pairs.map((pair) => parseInt(pair, 16)) as [number, number, number, number?];
    return pack(red, green, blue, alpha);
  }
  const [, red, green, blue, alpha] = OLD.exec(text) ?? NEW.exec(text) ?? [];
  const opacity = alpha === undefined ? OPAQUE : alphaOf(alpha);
  return red === undefined || opacity === null ? null : pack(byte(Number(red)), byte(Number(green)), byte(Number(blue)), opacity);
}

const FIX = "Draw it with an <svg>, or with rectangles, whole circles and ellipses and shapes with four corners only.";
const COMPOSITE = "source-over";
const ONE_BY_ONE = "Call beginPath() before each shape, and fill() after it.";
/** Shapes are only moved and made larger. A circle needs the same number for both directions. */
interface Scaled { x: number; y: number; left: number; top: number }
/** Its numbers are those of its entries. A quadrilateral can have fewer or more corners until it is filled. */
interface Part { kind: number; numbers: number[]; isClosed?: boolean }

class Context {
  readonly #node: HostElement;
  readonly #drawing: Drawing;
  #color = NAMES["black"]!;
  #scaled: Scaled = { x: 1, y: 1, left: 0, top: 0 };
  /** The current path, already in the pixels of the canvas. */
  #path: Part[] = [];
  /** A project often sets the same colours again. */
  readonly #known = new Map<string, number>();

  constructor(node: HostElement, drawing: Drawing) {
    this.#node = node;
    this.#drawing = drawing;
  }
  reset(): void {
    this.#color = NAMES["black"]!;
    this.#scaled = { x: 1, y: 1, left: 0, top: 0 };
    this.#path = [];
  }
  stop(part: string, why = "this part of a canvas is not supported", fix = FIX): never {
    return refuse("elementAccess", `canvas: ${part}`, why, fix, this.#node.source);
  }
  #add(kind: number, ...numbers: number[]): void {
    if (this.#color >>> 24 === 0) return; // #dom-context-2d-globalcompositeoperation: with source-over, nothing changes.
    if (!numbers.every(Number.isFinite)) this.stop("fill", "a shape is too large or too far away for a number", "Use smaller numbers.");
    if (this.#drawing.count + numbers.length / 4 > MOST_SHAPES) this.stop("fill", `more than ${MOST_SHAPES} entries are on it, and an ellipse or a shape with four corners is two of them`, "Clear the whole canvas before each frame with clearRect(), or draw fewer shapes.");
    for (let at = 0; at < numbers.length; at += 4) this.#drawing.add(kind + at / 4, this.#color, numbers[at]!, numbers[at + 1]!, numbers[at + 2]!, numbers[at + 3]!);
  }
  /** The numbers of a call, or null if it does nothing because one of them is not finite. */
  #numbers(part: string, given: readonly unknown[], count: number): number[] | null {
    if (given.length < count) throw new TypeError(`${part} needs ${count} numbers`);
    const numbers = given.slice(0, count).map(Number);
    return numbers.every(Number.isFinite) ? numbers : null;
  }
  /** In the pixels of the canvas, with positive sides. */
  #box(numbers: readonly number[]): [number, number, number, number] {
    const [x, y, width, height] = numbers as [number, number, number, number];
    const { x: wide, y: high, left, top } = this.#scaled;
    const [w, h] = [width * wide, height * high];
    return [x * wide + left + Math.min(w, 0), y * high + top + Math.min(h, 0), Math.abs(w), Math.abs(h)];
  }

  /** #dom-context-2d-fillstyle */
  setFillStyle(value: unknown): void {
    if (typeof value !== "string") this.stop("fillStyle", "only a text with a colour is supported, and no gradient or pattern");
    const color = this.#known.get(value) ?? colorOf(value);
    if (color === null) this.stop(`fillStyle = ${JSON.stringify(value.slice(0, 80))}`, "only colours such as #0af, rgb(0, 170, 255) and rgba(0, 170, 255, 0.5) are known here", "Write the colour in one of these forms.");
    // Colours with a new alpha in each frame would fill it without end.
    if (this.#known.size >= 4096) this.#known.clear();
    this.#known.set(value, color);
    this.#color = color;
  }
  /** #dom-context-2d-globalcompositeoperation. Another one is an error when it is written, so what is read is always the first one. */
  setComposite(value: unknown): void {
    if (value !== COMPOSITE) this.stop(`globalCompositeOperation = ${JSON.stringify(String(value).slice(0, 80))}`, `only ${JSON.stringify(COMPOSITE)} is supported, which puts each shape over the ones before`, "Draw without it, or put elements with a mix-blend-mode over each other.");
  }
  /** #dom-context-2d-fillrect */
  fillRect(...given: unknown[]): void {
    const numbers = this.#numbers("fillRect()", given, 4);
    if (numbers === null) return;
    const [x, y, width, height] = this.#box(numbers);
    if (width !== 0 && height !== 0) this.#add(RECTANGLE, x, y, width, height);
  }
  /** #dom-context-2d-clearrect */
  clearRect(...given: unknown[]): void {
    const numbers = this.#numbers("clearRect()", given, 4);
    if (numbers === null || this.#drawing.count === 0) return;
    const [x, y, width, height] = this.#box(numbers);
    if (width === 0 || height === 0) return;
    if (![x, y, width, height].every(Number.isFinite)) this.stop("clearRect()", "with this transform it is too large or too far away for a number", "Use smaller numbers.");
    const isWhole = x <= 0 && y <= 0 && x + width >= this.#drawing.width && y + height >= this.#drawing.height;
    if (!isWhole) this.stop("clearRect()", "only the whole canvas can be cleared, not a part of it", "Clear everything and draw again what should stay.");
    this.#drawing.clear();
  }
  beginPath(): void {
    this.#path = [];
  }
  /** #dom-context-2d-arc: with an end that is 2π or more after the start, it is the whole circle. */
  arc(...given: unknown[]): void {
    const numbers = this.#numbers("arc()", given, 5);
    if (numbers === null) return;
    const [x, y, radius, start, end] = numbers as [number, number, number, number, number];
    if (radius < 0) this.stop("arc()", "its radius is below 0, which is an exception in a browser", "Use Math.max(0, radius).");
    if (given[5] ? start - end < 2 * Math.PI : end - start < 2 * Math.PI) this.stop("arc()", "only a whole circle is supported, from 0 to 2 * Math.PI");
    const { x: wide, y: high, left, top } = this.#scaled;
    if (Math.abs(wide) !== Math.abs(high)) this.stop("arc()", "with this transform it is an ellipse, which is supported only as ellipse()");
    this.#addWhole("arc()", { kind: CIRCLE, numbers: [x * wide + left, y * high + top, radius * Math.abs(wide), 0] });
  }
  /** #dom-context-2d-ellipse: whole as for arc(). `turn` is clockwise. */
  ellipse(...given: unknown[]): void {
    const numbers = this.#numbers("ellipse()", given, 7);
    if (numbers === null) return;
    const [x, y, radiusX, radiusY, turn, start, end] = numbers as [number, number, number, number, number, number, number];
    if (radiusX < 0 || radiusY < 0) this.stop("ellipse()", "a radius is below 0, which is an exception in a browser", "Use Math.max(0, radius).");
    if (given[7] ? start - end < 2 * Math.PI : end - start < 2 * Math.PI) this.stop("ellipse()", "only a whole ellipse is supported, from 0 to 2 * Math.PI");
    const { x: wide, y: high, left, top } = this.#scaled;
    if (wide !== high || wide < 0) this.stop("ellipse()", "a transform that stretches or mirrors it is not supported");
    this.#addWhole("ellipse()", { kind: ELLIPSE, numbers: [x * wide + left, y * high + top, radiusX * wide, radiusY * wide, turn, 0, 0, 0] });
  }
  /** A browser draws a line to where it begins if the path has a place already. */
  #addWhole(part: string, whole: Part): void {
    if (this.#path.at(-1)?.kind === QUADRILATERAL) this.stop(part, "after moveTo() or lineTo() there would be a line to it, which is not supported", ONE_BY_ONE);
    this.#path.push(whole);
  }
  /** #dom-context-2d-moveto */
  moveTo(...given: unknown[]): void {
    const numbers = this.#numbers("moveTo()", given, 2);
    if (numbers === null) return;
    // A place without a line draws nothing.
    if (this.#path.at(-1)?.kind === QUADRILATERAL && this.#path.at(-1)!.numbers.length === 2) this.#path.pop();
    this.#path.push({ kind: QUADRILATERAL, numbers: this.#place(numbers) });
  }
  /** #dom-context-2d-lineto: the first one of a path is like moveTo(). */
  lineTo(...given: unknown[]): void {
    const numbers = this.#numbers("lineTo()", given, 2);
    if (numbers === null) return;
    const last = this.#path.at(-1);
    if (last === undefined) return this.moveTo(...numbers);
    if (last.kind !== QUADRILATERAL || last.isClosed) this.stop("lineTo()", "a line from the end of another shape is not supported", ONE_BY_ONE);
    last.numbers.push(...this.#place(numbers));
  }
  /** #dom-context-2d-closepath. fill() does it for every shape anyway. */
  closePath(): void {
    const last = this.#path.at(-1);
    if (last !== undefined) last.isClosed = true;
  }
  #place([x, y]: readonly number[]): number[] {
    const { x: wide, y: high, left, top } = this.#scaled;
    return [x! * wide + left, y! * high + top];
  }
  /** #dom-context-2d-fill */
  fill(...given: unknown[]): void {
    if (given.length > 0) this.stop("fill()", "a path or a rule is not supported in it");
    if (this.#path.length > 1) this.stop("fill()", "only one shape at a time is supported", ONE_BY_ONE);
    const [shape] = this.#path;
    if (shape === undefined) return;
    const { kind, numbers } = shape;
    if (kind === QUADRILATERAL) {
      if (numbers.length < 6) return; // One or two places have nothing inside.
      if (numbers.length !== 8) this.stop("fill()", `only a shape with four corners is supported, and this one has ${numbers.length / 2}`);
    } else if (numbers[2] === 0 || (kind === ELLIPSE && numbers[3] === 0)) return;
    this.#add(kind, ...numbers);
  }
  /** #dom-context-2d-scale */
  scale(...given: unknown[]): void {
    const numbers = this.#numbers("scale()", given, 2);
    if (numbers === null) return;
    const { x, y, left, top } = this.#scaled;
    this.#scaled = { x: x * numbers[0]!, y: y * numbers[1]!, left, top };
  }
  /** #dom-context-2d-translate */
  translate(...given: unknown[]): void {
    const numbers = this.#numbers("translate()", given, 2);
    if (numbers === null) return;
    const { x, y, left, top } = this.#scaled;
    this.#scaled = { x, y, left: left + numbers[0]! * x, top: top + numbers[1]! * y };
  }
  /** #dom-context-2d-settransform */
  setTransform(...given: unknown[]): void {
    if (given.length < 6) this.stop("setTransform()", "only its form with six numbers is supported");
    const numbers = this.#numbers("setTransform()", given, 6);
    if (numbers === null) return;
    const [x, b, c, y, left, top] = numbers as [number, number, number, number, number, number];
    if (b !== 0 || c !== 0) this.stop("setTransform()", "turned and slanted shapes are not supported");
    this.#scaled = { x, y, left, top };
  }
  /** #dom-context-2d-getimagedata. Projects draw one pixel and read it, to get the numbers of a colour. */
  getImageData(...given: unknown[]): object {
    const { width, height, onlyColor } = this.#drawing;
    if (given.length !== 4 || given.some((one, at) => one !== [0, 0, 1, 1][at]) || width < 1 || height < 1 || onlyColor === null) {
      this.stop("getImageData()", "there are no pixels here. Only getImageData(0, 0, 1, 1) is known, after one rectangle of an opaque colour over everything", "Calculate the values that you need without reading them from the canvas.");
    }
    return { data: Uint8ClampedArray.of(onlyColor & 255, (onlyColor >>> 8) & 255, (onlyColor >>> 16) & 255, onlyColor >>> 24), width: 1, height: 1, colorSpace: "srgb" };
  }
}

const METHODS = ["fillRect", "clearRect", "beginPath", "arc", "ellipse", "moveTo", "lineTo", "closePath", "fill", "scale", "translate", "setTransform", "getImageData"] as const;
/** They can be written. Reading `fillStyle` is an error. */
const SETTERS = { globalCompositeOperation: "setComposite", fillStyle: "setFillStyle" } as const;
const isSetter = (part: string | symbol): part is keyof typeof SETTERS => Object.hasOwn(SETTERS, part);
/** So that a component which keeps it can be compared, as an instance of a class. */
class CanvasRenderingContext2D {}

function show(context: Context, element: object): object {
  const methods: Record<string, unknown> = {};
  for (const name of METHODS) methods[name] = (...given: unknown[]) => context[name](...given);
  return new Proxy(new CanvasRenderingContext2D(), {
    get: (_, part) => (typeof part === "symbol" || part === "then" || part === "toJSON" ? undefined : part === "canvas" ? element : part === "globalCompositeOperation" ? COMPOSITE : Object.hasOwn(methods, part) ? methods[part] : context.stop(part)),
    set: (_, part, value) => (isSetter(part) ? context[SETTERS[part]](value) : context.stop(String(part)), true),
    has: (_, part) => (part === "canvas" || isSetter(part) || Object.hasOwn(methods, part) ? true : context.stop(`${JSON.stringify(String(part))} in its context`)),
    ownKeys: () => context.stop("the list of what is in its context"),
    defineProperty: (_, part) => context.stop(String(part)),
    deleteProperty: (_, part) => context.stop(`delete ${String(part)}`),
    setPrototypeOf: () => context.stop("Object.setPrototypeOf()"),
    preventExtensions: () => context.stop("Object.preventExtensions()"),
  });
}

/** `getContext` of a canvas. #dom-canvas-getcontext: the same object each time. */
export function contextMaker(node: HostElement, element: () => object): (kind: unknown, options?: unknown) => object {
  let shown: object | null = null;
  return (kind, options) => {
    const stop = (part: string, why: string, fix = FIX) => refuse("elementAccess", `canvas: getContext(${part})`, why, fix, node.source);
    if (kind !== "2d") return stop(JSON.stringify(String(kind)), "only a 2D context is supported", "Use a 2D context, or an <svg>.");
    // #dom-canvas-getcontext: what is not an object counts as nothing.
    if (Object(options) === options) {
      const others = Object.entries(options as object).filter(([name, value]) => name !== "alpha" || value !== true).map(([name]) => name);
      if (others.length > 0) return stop(`"2d", { ${others.join(", ")} }`, "this option is not supported", "Leave it out.");
    }
    if (sizeIn(node, "width") > LARGEST || sizeIn(node, "height") > LARGEST) return stop('"2d"', `the canvas is larger than ${LARGEST} pixels`, "Use a smaller one.");
    const drawing = (node.drawing ??= new Drawing(node));
    drawing.context ??= new Context(node, drawing);
    return (shown ??= show(drawing.context, element()));
  };
}
