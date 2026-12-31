// OffscreenCanvas, if the time follows the video: https://html.spec.whatwg.org/multipage/canvas.html#the-offscreencanvas-interface.
// canvas-confetti tries while it starts whether a picture of one can become a pattern. That works as in a browser, and whatever would show
// the picture or the pattern is an error with its name.
import { exception } from "./exception.ts";
import { Drawing, LARGEST, type Surface } from "./canvas.ts";
import { only, onlyOf } from "./environment.ts";
import { isMadeAs, madeAs } from "./kinds.ts";
import { refuse } from "./problem.ts";

const NOT_HERE = "this part of the browser does not exist here";
const FIX = "Draw on a <canvas> that is in the page, or use an <svg>.";
const bitmaps = new WeakSet<object>();
const tagged = (name: string, parts: object = {}): object => onlyOf(name, name, Object.assign(Object.create({ [Symbol.toStringTag]: name }) as object, parts), NOT_HERE, FIX);

/** https://webidl.spec.whatwg.org/#EnforceRange */
function sideOf(given: unknown): number {
  const side = Math.trunc(Number(given));
  if (!Number.isFinite(side) || side < 0) throw new TypeError("a side of an OffscreenCanvas has to be a number of 0 or more");
  if (side > LARGEST) refuse("browserGlobal", "new OffscreenCanvas()", `it is larger than ${LARGEST} pixels`, "Use a smaller one.");
  return side;
}

/** #dom-context-2d-createpattern, for the picture of an OffscreenCanvas. Null for anything else. */
export function patternOf(image: unknown, repetition: unknown): object | null {
  if (!bitmaps.has(image as object)) return null;
  if (!["repeat", "repeat-x", "repeat-y", "no-repeat", "", "null"].includes(String(repetition))) throw exception("a pattern does not know this repetition", "SyntaxError", 12);
  return tagged("CanvasPattern");
}

export function OffscreenCanvas(...given: unknown[]): object {
  if (new.target === undefined) throw new TypeError("OffscreenCanvas needs new");
  if (given.length < 2) throw new TypeError("new OffscreenCanvas() needs a width and a height");
  const sides = { width: sideOf(given[0]), height: sideOf(given[1]) };
  const surface: Surface = { writable: { attributes: new Map(Object.entries(sides).map(([name, side]) => [name, String(side)])) }, source: null };
  const drawing = new Drawing(surface);
  let context: object | null = null;
  const made: object = tagged("OffscreenCanvas", {
    ...sides,
    getContext(kind: unknown, options?: unknown): object {
      if (kind !== "2d" || (options !== undefined && options !== null)) refuse("browserGlobal", "OffscreenCanvas.getContext()", "only a 2D context without options is supported", FIX);
      return (context ??= drawing.open(made, "OffscreenCanvasRenderingContext2D"));
    },
    /** #dom-offscreencanvas-transfertoimagebitmap */
    transferToImageBitmap(): object {
      if (context === null) throw exception("the canvas has no context", "InvalidStateError", 11);
      drawing.clear();
      const bitmap = tagged("ImageBitmap", sides);
      bitmaps.add(bitmap);
      return bitmap;
    },
  });
  return made;
}
const parts = Object.create(Object.prototype, { constructor: { value: OffscreenCanvas, writable: true, configurable: true }, [Symbol.toStringTag]: { value: "OffscreenCanvas", configurable: true } }) as object;
OffscreenCanvas.prototype = madeAs(only("OffscreenCanvas.prototype", parts, NOT_HERE, FIX), "EventTarget");
Object.defineProperty(OffscreenCanvas, Symbol.hasInstance, { value: (value: unknown) => isMadeAs(value, "OffscreenCanvas") === true });
