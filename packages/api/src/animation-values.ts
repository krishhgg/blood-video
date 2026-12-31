// The values that an animation can have: which texts CSS does not know, and where a value stops that goes past its end.
// Recorded in Chrome 161: test/observed-animation-limits.json. The forms are those of https://www.w3.org/TR/css-transforms-2/,
// https://www.w3.org/TR/filter-effects-1/ and https://www.w3.org/TR/css-shapes-1/.

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`;
/** Every number in a text, but not one in a name such as translate3d. */
export const EVERY_NUMBER = new RegExp(`(?<![\\w#.-])${NUMBER}`, "gi");
/** CSS has fewer blanks than JavaScript. One that does not break the line is none. */
export const trimmed = (text: string): string => text.replace(/^[ \t\r\n\f]+|[ \t\r\n\f]+$/g, "");

/** Texts, comments, words for every property, and a colour or `at` without a blank before it. */
const UNSURE = /[\\"']|\/\*|^(?:inherit|initial|unset|revert|revert-layer|revert-rule)$|[^ \t\r\n\f(]#|[\d%.a-z]at[ \t\r\n\f]/i;
const isNumber = (text: string) => new RegExp(`^${NUMBER}$`, "i").test(text);
const isShare = (text: string) => new RegExp(`^${NUMBER}%?$`, "i").test(text);
const isZero = (text: string) => isNumber(text) && Number(text) === 0;
const isLength = (text: string) => isZero(text) || new RegExp(`^${NUMBER}(?:px|cm|mm|q|in|pt|pc|r?em|r?ex|r?ch|r?cap|r?ic|r?lh|[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max))$`, "i").test(text);
const isPlace = (text: string) => isLength(text) || new RegExp(`^${NUMBER}%$`, "i").test(text);
const isAngle = (text: string) => isZero(text) || new RegExp(`^${NUMBER}(?:deg|grad|rad|turn)$`, "i").test(text);
const notBelow0 = (is: (text: string) => boolean) => (text: string) => is(text) && parseFloat(text) >= 0;
type Kind = (text: string) => boolean;
/** Up to so many of one kind, and at least one. */
const upTo = (most: number, kind: Kind) => (given: string[]) => given.length >= 1 && given.length <= most && given.every(kind);
const each = (...kinds: Kind[]) => (given: string[]) => given.length === kinds.length && kinds.every((kind, i) => kind(given[i]!));

const TRANSFORMS: Record<string, (given: string[]) => boolean> = {
  translate: upTo(2, isPlace), translatex: each(isPlace), translatey: each(isPlace), translatez: each(isLength), translate3d: each(isPlace, isPlace, isLength),
  scale: upTo(2, isShare), scalex: each(isShare), scaley: each(isShare), scalez: each(isShare), scale3d: each(isShare, isShare, isShare),
  rotate: each(isAngle), rotatex: each(isAngle), rotatey: each(isAngle), rotatez: each(isAngle), rotate3d: each(isNumber, isNumber, isNumber, isAngle),
  skew: upTo(2, isAngle), skewx: each(isAngle), skewy: each(isAngle),
  matrix: (given) => given.length === 6 && given.every(isNumber), matrix3d: (given) => given.length === 16 && given.every(isNumber),
  perspective: each((text) => /^none$/i.test(text) || notBelow0(isLength)(text)),
};
const orNothing = (kind: Kind): Kind => (text) => text === "" || kind(text);
const isAmount = orNothing(notBelow0(isShare));
function isShadow(text: string): boolean {
  const parts = text.split(/[ \t\r\n\f]+(?![^(]*\))/);
  const lengths = parts.filter(isLength);
  // What is left is the colour. The renderer knows those.
  return lengths.length >= 2 && lengths.length <= 3 && parts.length - lengths.length <= 1 && !(parseFloat(lengths[2] ?? "0") < 0);
}
const FILTERS: Record<string, Kind> = {
  blur: orNothing(notBelow0(isLength)), "hue-rotate": orNothing(isAngle), "drop-shadow": isShadow,
  brightness: isAmount, contrast: isAmount, grayscale: isAmount, invert: isAmount, opacity: isAmount, saturate: isAmount, sepia: isAmount,
};
const isRadius = (text: string) => notBelow0(isPlace)(text) || /^(?:closest|farthest)-(?:side|corner)$/i.test(text);
const wordsOf = (text: string): string[] => (trimmed(text) === "" ? [] : trimmed(text).split(/[ \t\r\n\f]+/));
/** `count` says how many radii there can be. */
const isRound = (counts: number[]): Kind => (text) => {
  const [radii, place, ...more] = text.split(/(?:^|[ \t\r\n\f])at(?=[ \t\r\n\f]|$)/i);
  const at = wordsOf(place ?? "");
  return more.length === 0 && counts.includes(wordsOf(radii!).length) && wordsOf(radii!).every(isRadius) && (place === undefined || ([1, 2, 4].includes(at.length) && at.every((one) => isPlace(one) || /^(?:left|right|top|bottom|center)$/i.test(one))));
};
const isInset: Kind = (text) => {
  const [sides, round, ...more] = text.split(/(?:^|[ \t\r\n\f])round(?=[ \t\r\n\f]|$)/i);
  const corners = round === undefined ? [] : round.split("/").map(wordsOf);
  return more.length === 0 && upTo(4, isPlace)(wordsOf(sides!)) && corners.length <= 2 && corners.every(upTo(4, notBelow0(isPlace)));
};
const SHAPES: Record<string, Kind> = { circle: isRound([0, 1]), ellipse: isRound([0, 2]), inset: isInset };
/** Known to CSS, and their insides are not looked at here. */
const OTHER_SHAPES = ["polygon", "path", "shape", "rect", "xywh"];
const BOXES = /^(?:(?:border|padding|content|margin|fill|stroke|view)-box)$/i;

/** The functions of a list, or null if there is something else between them. */
function functionsOf(text: string): [name: string, inside: string][] | null {
  const found: [string, string][] = [];
  const rest = text.replace(/([a-z][a-z0-9-]*)\(([^()]*)\)/gi, (_, name: string, inside: string) => {
    found.push([name.toLowerCase(), trimmed(inside)]);
    return " ";
  });
  return found.length > 0 && trimmed(rest) === "" ? found : null;
}

/**
 * Whether a value is written in a way that is not judged or calculated here. CSS gets new functions, so there is no list of those: brackets
 * inside brackets, a bracket that does not close, and every function that is not in the tables above.
 */
export function isUnsure(text: string): boolean {
  if (UNSURE.test(text)) return true;
  const rest = text.replace(/([a-z][\w-]*)\([^()]*\)/gi, (all, name: string) => ([TRANSFORMS, FILTERS, SHAPES].some((table) => Object.hasOwn(table, name.toLowerCase())) || OTHER_SHAPES.includes(name.toLowerCase()) ? " " : all));
  // A function name that stands apart from its bracket is certainly none.
  return /[\w-]\(/.test(rest) || (text.match(/\(/g) ?? []).length !== (text.match(/\)/g) ?? []).length;
}

/** Whether CSS certainly does not know this value of the property. A browser then leaves it out. `false` is no promise that it does. */
export function isUnknown(name: string, text: string): boolean {
  if (text === "") return true;
  if (isUnsure(text)) return false;
  if (name === "opacity") return !isShare(text);
  if (/^none$/i.test(text)) return false;
  if (name === "clip-path") {
    if (wordsOf(text).some((word) => BOXES.test(word))) return false;
    const [shape, ...more] = functionsOf(text) ?? [];
    if (shape === undefined || more.length > 0) return true;
    return !OTHER_SHAPES.includes(shape[0]) && !(Object.hasOwn(SHAPES, shape[0]) && SHAPES[shape[0]]!(shape[1]));
  }
  const all = functionsOf(text);
  if (all === null) return true;
  if (name === "transform") return !all.every(([one, inside]) => Object.hasOwn(TRANSFORMS, one) && TRANSFORMS[one]!(inside.split(",").map(trimmed)));
  return name === "filter" && !all.every(([one, inside]) => Object.hasOwn(FILTERS, one) && FILTERS[one]!(inside));
}

type Limits = readonly [least: number, most: number];
const NONE: Limits = [-Infinity, Infinity];
const FROM_0: Limits = [0, Infinity];
/** What CSS allows for each number of a value, in their order. A browser holds a value there that goes past it. */
export function limitsOf(name: string, text: string): Limits[] {
  return [...text.matchAll(EVERY_NUMBER)].map((found): Limits => {
    if (name === "opacity") return [0, 1];
    const before = text.slice(0, found.index);
    const open = before.lastIndexOf("(");
    const own = /([a-z0-9-]+)$/i.exec(before.slice(0, open))?.[1]!.toLowerCase();
    const inside = before.slice(open + 1);
    if (name === "filter") {
      if (own === "hue-rotate") return NONE;
      if (own === "drop-shadow") return (inside.match(EVERY_NUMBER) ?? []).length === 2 ? FROM_0 : NONE;
      return ["grayscale", "invert", "opacity", "sepia"].includes(own!) ? [0, text[found.index + found[0].length] === "%" ? 100 : 1] : FROM_0;
    }
    if (name !== "clip-path") return NONE;
    if (own === "circle" || own === "ellipse") return /\bat\b/i.test(inside) ? NONE : FROM_0;
    if (own === "xywh" && [2, 3].includes((inside.match(EVERY_NUMBER) ?? []).length)) return FROM_0;
    return /\bround\b/i.test(inside) ? FROM_0 : NONE;
  });
}

/** Sizes that CSS does not allow below 0. Recorded: element.style keeps what was there. */
const SIZES = new Set(`width height min-width min-height max-width max-height padding padding-top padding-right padding-bottom padding-left border-width border-top-width
  border-right-width border-bottom-width border-left-width border-radius border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius
  outline-width font-size gap row-gap column-gap flex-basis flex-grow flex-shrink line-height`.trim().split(/\s+/));
/** Whether a value has a size below 0, and only because of that CSS does not take it. */
export function isBelow0(name: string, text: string): boolean {
  if (!text.includes("-")) return false;
  if (SIZES.has(name)) return !text.includes("(") && text.split(/[\s/]+/).some((one) => (isShare(one) || isPlace(one)) && parseFloat(one) < 0);
  return (name === "filter" || name === "clip-path" || name === "transform") && isUnknown(name, text) && !isUnknown(name, text.replace(EVERY_NUMBER, (one) => one.replace(/^-/, "")));
}
