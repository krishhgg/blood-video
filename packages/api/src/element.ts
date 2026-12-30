// The element behind a ref, if the time follows the video. Then every frame is made after the one before, so what a project writes to an
// element can stay there, as in a browser. If frames can come in any order, reconciler.ts refuses every use of a ref.
import { kindOf } from "./element-kinds.ts";
import { LISTENER_FIX, quietListeners } from "./listeners.ts";
import { refuse } from "./problem.ts";
import { NAMES_IN_TABLE, whenTaken } from "./short-forms.ts";
import { type Content, cssName } from "./style.ts";
import { type HostElement, type HostNode, HostText, PROBLEM } from "./tree.ts";
import { withAttribute, withoutStyle, withStyle } from "./written.ts";

const words = (text: string) => new Set(text.trim().split(/\s+/));

// ---- What a browser certainly does with a text, and which text it certainly gives back.

/** A number here needs a unit, except 0. https://www.w3.org/TR/css-values-4/#lengths */
const LENGTHS = words(`
  width height min-width min-height max-width max-height top right bottom left inset margin margin-top margin-right margin-bottom margin-left
  padding padding-top padding-right padding-bottom padding-left border-width border-top-width border-right-width border-bottom-width border-left-width
  border-radius border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius outline-width outline-offset
  font-size letter-spacing word-spacing text-indent gap row-gap column-gap flex-basis
`);
const NUMBERS = words("opacity z-index order flex-grow flex-shrink line-height");
const WORDS = words(`
  display position visibility color background-color overflow overflow-x overflow-y text-align pointer-events font-style box-sizing cursor transform filter
  flex-direction flex-wrap align-items justify-content object-fit
`);
/** None of these takes a name that a project has made up, as animation-name does. */
const isPlainValue = (name: string) => LENGTHS.has(name) || NUMBERS.has(name) || WORDS.has(name);
const isKnown = (name: string) => isPlainValue(name) || NAMES_IN_TABLE.has(name);

const IS_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
// As a browser writes a number: no zeros around it, and at most six digits, because Chrome keeps no more.
const PLAIN = String.raw`-?(?!0{2}|0[1-9]|[\d.]*\.\d*0(?!\d))(?!(?:\d\.?){7})(?:\d+)(?:\.\d+)?`;
const PLAIN_NUMBER = new RegExp(`^(?!-0$)${PLAIN}$`);
const PLAIN_LENGTH = new RegExp(`^(?!-0[a-z%])${PLAIN}(?:px|%|em|rem|vw|vh)$`);
const LENGTH = `${PLAIN}(?:px|%|em|rem|vw|vh)`;
const FUNCTION = `(?:translate(?:[XYZ]|3d)?\\(${LENGTH}(?:, ${LENGTH})*\\)|scale[XYZ]?\\(${PLAIN}(?:, ${PLAIN})?\\)|(?:rotate[XYZ]?|skew[XY])\\(${PLAIN}deg\\))`;
const PLAIN_TRANSFORM = new RegExp(`^${FUNCTION}(?: ${FUNCTION})*$`);

/** The text that a browser gives back for this one, or null if it may be another: "#fff" becomes "rgb(255, 255, 255)". */
function readBack(name: string, text: string): string | null {
  if (name.startsWith("--")) return text;
  if (LENGTHS.has(name)) {
    if (text === "0") return "0px";
    if (PLAIN_LENGTH.test(text) || text === "auto") return text;
  }
  if (NUMBERS.has(name) && PLAIN_NUMBER.test(text)) return text;
  if (name === "transform" && !/-0[a-z%,)]/.test(text) && PLAIN_TRANSFORM.test(text)) return text;
  return WORDS.has(name) && /^[a-z]+(-[a-z]+)*$/.test(text) ? text : null;
}

// ---- The element.

const FIX = "Calculate it from useCurrentFrame(), and give it to the element as a prop.";
type Report = (part: string, why?: string, fix?: string) => never;
const NOT_THERE = "this part of an element is not supported";
const UNSURE = "a browser may write this value in another way, so it cannot be read back here";

/**
 * An object that has the given parts and reports everything else. `other` is asked first about a name that is not in `parts`. A symbol, and what
 * a promise or JSON.stringify() asks for, is simply not there. Neither is what is in `absent`, because a browser has no such part.
 */
