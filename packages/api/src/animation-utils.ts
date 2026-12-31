// @remotion/animation-utils. "Docs" is https://www.remotion.dev/docs/animation-utils/make-transform or …/interpolate-styles, and "recorded" is
// a value of version 4.0.552 in test/observed-animation-utils.json.
import type { CSSProperties } from "react";
import { interpolateColors, isColor } from "./colors.ts";
import { interpolate, type InterpolateOptions } from "./interpolate.ts";
import { refuse } from "./problem.ts";

type LengthUnit =
  | "px" | "em" | "rem" | "ex" | "ch" | "cap" | "ic" | "lh" | "rlh" | "vw" | "vh" | "vi" | "vb" | "vmin" | "vmax" | "svw" | "svh"
  | "lvw" | "lvh" | "dvw" | "dvh" | "cqw" | "cqh" | "cqi" | "cqb" | "cqmin" | "cqmax" | "cm" | "mm" | "in" | "pc" | "pt";
type LengthPercentageUnit = LengthUnit | "%";
type AngleUnit = "deg" | "grad" | "rad" | "turn";
type Length = `${number}${LengthUnit}`;
type LengthPercentage = `${number}${LengthPercentageUnit}`;
type Angle = `${number}${AngleUnit}`;

// Recorded: the units that a text may have. A unit beside a number is not checked.
const LENGTH = "px|em|rem|ex|ch|cap|ic|lh|rlh|vw|vh|vi|vb|vmin|vmax|svw|svh|lvw|lvh|dvw|dvh|cqw|cqh|cqi|cqb|cqmin|cqmax|cm|mm|in|pc|pt";
const withUnit = (units: string) => new RegExp(`^\\s*[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?(?:${units})$`);
/** What a function takes: the unit of a number without one, and which texts. */
type Kind = readonly [unit: string, text: RegExp, example: string];
const LENGTHS: Kind = ["px", withUnit(LENGTH), "10px"];
const LENGTHS_AND_SHARES: Kind = ["px", withUnit(`${LENGTH}|%`), "10px"];
const ANGLES: Kind = ["deg", withUnit("deg|grad|rad|turn"), "45deg"];

function wrong(name: string, args: readonly unknown[], needs: string): never {
  throw new TypeError(`${name}() needs ${needs}, but got (${args.map((one) => (typeof one === "string" ? JSON.stringify(one) : String(one))).join(", ")})`);
}

/** One value: a number and its unit, or a text that has both. Recorded: a unit beside a text does not count. */
function measure(name: string, args: readonly unknown[], value: unknown, unit: unknown, [usual, text, example]: Kind): string {
  if (typeof value === "number" && Number.isFinite(value)) return `${value}${unit === undefined ? usual : String(unit)}`;
  if (typeof value === "string" && text.test(value)) return value;
  return wrong(name, args, `a number or a text such as "${example}"`);
}
const one = (name: string, kind: Kind) => (...args: unknown[]) => `${name}(${measure(name, args, args[0], args[1], kind)})`;

/** The arguments of translate() and skew(), which are told apart by how many there are and by what the second is. */
function pair(name: string, args: readonly unknown[], kind: Kind): string[] {
  const [a, b, c, d] = args;
  if (args.length === 1) return [measure(name, args, a, undefined, kind)];
  // String(), because an undefined unit is a mistake here and not the usual unit, as recorded.
  if (args.length === 2 && typeof a === "number" && typeof b !== "number") return [measure(name, args, a, String(b), kind)]; // Docs: (10, "%").
  if (args.length === 2 && typeof a === typeof b) return [measure(name, args, a, undefined, kind), measure(name, args, b, undefined, kind)];
  if (args.length === 4 && typeof a === "number" && typeof c === "number") return [measure(name, args, a, String(b), kind), measure(name, args, c, String(d), kind)];
  return wrong(name, args, "one or two numbers, each with or without a unit, or one or two texts");
}

function numbers(name: string, args: readonly unknown[], count: number): string {
  const used = args.slice(0, count); // Recorded: more arguments do not count.
  if (used.length < count || !used.every(Number.isFinite)) wrong(name, args, count === 1 ? "a number" : `${count} numbers`);
  return `${name}(${used.map(String).join(", ")})`;
}

type Rotate = { (angle: Angle): string; (angle: number, unit?: AngleUnit): string };
type Translate = { (length: LengthPercentage): string; (length: number, unit?: LengthPercentageUnit): string };
type TranslateDepth = { (length: Length): string; (length: number, unit?: LengthUnit): string };

