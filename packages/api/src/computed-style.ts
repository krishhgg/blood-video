// getComputedStyle(), for `transform` and `opacity` where it is certain that nothing gives them a value, and for `background-color` and
// `animation-name`, which the renderer is asked for, because it has the cascade and this does not. Of <html> and <body> it knows
// `writing-mode`, `flex-direction` and `direction`, which useScroll() of motion asks for, and `position`, where nothing gives them a value. A name
// that is no CSS property is undefined, as in a browser, if it is in the list below. Everything else is an error with its name. Only if the time follows the video.
// https://drafts.csswg.org/cssom/#dom-window-getcomputedstyle. What Chrome says is in test/fixtures/computed/cases.ts and page-cases.ts.
import { elementOf, readBack } from "./element.ts";
import { isPagePart, only } from "./environment.ts";
import { madeAs } from "./kinds.ts";
import { sheetText } from "./host.ts";
import { refuse } from "./problem.ts";
import { SheetNames } from "./sheet-names.ts";
import { styleOf } from "./sizes.ts";
import { hasStyleElement, type HostElement } from "./tree.ts";

/** What sets each of the two, beside `all`. */
const NAMES: Record<string, readonly string[]> = { transform: ["transform", "-webkit-transform"], opacity: ["opacity"] };
const FIRST: Record<string, string> = { transform: "none", opacity: "1" };
/** The same for <html> and <body>. The older names are in Chrome too. */
const PAGE_NAMES: Record<string, readonly string[]> = {
  "writing-mode": ["writing-mode", "-webkit-writing-mode", "-epub-writing-mode"],
  "flex-direction": ["flex-direction", "flex-flow", "-webkit-flex-direction", "-webkit-flex-flow"],
  direction: ["direction"],
  position: ["position"],
};
/** <body> has these from <html>. https://drafts.csswg.org/css-writing-modes-4/ */
const INHERITED = ["writing-mode", "direction"];
const PAGE_FIRST: Record<string, string> = { "writing-mode": "horizontal-tb", "flex-direction": "row", direction: "ltr", position: "static" };
const ANIMATIONS = ["animation", "animation-name", "-webkit-animation", "-webkit-animation-name"];
const TRANSITIONS = ["transition", "transition-property", "transition-duration", "-webkit-transition", "-webkit-transition-property", "-webkit-transition-duration"];
const FIX = "Give the element the value in its style, and keep it in a variable.";

/** No CSS properties, though they look like some: `motion` has these names for parts of `transform` and of a path, and looks for the first three here. */
const NOT_CSS = new Set(`
  originX originY originZ translateX translateY translateZ scaleX scaleY scaleZ rotateX rotateY rotateZ skew skewX skewY z transformPerspective
  pathLength pathOffset pathSpacing`.trim().split(/\s+/));
const isThere = (part: string): boolean | undefined => (NOT_CSS.has(part) ? false : undefined);

const KNOWN = "only transform, opacity, background-color and animation-name are known here";

let read: SheetNames | null = null;
const sheets = (text: string): SheetNames => (read ??= new SheetNames(text, [...Object.values(NAMES).flat(), ...Object.values(PAGE_NAMES).flat(), "all", ...ANIMATIONS, ...TRANSITIONS]));

const NO_SHEETS = "whoever renders this video does not say which style sheets it has";
const OWN_SHEET = "the project has an element named style, and what is in it is not known here";

function valueOf(node: HostElement, name: string): string {
  const stop = (why: string) => refuse("browserGlobal", `getComputedStyle().${name}`, why, FIX, node.source);
  if (sheetText === null) return stop(NO_SHEETS);
  if (hasStyleElement()) return stop(OWN_SHEET);
  if (!node.isInPage) return stop("the element is not in the page");
  const known = sheets(sheetText);
  const { style, className, attributes } = node.writable;
  const isGiven = (names: readonly string[]) => names.some((one) => style.names.includes(one) || known.mayGive(one, node.tag, className));
  const names = NAMES[name]!;
  if (["all", ...names].some((one) => known.mayGive(one, node.tag, className))) return stop("a style sheet may give this element a value, and it is not known here which one");
  if (names.some((one) => known.mayMove(one)) && isGiven(ANIMATIONS)) return stop("an animation may change it");
  if (attributes.has(name)) return stop("it is given as an attribute, and it is not known here how a browser writes that");
  if (node.mayComeFromValue && isGiven(TRANSITIONS)) return stop("a transition may change it");
  if (style.names.includes("all") || (name === "transform" && style.names.includes("-webkit-transform"))) return stop("another property in its style sets it too");

  const at = style.names.indexOf(name);
  if (at === -1) return FIRST[name]!;
  const text = style.values[at]!;
  if (name === "transform") return text === "none" ? text : stop("a browser writes it as a matrix");
  const number = Number(text);
  if (text === "" || Number.isNaN(number)) return stop("it is not known here how a browser writes this value");
  return (number >= 1 ? "1" : number <= 0 ? "0" : readBack(name, text)) ?? stop("it is not known here how a browser writes this value");
}

