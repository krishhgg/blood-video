// getComputedStyle(), for `transform` and `opacity` where it is certain that nothing gives them a value, and for `background-color`, `display`
// and `animation-name`, which the renderer is asked for, because it has the cascade and this does not. Everything else is an error with its name. Only if the time follows the video.
// https://drafts.csswg.org/cssom/#dom-window-getcomputedstyle. What Chrome says is in test/fixtures/computed/cases.ts.
import { elementOf, readBack } from "./element.ts";
import { isPagePart, only } from "./environment.ts";
import { sheetText } from "./host.ts";
import { refuse } from "./problem.ts";
import { SheetNames } from "./sheet-names.ts";
import { computedOf } from "./sizes.ts";
import { hasStyleElement, type HostElement } from "./tree.ts";

/** What sets each of the two, beside `all`. */
const NAMES: Record<string, readonly string[]> = { transform: ["transform", "-webkit-transform"], opacity: ["opacity"] };
const FIRST: Record<string, string> = { transform: "none", opacity: "1" };
const ANIMATIONS = ["animation", "animation-name", "-webkit-animation", "-webkit-animation-name"];
const TRANSITIONS = ["transition", "transition-property", "transition-duration", "-webkit-transition", "-webkit-transition-property", "-webkit-transition-duration"];
const FIX = "Give the element the value in its style, and keep it in a variable.";

/** What the renderer is asked for, and its names in a script. */
const ASKED: Record<string, string> = { "background-color": "backgroundColor", display: "display", "animation-name": "animationName" };
const KNOWN = "only transform, opacity, background-color, display and animation-name are known here";

let read: SheetNames | null = null;
const sheets = (text: string): SheetNames => (read ??= new SheetNames(text, [...Object.values(NAMES).flat(), "all", ...ANIMATIONS, ...TRANSITIONS]));

function valueOf(node: HostElement, name: string): string {
  const stop = (why: string) => refuse("browserGlobal", `getComputedStyle().${name}`, why, FIX, node.source);
  if (sheetText === null) return stop("whoever renders this video does not say which style sheets it has");
  if (hasStyleElement()) return stop("the project has an element named style, and what is in it is not known here");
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

export function getComputedStyle(element: unknown, pseudo?: unknown): object {
  const stop = (feature: string, why: string) => refuse("browserGlobal", feature, why, FIX);
  const node = elementOf(element);
  if (node === null) {
    if (Object(element) !== element) throw new TypeError("getComputedStyle() needs an element");
    if (isPagePart(element as object)) return only("getComputedStyle() of the page", {}, "it is only known for the element of a ref", FIX);
    return stop("getComputedStyle()", "it is only known for the element of a ref");
  }
  if (pseudo !== undefined && pseudo !== null && pseudo !== "") return stop(`getComputedStyle(element, ${JSON.stringify(String(pseudo))})`, "it is only known for elements");
  const asked = (name: string) => computedOf(node, name, `getComputedStyle().${ASKED[name]}`, FIX);
  const parts = {
    // As in a browser, it says what holds when it is read.
    get transform() {
      return valueOf(node, "transform");
    },
    get opacity() {
      return valueOf(node, "opacity");
    },
    get backgroundColor() {
      return asked("background-color");
    },
    get display() {
      return asked("display");
    },
    get animationName() {
      return asked("animation-name");
    },
    getPropertyValue(given: unknown): string {
      const name = String(given).toLowerCase();
      if (Object.hasOwn(ASKED, name)) return asked(name);
      return Object.hasOwn(NAMES, name) ? valueOf(node, name) : stop(`getComputedStyle().getPropertyValue(${JSON.stringify(String(given))})`, KNOWN);
    },
  };
  return only("getComputedStyle()", parts, KNOWN, FIX);
}