export const rotate: Rotate = one("rotate", ANGLES);
export const rotateX: Rotate = one("rotateX", ANGLES);
export const rotateY: Rotate = one("rotateY", ANGLES);
export const rotateZ: Rotate = one("rotateZ", ANGLES);
export const skewX: Rotate = one("skewX", ANGLES);
export const skewY: Rotate = one("skewY", ANGLES);
export const translateX: Translate = one("translateX", LENGTHS_AND_SHARES);
export const translateY: Translate = one("translateY", LENGTHS_AND_SHARES);
export const translateZ: TranslateDepth = one("translateZ", LENGTHS);
export const perspective: TranslateDepth = one("perspective", LENGTHS);

export function rotate3d(x: number, y: number, z: number, angle: Angle): string;
export function rotate3d(x: number, y: number, z: number, angle: number, unit?: AngleUnit): string;
export function rotate3d(...args: unknown[]): string {
  const axis = args.slice(0, 3);
  if (!axis.every(Number.isFinite)) wrong("rotate3d", args, "three numbers and an angle");
  return `rotate3d(${axis.map(String).join(", ")}, ${measure("rotate3d", args, args[3], args[4], ANGLES)})`;
}

export function translate(x: LengthPercentage, y?: LengthPercentage): string;
export function translate(x: number, unit?: LengthPercentageUnit): string;
export function translate(x: number, y: number): string;
export function translate(x: number, unitX: LengthPercentageUnit, y: number, unitY: LengthPercentageUnit): string;
export function translate(...args: unknown[]): string {
  return `translate(${pair("translate", args, LENGTHS_AND_SHARES).join(", ")})`;
}

/** Docs: skew(45) is "skew(45deg, 45deg)", while in CSS one angle alone would leave the other at 0. */
export function skew(x: Angle, y?: Angle): string;
export function skew(x: number, unit?: AngleUnit): string;
export function skew(x: number, y: number): string;
export function skew(x: number, unitX: AngleUnit, y: number, unitY: AngleUnit): string;
export function skew(...args: unknown[]): string {
  const units: readonly unknown[] = ["deg", "grad", "rad", "turn"];
  if (args.length === 4 && !(units.includes(args[1]) && units.includes(args[3]))) wrong("skew", args, "two angles"); // Recorded: only here a unit is checked.
  const [x, y = x] = pair("skew", args, ANGLES);
  return `skew(${x}, ${y})`;
}

export function translate3d(x: number | LengthPercentage, y: number | LengthPercentage, z: number | Length): string;
export function translate3d(x: number, unitX: LengthPercentageUnit, y: number, unitY: LengthPercentageUnit, z: number, unitZ: LengthUnit): string;
export function translate3d(...args: unknown[]): string {
  const [a, b, c, d, e, f] = args;
  const parts = args.length === 3 ? args.map((value) => [value, undefined]) : [[a, String(b)], [c, String(d)], [e, String(f)]];
  if (args.length !== 3 && !(args.length === 6 && [a, c, e].every(Number.isFinite))) wrong("translate3d", args, "three numbers or texts, or three numbers that each have a unit behind them");
  return `translate3d(${parts.map(([value, unit]) => measure("translate3d", args, value, unit, LENGTHS_AND_SHARES)).join(", ")})`;
}

export const scale = (x: number, y: number = x): string => numbers("scale", [x, y], 2);
export const scaleX = (x: number): string => numbers("scaleX", [x], 1);
export const scaleY = (y: number): string => numbers("scaleY", [y], 1);
export const scaleZ = (z: number): string => numbers("scaleZ", [z], 1);
export const scale3d = (x: number, y: number, z: number): string => numbers("scale3d", [x, y, z], 3);

type Six = [a: number, b: number, c: number, d: number, tx: number, ty: number];
type Four = [number, number, number, number];
export const matrix = (...args: Six): string => numbers("matrix", args, 6);
export const matrix3d = (...args: [...Four, ...Four, ...Four, ...Four]): string => numbers("matrix3d", args, 16);

export function makeTransform(transforms: readonly string[]): string {
  if (!Array.isArray(transforms)) throw new TypeError(`makeTransform() needs an array, but got ${String(transforms)}`);
  return transforms.join(" ");
}

// interpolateStyles(). Recorded: a text is a row of parts, and each part is changed by itself.
type Part =
  | { kind: "number"; value: number; unit: string }
  | { kind: "color"; text: string }
  | { kind: "function"; name: string; args: readonly Part[] }
  | { kind: "word"; text: string };