function reporting(report: Report, parts: Record<string, () => unknown>, other: (part: string) => unknown, write: (part: string, value: unknown) => void, absent: readonly string[] = [], kind: object = Object.prototype): object {
  return new Proxy(
    Object.create(kind) as object,
    {
      get: (_, part) => (typeof part === "symbol" || part === "then" || part === "toJSON" ? undefined : Object.hasOwn(parts, part) ? parts[part]!() : absent.includes(part) ? undefined : other(part)),
      set: (_, part, value) => (typeof part === "symbol" ? report(String(part)) : write(part, value), true),
      has: (_, part) => typeof part !== "symbol" && !absent.includes(part) && (Object.hasOwn(parts, part) || report(`${JSON.stringify(part)} in`)),
      ownKeys: () => report("the list of its parts"),
      defineProperty: (_, part) => report(String(part)),
      deleteProperty: (_, part) => report(`delete ${String(part)}`),
      setPrototypeOf: () => report("Object.setPrototypeOf()"),
      preventExtensions: () => report("Object.preventExtensions()"),
    },
  );
}

/** For a name in JavaScript, such as backgroundColor, webkitLineClamp or background-color. https://drafts.csswg.org/cssom/#css-property-to-idl-attribute */
const nameOf = (part: string) => cssName(part.startsWith("webkit") ? part.replace(/^webkit(?=[A-Z])/, "Webkit") : part).name;
/** For setProperty() and the like. */
const spelled = (name: string) => (name.startsWith("--") ? name : name.toLowerCase());
const NO_STYLES = words("cssText length item parentRule getPropertyPriority cssRules");

function styleOf(node: HostElement, reportElement: Report): object {
  const report: Report = (part, why, fix) => reportElement(`style.${part}`, why, fix);

  const takeAway = (name: string, part: string) => {
    const less = withoutStyle(node.writable, name);
    if (less === null) report(part, `this is one part of a short form that is set too, such as margin-top of margin, and what is left of that has no text here`, "Set the other parts one by one, and not the short form.");
    else node.write(less);
  };
  const write = (name: string, value: unknown, part: string) => {
    const text = value === null ? "" : String(value).trim();
    if (text === "") return takeAway(name, part);
    if (!name.startsWith("--")) {
      if (text === "undefined" && isPlainValue(name)) return; // No value of these properties, so a browser keeps what was there.
      if (text === "undefined" || (text.includes("NaN") && /\bNaN\b/.test(text))) report(part, `it is set to ${text}, which is hardly meant`, "Check the calculation that gives this value.");
      if (text.includes("!") && /!\s*important$/i.test(text)) report(part, "a value with !important is not supported here", "Remove !important.");
      // A browser needs a unit here, and keeps what was there. Any other text that it cannot read stops the frame later, in the renderer.
      if (LENGTHS.has(name) && IS_NUMBER.test(text) && Number(text) !== 0) return;
    }
    node.write(withStyle(node.writable, name, text));
  };
  const read = (name: string, part: string): string => {
    const { names, values } = node.writable.style;
    const at = names.indexOf(name);
    // Another short form or part can have changed it.
    if (names.some((other) => other !== name && (whenTaken(name, other) !== "stays" || whenTaken(other, name) !== "stays"))) report(part, UNSURE, FIX);
    if (at === -1) return name.startsWith("--") || isKnown(name) ? "" : report(part, "this name is not known here, so it is not certain that a browser has it", FIX);
    return readBack(name, values[at]!) ?? report(part, UNSURE, FIX);
  };

  const methods = {
    setProperty(name: unknown, value: unknown, priority?: unknown): void {
      const part = `setProperty(${JSON.stringify(String(name))})`;
      if (priority !== undefined && priority !== null && priority !== "") report(part, "a priority such as important is not supported here", "Remove it.");
      const inCamelCase = !String(name).startsWith("--") && cssName(String(name)).name !== spelled(String(name));
      if (inCamelCase && isKnown(cssName(String(name)).name)) return; // A browser knows no such name, and does nothing.
      write(spelled(String(name)), value, part);
    },
    removeProperty(name: unknown): unknown {
      const part = `removeProperty(${JSON.stringify(String(name))})`;
      const css = spelled(String(name));
      const { names, values } = node.writable.style;
      const at = names.indexOf(css);
      const before = at === -1 ? "" : readBack(css, values[at]!);
      takeAway(css, part);
      // Hardly anybody uses the old value. So only a use of it is reported.
      return before ?? reporting((what) => report(`${part}.${what}`, UNSURE, FIX), {}, (what) => report(`${part}.${what}`, UNSURE, FIX), (what) => report(`${part}.${what}`, UNSURE, FIX));
    },
    getPropertyValue(name: unknown): string {
      return read(spelled(String(name)), `getPropertyValue(${JSON.stringify(String(name))})`);
    },
  };
  const parts = Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, () => method]));
  return reporting(
    report,
    parts,
    (part) => (NO_STYLES.has(part) || part.startsWith("--") ? report(part) : read(nameOf(part), part)),
    (part, value) => {
      if (NO_STYLES.has(part) || Object.hasOwn(parts, part)) report(part);
      if (!part.startsWith("--")) write(nameOf(part), value, part); // A custom property can only be set with setProperty().
    },
  );
}