type PageTag = "html" | "body";
const OF_PAGE: Record<PageTag, string> = { html: "getComputedStyle(document.documentElement)", body: "getComputedStyle(document.body)" };
const PAGE_KNOWN = "of the page, only writing-mode, flex-direction, direction and position are known here";
const PAGE_FIX = "Give the value to an element of the component, and keep it in a variable.";
/** Nothing can change the two themselves. <html> has only a `lang` and <body> has nothing, so only a style sheet can give them a value. */
function valueOfPage(tag: PageTag, name: string, asked: string): string {
  const stop = (why: string) => refuse("browserGlobal", `${OF_PAGE[tag]}.${asked}`, why, PAGE_FIX);
  if (sheetText === null) return stop(NO_SHEETS);
  if (hasStyleElement()) return stop(OWN_SHEET);
  const known = sheets(sheetText);
  const tags: PageTag[] = tag === "body" && INHERITED.includes(name) ? ["html", "body"] : [tag];
  const isGiven = (names: readonly string[]) => names.some((one) => tags.some((from) => known.mayGive(one, from, "")));
  const names = PAGE_NAMES[name]!;
  if (isGiven(["all", ...names])) return stop("a style sheet may give the page a value, and it is not known here which one");
  if (names.some((one) => known.mayMove(one)) && isGiven(ANIMATIONS)) return stop("an animation may change it");
  return PAGE_FIRST[name]!;
}
const pageStyle = (tag: PageTag): object =>
  madeAs(only(OF_PAGE[tag], {
    get writingMode() {
      return valueOfPage(tag, "writing-mode", "writingMode");
    },
    get flexDirection() {
      return valueOfPage(tag, "flex-direction", "flexDirection");
    },
    get direction() {
      return valueOfPage(tag, "direction", "direction");
    },
    get position() {
      return valueOfPage(tag, "position", "position");
    },
    getPropertyValue(given: unknown): string {
      if (NOT_CSS.has(String(given))) return "";
      const [name, asked] = [String(given).toLowerCase(), `getPropertyValue(${JSON.stringify(String(given))})`];
      return Object.hasOwn(PAGE_NAMES, name) ? valueOfPage(tag, name, asked) : refuse("browserGlobal", `${OF_PAGE[tag]}.${asked}`, PAGE_KNOWN, PAGE_FIX);
    },
  }, PAGE_KNOWN, PAGE_FIX, isThere), "CSSStyleDeclaration");

export function getComputedStyle(element: unknown, pseudo?: unknown): object {
  const stop = (feature: string, why: string) => refuse("browserGlobal", feature, why, FIX);
  const node = elementOf(element);
  if (node === null) {
    if (Object(element) !== element) throw new TypeError("getComputedStyle() needs an element");
    const isPlain = pseudo === undefined || pseudo === null || pseudo === "";
    const page = (globalThis as { document?: { documentElement: unknown; body: unknown } }).document;
    if (isPlain && element === page?.documentElement) return pageStyle("html");
    if (isPlain && element === page?.body) return pageStyle("body");
    if (isPagePart(element as object)) return only("getComputedStyle() of the page", {}, "it is only known for the element of a ref", FIX);
    return stop("getComputedStyle()", "it is only known for the element of a ref");
  }
  if (pseudo !== undefined && pseudo !== null && pseudo !== "") return stop(`getComputedStyle(element, ${JSON.stringify(String(pseudo))})`, "it is only known for elements");
  const parts = {
    // As in a browser, it says what holds when it is read.
    get transform() {
      return valueOf(node, "transform");
    },
    get opacity() {
      return valueOf(node, "opacity");
    },
    get backgroundColor() {
      return styleOf(node, "background-color", "getComputedStyle().backgroundColor", FIX);
    },
    get animationName() {
      return styleOf(node, "animation-name", "getComputedStyle().animationName", FIX);
    },
    getPropertyValue(given: unknown): string {
      // https://drafts.csswg.org/cssom/#dom-cssstyledeclaration-getpropertyvalue: "" for a name that is no property.
      if (NOT_CSS.has(String(given))) return "";
      const name = String(given).toLowerCase();
      if (name === "background-color") return this.backgroundColor;
      if (name === "animation-name") return this.animationName;
      return Object.hasOwn(NAMES, name) ? valueOf(node, name) : stop(`getComputedStyle().getPropertyValue(${JSON.stringify(String(given))})`, KNOWN);
    },
  };
  return madeAs(only("getComputedStyle()", parts, KNOWN, FIX, isThere), "CSSStyleDeclaration");
}