// Recorded: a function ends at the first ")", also if there is another function in it, and a function begins a new part also without a space.
// A no-break space is no space.
const PARTS = /[a-z-][a-z\d-]*\([^)]*\)|(?:(?![a-z-][a-z\d-]*\([^)]*\))[^ \t\r\n\f])+/gi;
const FUNCTION = /^([a-z-][a-z\d-]*)\(([^)]*)\)$/i;
const NUMBER = /^([-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?)([a-z%]*)$/i;

function simple(text: string): Part {
  const [, digits, unit] = NUMBER.exec(text) ?? [];
  return digits === undefined ? { kind: "word", text } : { kind: "number", value: Number(digits), unit: unit! };
}
function partOf(text: string): Part {
  if (isColor(text)) return { kind: "color", text };
  const [, name, inside] = FUNCTION.exec(text) ?? [];
  if (name === undefined) return simple(text);
  const args = inside === "" ? [] : inside!.split(",").map((arg) => arg.trim());
  if (args.length > 1 && args.at(-1) === "") args.pop(); // Recorded: scale(1,) is scale(1).
  return { kind: "function", name, args: args.map(simple) }; // Recorded: a colour in a function is only a word.
}

/** A film has few such texts, but reads them in every frame. A text of its own for each frame must not fill the memory. */
const known = new Map<string, readonly Part[]>();
function partsOf(text: string): readonly Part[] {
  let parts = known.get(text);
  if (parts === undefined) {
    parts = (text.match(PARTS) ?? []).map(partOf);
    if (known.size >= 1000) known.clear();
    known.set(text, parts);
  }
  return parts;
}

/** Quoted texts, and addresses without quotes. CSS Syntax 3, sections 4.3.5 and 4.3.6: both also end at the end of the value, and spaces around an address do not count. */
const FIXED = /"(?:\\[^]|[^"\\])*(?:"|$)|'(?:\\[^]|[^'\\])*(?:'|$)|url\([ \t\r\n\f]*(?!["' \t\r\n\f])((?:\\[^]|[^)\\])*)(?:\)|$)/gi;
const fixedTexts = (value: string) => JSON.stringify(Array.from(value.matchAll(FIXED), ([all, address]) => address?.trimEnd() ?? all));

export type InterpolateStylesOptions = Pick<InterpolateOptions, "easing" | "extrapolateLeft" | "extrapolateRight" | "posterize">;

/** Everything between two of the styles. */
interface Segment {
  number(from: number, to: number): number;
  color(from: string, to: string): string;
}

/** Null if there is nothing between the two. `odd` says that Remotion does not refuse them, although what it returns makes no sense. */
function between(from: Part, to: Part, segment: Segment, notes: { odd: boolean }): string | null {
  if (from.kind === "number" && to.kind === "number") {
    // Recorded: 0 goes with every unit, and then the unit of the first counts if it has one: "0px" to "3%" gives px.
    if (from.unit !== to.unit && from.value !== 0 && to.value !== 0) return null;
    return `${segment.number(from.value, to.value)}${from.unit || to.unit}`;
  }
  if (from.kind === "color" && to.kind === "color") return segment.color(from.text, to.text);
  if (from.kind === "word" && to.kind === "word") return from.text === to.text ? from.text : null;
  if (from.kind === "function" && to.kind === "function") {
    if (from.name !== to.name || from.args.length !== to.args.length) return null;
    const args = from.args.map((arg, index) => between(arg, to.args[index]!, segment, notes));
    return args.includes(null) ? null : `${from.name}(${args.join(", ")})`;
  }
  if (from.kind === "number" && (from.value === 0 || (from.unit === "" && to.kind !== "word"))) notes.odd = true;
  return null;
}

/** For a message. An address can hold a whole picture. An emoji is not cut in half. */
function shown(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 200 ? `${text.slice(0, 200).replace(/[\ud800-\udbff]$/, "")}…` : text;
}

function valueBetween(key: string, from: unknown, to: unknown, segment: Segment): unknown {
  if (to === undefined || to === null) return from; // Recorded: also if the next style does not have the property.
  if (typeof from === "number" && typeof to === "number") return segment.number(from, to);
  const name = `${key}: ${shown(from)} to ${shown(to)}`;
  const readable = (value: unknown) => typeof value === "number" || typeof value === "string";
  if (from !== undefined && from !== null && !(readable(from) && readable(to))) {
    refuse("apiPart", "interpolateStyles()", `${name} is not between numbers or texts`, "Remotion makes 0 of it. Leave the property out, and set it beside the result.");
  }
  // Recorded: the number 0 is the same as the text "0", and no other number goes with a text.
  const fits = typeof from === typeof to || from === 0 || to === 0;
  if (from !== undefined && from !== null && fits) {
    const [a, b] = [partsOf(String(from)), partsOf(String(to))];
    const notes = { odd: false };
    const parts = a.length === b.length ? a.map((part, index) => between(part, b[index]!, segment, notes)) : [null];
    if (!parts.includes(null)) {
      // Recorded: "" gives 0, and one number without a unit is no text any more.
      const plain = (list: readonly Part[]) => list.length === 0 || (list.length === 1 && list[0]!.kind === "number" && list[0]!.unit === "");
      const value = plain(a) && plain(b) ? Number(parts[0] ?? 0) : parts.join(" ");
      // Recorded in observed-animation-utils-urls.json: url("a,b.png") becomes url("a, b.png"), which is another file.
      if (typeof from === "string" && fixedTexts(from) !== fixedTexts(String(value))) {
        refuse("apiPart", "interpolateStyles()", `${name} has a text in quotes or an address, and Remotion returns another one: ${shown(value)}`, "Leave the property out, and set it beside the result.");
      }
      return value;
    }
    if (notes.odd) refuse("apiPart", "interpolateStyles()", `${name} has a number where the other has a word, a colour or a function`, "Remotion goes to 0 there. Give both styles the same form.");
  }
  throw new TypeError(`interpolateStyles() cannot go from ${shown(from)} to ${shown(to)} in ${JSON.stringify(key)}. Both need the same units, functions and words in the same order`);
}

export function interpolateStyles(input: number, inputRange: readonly number[], outputStylesRange: readonly CSSProperties[], options?: InterpolateStylesOptions): CSSProperties {
  const { easing, extrapolateLeft, extrapolateRight, posterize } = options ?? {};
  const count = inputRange.length;
  if (count < 2) throw new Error("interpolateStyles() needs at least two styles"); // Docs.
  if (outputStylesRange.length !== count) throw new Error(`inputRange (${count}) and outputStylesRange (${outputStylesRange.length}) must have the same length`); // Docs.
  const given: InterpolateOptions = {};
  if (easing !== undefined) given.easing = easing;
  if (posterize !== undefined) given.posterize = posterize;
  if (extrapolateLeft !== undefined) given.extrapolateLeft = extrapolateLeft;
  if (extrapolateRight !== undefined) given.extrapolateRight = extrapolateRight;
  interpolate(input, inputRange, inputRange, given); // For its errors.
  if (Number.isNaN(input)) refuse("apiPart", "interpolateStyles()", "the input is NaN", "Remotion writes NaN into the styles. Look for a division by 0, or for a value that is undefined.");

  // Recorded: posterize and wrap belong to the whole range, and only then comes the segment.
  let x = posterize === undefined ? input : Math.floor(input / posterize) * posterize;
  const [first, last] = [inputRange[0]!, inputRange[count - 1]!];
  if ((x < first && extrapolateLeft === "wrap") || (x > last && extrapolateRight === "wrap")) x = first + ((((x - first) % (last - first)) + (last - first)) % (last - first));
  // Recorded: a value exactly between two segments belongs to the second. In interpolate() it belongs to the first.
  let index = 0;
  while (index < count - 2 && x >= inputRange[index + 1]!) index++;

  const range = [inputRange[index]!, inputRange[index + 1]!];
  const curve = typeof easing === "function" ? easing : easing?.[index];
  const eased = curve === undefined ? {} : { easing: curve };
  const ends = { ...eased, ...(extrapolateLeft === undefined ? {} : { extrapolateLeft }), ...(extrapolateRight === undefined ? {} : { extrapolateRight }) };
  const segment: Segment = {
    number: (from, to) => interpolate(x, range, [from, to], ends),
    color: (from, to) => interpolateColors(x, range, [from, to], eased),
  };
  const next = (outputStylesRange[index + 1] ?? {}) as Record<string, unknown>;
  // Recorded: what only the next style has is left out.
  return Object.fromEntries(Object.entries(outputStylesRange[index]!).map(([key, from]) => [key, valueBetween(key, from, next[key], segment)]));
}