const textOf = (nodes: readonly HostNode[]): string => nodes.map((node) => (node instanceof HostText ? node.text : node.tag === PROBLEM ? "" : textOf(node.shownChildren))).join("");

/** The nearest <svg> around an element. */
function ownerOf(node: HostElement): object | null {
  for (let up = node.parent; up !== null; up = up.parent) if (up.tag === "svg") return elementOfNode(up);
  return null;
}

function build(node: HostElement): object {
  const report: Report = (part, why = NOT_THERE, fix = FIX) => refuse("elementAccess", `${node.tag} ref: ${part}`, why, fix, node.source);
  const listeners = quietListeners((part, why) => report(part, why, LISTENER_FIX), () => false);
  const style = styleOf(node, report);

  /** HTML writes the names of attributes small. A prop such as srcSet is kept as React gives it. */
  const attribute = (given: unknown, method: string): string => {
    const name = String(given);
    if (!/^[A-Za-z_:][\w:.-]*$/.test(name) || /^(style$|on)/i.test(name)) report(`${method}(${JSON.stringify(name)})`, "this attribute is not supported behind a ref", /^style$/i.test(name) ? "Use the parts of .style instead." : FIX);
    if (node.isSvg) return name;
    const small = name.toLowerCase();
    return [...node.writable.attributes.keys()].find((known) => known.toLowerCase() === small) ?? small;
  };
  const read = (given: unknown, method: string): string | null => {
    const name = attribute(given, method);
    const { className, attributes } = node.writable;
    if (name !== "class") return attributes.get(name) ?? null;
    if (className !== "") return className;
    return node.written === null && (node.props["className"] ?? node.props["class"] ?? null) === null ? null : report(`${method}("class")`, "it is empty, and it is not known here if the attribute is there", FIX);
  };
  const change = (next: Content) => node.write(next);
  const methods = {
    ...listeners,
    setAttribute: (name: unknown, value: unknown): void => change(withAttribute(node.writable, attribute(name, "setAttribute"), String(value))),
    removeAttribute: (name: unknown): void => change(withAttribute(node.writable, attribute(name, "removeAttribute"), null)),
    getAttribute: (name: unknown): string | null => read(name, "getAttribute"),
    hasAttribute: (name: unknown): boolean => read(name, "hasAttribute") !== null,
  };
  const parts: Record<string, () => unknown> = {
    ...Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, () => method])),
    style: () => style,
    // https://dom.spec.whatwg.org/#element-html-uppercased-qualified-name
    tagName: () => (node.isSvg ? node.tag : node.tag.toUpperCase()),
    textContent: () => textOf(node.shownChildren),
  };
  const write = (part: string, value: unknown) => {
    if (part !== "textContent") report(part);
    node.writeText(value === null || value === undefined ? "" : String(value));
  };
  // An <svg> that is not in another one has none: https://svgwg.org/svg2-draft/types.html#__svg__SVGElement__ownerSVGElement
  if (node.isSvg) parts["ownerSVGElement"] = () => ownerOf(node);
  return reporting(report, parts, (part) => report(part), write, node.isSvg ? [] : ["ownerSVGElement"], kindOf(node.isSvg).prototype);
}

/** Puts a private field on the object that it is given. So the node can be found again, and a project sees nothing of it. */
class Given {
  constructor(element: object) {
    return element;
  }
}
class Behind extends Given {
  readonly #node: HostElement;
  constructor(element: object, node: HostElement) {
    super(element);
    this.#node = node;
  }
  static nodeOf(value: object): HostElement | null {
    return #node in value ? value.#node : null;
  }
}
/** The same object each time, also for the ref. */
export const elementOfNode = (node: HostElement): object => (node.instance ??= new Behind(build(node), node));
/** The node of an element that a project hands in, for example to an observer. Null for anything else. */
export const elementOf = (value: unknown): HostElement | null => (Object(value) === value ? Behind.nodeOf(value as object) : null);
