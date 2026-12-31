// The element behind a ref, if the time follows the video. Then every frame is made after the one before, so what a project writes to an
// element can stay there, as in a browser. If frames can come in any order, reconciler.ts refuses every use of a ref.
import { contextMaker, isCanvas, isSide, sizeIn, sizeText } from "./canvas.ts";
import { animateElement, kindOf } from "./element-kinds.ts";
import { LISTENER_FIX, quietListeners } from "./listeners.ts";
import { classListOf, listOfNodes } from "./lists.ts";
import { findElementsWith } from "./mutation-observer.ts";
import { refuse } from "./problem.ts";
import { boxesInBody, takeFromBody } from "./body.ts";
import { isMadeStyle, stylePartsOf } from "./head.ts";
import { search } from "./search.ts";
import { inPage, layoutPart } from "./sizes.ts";
import { NAMES_IN_TABLE, whenTaken } from "./short-forms.ts";
import { type Content, cssName } from "./style.ts";
import { HostElement, type HostNode, HostText, PROBLEM, STAGE } from "./tree.ts";
import { STYLE_NAMES } from "./style-names.ts";
import { SVG_NAMES } from "./svg-names.ts";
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
const isKnown = (name: string) => isPlainValue(name) || NAMES_IN_TABLE.has(name) || name === "transform-origin" || name === "transform-box";

const IS_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const LENGTH = `(?:${NUMBER}(?:px|%|em|rem|vw|vh)|[+-]?0(?![\\d.]))`;
const PIXELS = `(?:${NUMBER}px|[+-]?0(?![\\d.]))`;
const ANGLE = `(?:${NUMBER}deg|[+-]?0(?![\\d.]))`;
const FUNCTION = `(?:translate(?:[XYZ]|3d)?\\(${LENGTH}(?:, *${LENGTH})*\\)|scale(?:[XYZ]|3d)?\\(${NUMBER}(?:, *${NUMBER})*\\)|(?:rotate[XYZ]?|skew[XY])\\(${ANGLE}\\))`;
const IS_LENGTH = new RegExp(`^${LENGTH}$`);
const IS_PLACE = new RegExp(`^${LENGTH} ${LENGTH}$`);
const IS_TRANSFORM = new RegExp(`^${FUNCTION}(?: *${FUNCTION})*$`);
const EVERY_NUMBER = new RegExp(`(^|[(, ])(${NUMBER})(?![xyz\\d(])`, "gi");

/**
 * As Chrome writes a number: six digits that count, and an exponent if it is very small or large. Null if it is exactly between two numbers,
 * which Chrome does not always round the same way. This and what follows was recorded: test/observed-refs.json.
 */
function shortNumber(text: string): string | null {
  const given = Number(text);
  const number = Number(given.toPrecision(6));
  if (Number((given * (1 + 1e-12)).toPrecision(6)) !== Number((given * (1 - 1e-12)).toPrecision(6))) return null;
  const size = Math.abs(number);
  if (size === 0) return "0";
  if (size >= 1e-4 && size < 1e6) return String(number);
  const [digits, exponent] = number.toExponential().split("e") as [string, string];
  return `${digits}e${exponent[0]}${exponent.slice(1).padStart(2, "0")}`;
}
/** Writes every number short. If `cut`, each one loses what is after its seventh decimal first. */
function shortNumbers(text: string, cut: boolean): string | null {
  let isCertain = true;
  const short = text.replace(EVERY_NUMBER, (_, before: string, number: string) => {
    const written = shortNumber(cut && !/e/i.test(number) ? number.replace(/(\.\d{7})\d+/, "$1") : number);
    isCertain &&= written !== null;
    return before + written;
  });
  return isCertain ? short : null;
}
/** A transform of nothing but these loses decimals, and with any other function beside them it does not. */
const CUTS = new RegExp(`^(?:(?:translate[XYZ]\\(${PIXELS}\\)|translate\\(${PIXELS}, *${PIXELS}\\)|translate3d\\(${PIXELS}, *${PIXELS}, *${PIXELS}\\)|rotateZ?\\(${NUMBER}deg\\)|scale3d\\(${NUMBER}, *${NUMBER}, *${NUMBER}\\)) *)+$`);

/** The text that a browser gives back for this one, or null if it may be another: "#fff" becomes "rgb(255, 255, 255)". */
export function readBack(name: string, text: string): string | null {
  if (name.startsWith("--")) return text;
  if (LENGTHS.has(name) && text === "auto") return text;
  if ((LENGTHS.has(name) && IS_LENGTH.test(text)) || (name === "transform-origin" && IS_PLACE.test(text))) {
    // Some lengths lose decimals in px and %, others do not.
    const short = shortNumbers(text, false);
    return short !== null && short === shortNumbers(text, true) ? short.replace(/(^| )0(?= |$)/g, "$10px") : null;
  }
  if (name === "transform-box" && /^(fill|view)-box$/.test(text)) return text;
  if (NUMBERS.has(name) && IS_NUMBER.test(text)) return shortNumbers(text, false);
  if (name === "transform" && IS_TRANSFORM.test(text)) {
    const short = shortNumbers(text, CUTS.test(text));
    if (short === null) return null;
    return short
      .replace(/, */g, ", ")
      .replace(/\) *(?=[a-z])/g, ") ")
      .replace(/(translate|rotate|skew)([^(]*)\(([^)]*)\)/g, (_, kind: string, axis: string, values: string) => `${kind}${axis}(${values.replace(/(^| )0(?=,|$)/g, `$10${kind === "translate" ? "px" : "deg"}`)})`);
  }
  return WORDS.has(name) && /^[a-z]+(-[a-z]+)*$/.test(text) ? text : null;
}

// ---- The element.

const FIX = "Calculate it from useCurrentFrame(), and give it to the element as a prop.";
type Report = (part: string, why?: string, fix?: string) => never;
const NOT_THERE = "this part of an element is not supported";
const UNSURE = "a browser may write this value in another way, so it cannot be read back here";

/**
 * An object that has the given parts and reports everything else. `other` is asked first about a name that is not in `parts`. A symbol, and what
 * a promise or JSON.stringify() asks for, is simply not there. Neither is what is in `absent`, because a browser has no such part. `isThere`
 * answers `in` where all names are known.
 */
export function reporting(report: Report, parts: Record<string, () => unknown>, other: (part: string) => unknown, write: (part: string, value: unknown) => void, absent: readonly string[] = [], kind: object = Object.prototype, isThere: ((part: string) => boolean) | null = null): object {
  return new Proxy(
    Object.create(kind) as object,
    {
      get: (_, part) => (typeof part === "symbol" || part === "then" || part === "toJSON" ? undefined : Object.hasOwn(parts, part) ? parts[part]!() : absent.includes(part) ? undefined : other(part)),
      set: (_, part, value) => (typeof part === "symbol" ? report(String(part)) : write(part, value), true),
      has: (_, part) => typeof part !== "symbol" && !absent.includes(part) && (Object.hasOwn(parts, part) || (isThere === null ? report(`${JSON.stringify(part)} in`) : isThere(part))),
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
let known: ReadonlySet<string> | null = null;
/** Whether `name in element.style` is true, for a style. A browser knows background-color, backgroundColor, webkitTransform and WebkitTransform. */
function isStyle(part: string): boolean {
  known ??= words(STYLE_NAMES);
  if (part === "cssFloat") return true;
  if (part.includes("-")) return known.has(part) || (part.startsWith("webkit-") && known.has(`-${part}`));
  return known.has(part.replace(/^[Ww]ebkit(?=[A-Z])/, "-webkit").replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`));
}
/** For setProperty() and the like. */
const spelled = (name: string) => (name.startsWith("--") ? name : name.toLowerCase());
const NO_STYLES = words("cssText length item parentRule getPropertyPriority");

function styleOf(node: HostElement, reportElement: Report): { style: object; writeAll: (text: string, by: string) => void } {
  const report: Report = (part, why, fix) => reportElement(part.startsWith("setAttribute(") ? part : `style.${part}`, why, fix);

  /** While all of it is written at once, which counts as one write. */
  let isWhole = false;
  const writeStyle = (next: Content) => {
    const isNew = next !== node.writable;
    node.write(next);
    if (isNew && !isWhole) node.tell("style");
  };
  const takeAway = (name: string, part: string) => {
    const less = withoutStyle(node.writable, name);
    if (less === null) report(part, `this is one part of a short form that is set too, such as margin-top of margin, and what is left of that has no text here`, "Set the other parts one by one, and not the short form.");
    else writeStyle(less);
  };
  /** https://drafts.csswg.org/cssom/#dom-cssstyledeclaration-csstext. Nothing of what was there stays. */
  const writeAll = (text: string, by: string) => {
    if (/[\\{}]|\/\*/.test(text)) report(by, "comments, escapes and blocks in it are not supported here", "Set the parts of .style one by one.");
    isWhole = true;
    try {
      writeParts(text, by);
    } finally {
      isWhole = false;
    }
    node.tell("style");
  };
  const writeParts = (text: string, by: string) => {
    node.write({ ...node.writable, written: null, style: { names: [], values: [] } });
    // Not at a semicolon in brackets or quotes.
    for (const one of text.match(/(?:"[^"]*"|'[^']*'|\([^)]*\)|[^;])+/g) ?? []) {
      const [, name, value] = /^\s*([\w-]+)\s*:([^]*)$/.exec(one) ?? [];
      if (name === undefined || (!name.startsWith("--") && !isStyle(name.toLowerCase()))) continue; // A browser leaves it out.
      if (value!.trim() !== "") write(spelled(name), value, by);
    }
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
    writeStyle(withStyle(node.writable, name, text));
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
  /** What is no style is an ordinary part of the object, and nothing that can be seen. Older versions of `motion` write such as viewBox. */
  const others = new Map<string, unknown>();
  const style = reporting(
    report,
    parts,
    (part) => (NO_STYLES.has(part) || part.startsWith("--") ? report(part) : isStyle(part) ? read(nameOf(part), part) : part in Object.prototype ? report(part) : others.get(part)),
    (part, value) => {
      if (part === "cssText") return writeAll(value === null ? "" : String(value), "cssText");
      if (NO_STYLES.has(part) || Object.hasOwn(parts, part)) report(part);
      if (part.startsWith("--")) return; // A custom property can only be set with setProperty().
      if (isStyle(part)) write(nameOf(part), value, part);
      else others.set(part, value);
    },
    [],
    Object.prototype,
    (part) => NO_STYLES.has(part) || isStyle(part) || part in Object.prototype || others.has(part),
  );
  return { style, writeAll };
}

const textOf = (nodes: readonly HostNode[]): string => nodes.map((node) => (node instanceof HostText ? node.text : node.tag === PROBLEM ? "" : textOf(node.shownChildren))).join("");

/** The nearest <svg> around an element. */
function ownerOf(node: HostElement): object | null {
  for (let up = node.parent; up !== null; up = up.parent) if (up.tag === "svg") return elementOfNode(up);
  return null;
}

/** Asked of the element and then of those around it, until one says it. https://html.spec.whatwg.org/multipage/interaction.html#contenteditable */
function isEditable(node: HostElement): boolean {
  for (let up: HostElement | null = node; up !== null; up = up.parent) {
    for (const [name, value] of up.isSvg ? [] : up.writable.attributes) {
      if (name.toLowerCase() !== "contenteditable") continue;
      const said = value.toLowerCase();
      if (said === "false") return false;
      if (["", "true", "plaintext-only"].includes(said)) return true;
    }
  }
  return false;
}

/** From the top down to the element itself. */
function pathOf(node: HostElement): HostElement[] {
  const path = [node];
  for (let up = node.parent; up !== null; up = up.parent) path.unshift(up);
  return path;
}
/**
 * Which of two elements comes first, or which one is inside the other, as the sum of bits that a browser gives. Null if they have no element
 * around both. https://dom.spec.whatwg.org/#dom-node-comparedocumentposition
 */
function positionOf(other: HostElement, node: HostElement): number | null {
  if (other === node) return 0;
  const [theirs, own] = [pathOf(other), pathOf(node)];
  const at = own.findIndex((one, index) => one !== theirs[index]);
  if (at === -1) return 4 + 16; // The other one is inside this one, and follows.
  if (at === theirs.length) return 2 + 8; // It is around this one, and precedes.
  if (at === 0) return null;
  const siblings = own[at - 1]!.shownChildren;
  const [their, mine] = [siblings.indexOf(theirs[at]!), siblings.indexOf(own[at]!)];
  return their === -1 || mine === -1 ? null : their < mine ? 2 : 4;
}

const thePage = (): unknown => (globalThis as { document?: unknown }).document;

let svgNames: ReadonlyMap<string, ReadonlySet<string>> | null = null;
/** Whether an SVG element has a part with the name of this attribute, as `"x1" in element` asks. Null if that is not known here. */
function hasSvgName(tag: string, name: string): boolean | null {
  svgNames ??= new Map(SVG_NAMES.trim().split("\n").map((line) => [line.slice(0, line.indexOf(":")).trim(), words(line.slice(line.indexOf(":") + 1))] as const));
  return svgNames.get(name)?.has(tag) ?? null;
}

/** Only HTML elements have these: https://drafts.csswg.org/cssom-view/#extensions-to-the-htmlelement-interface. They can be looked for, and are reported when they are read. */
const SIZES = ["offsetHeight", "offsetLeft", "offsetParent", "offsetTop", "offsetWidth"];

const FOCUSABLE = words("a area button frame iframe input object select textarea");

function build(node: HostElement): object {
  const report: Report = (part, why = NOT_THERE, fix = FIX) => refuse("elementAccess", `${node.tag} ref: ${part}`, why, fix, node.source);
  const listeners = quietListeners((part, why) => report(part, why, LISTENER_FIX), () => false);
  const { style, writeAll } = styleOf(node, report);

  /** HTML writes the names of attributes small. A prop such as srcSet is kept as React gives it. */
  const attribute = (given: unknown, method: string): string => {
    const name = String(given);
    if (!/^[A-Za-z_:][\w:.-]*$/.test(name) || /^(style$|on)/i.test(name)) report(`${method}(${JSON.stringify(name)})`, "this attribute is not supported behind a ref", /^style$/i.test(name) ? "Use the parts of .style instead." : FIX);
    if (node.isSvg) return name;
    const small = name.toLowerCase();
    return [...node.writable.attributes.keys()].find((known) => known.toLowerCase() === small) ?? small;
  };
  /** What a browser shows then depends on whether the field had a text before. https://html.spec.whatwg.org/#concept-input-value-dirty-flag */
  const checkField = (name: string, method: string) => {
    if (node.tag === "input" && name === "value") report(`${method}("value")`, "it changes the attribute, but not always what an <input> shows", "Give the element another `value` in React.");
  };
  const read = (given: unknown, method: string): string | null => {
    const name = attribute(given, method);
    const { className, attributes } = node.writable;
    if (name !== "class") return attributes.get(name) ?? null;
    if (className !== "") return className;
    return node.written === null && (node.props["className"] ?? node.props["class"] ?? null) === null ? null : report(`${method}("class")`, "it is empty, and it is not known here if the attribute is there", FIX);
  };
  const methods = {
    ...listeners,
    ...searchesOf(node, report),
    setAttribute: (name: unknown, value: unknown): void => {
      // The same as writing cssText: https://drafts.csswg.org/cssom/#dom-elementcssinlinestyle-style
      if (/^style$/i.test(String(name))) return writeAll(String(value), 'setAttribute("style")');
      const own = attribute(name, "setAttribute");
      checkField(own, "setAttribute");
      node.write(withAttribute(node.writable, own, String(value)));
      if (isSide(own)) node.drawing?.reset();
      node.tell(own);
    },
    removeAttribute: (name: unknown): void => {
      const own = attribute(name, "removeAttribute");
      checkField(own, "removeAttribute");
      const isThere = node.watchers.length > 0 && read(own, "removeAttribute") !== null;
      node.write(withAttribute(node.writable, own, null));
      if (isSide(own)) node.drawing?.reset();
      if (isThere) node.tell(own);
    },
    getAttribute: (name: unknown): string | null => read(name, "getAttribute"),
    hasAttribute: (name: unknown): boolean => read(name, "hasAttribute") !== null,
    /** https://dom.spec.whatwg.org/#dom-node-getrootnode. Its option is about shadow trees, and there are none. */
    getRootNode: (): unknown => (node.isInPage ? thePage() : elementOfNode(pathOf(node)[0]!)),
    compareDocumentPosition: (other: unknown): number => {
      const position = positionOf(elementOf(other) ?? report("compareDocumentPosition()", "it can only compare with another element behind a ref"), node);
      return position ?? report("compareDocumentPosition()", "the two are not inside one element of the project, so their order is not known here");
    },
  };
  const writeClass = (text: string) => methods.setAttribute("class", text);
  const classList = classListOf(() => node.writable.className, writeClass);
  const parts: Record<string, () => unknown> = {
    ...Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, () => method])),
    style: () => style,
    classList: () => classList,
    animate: () => animateElement,
    // https://dom.spec.whatwg.org/#element-html-uppercased-qualified-name
    tagName: () => (node.isSvg ? node.tag : node.tag.toUpperCase()),
    textContent: () => textOf(node.shownChildren),
    // Also of one that is not in the page. https://dom.spec.whatwg.org/#dom-node-ownerdocument
    ownerDocument: thePage,
    // https://html.spec.whatwg.org/multipage/interaction.html#dom-tabindex. A <summary> is left out, because only the first one of a <details> counts.
    tabIndex: () => {
      const given = Number.parseInt(node.writable.attributes.get("tabindex") ?? "", 10);
      return Number.isNaN(given) ? (FOCUSABLE.has(node.tag) ? 0 : node.tag === "summary" ? report("tabIndex") : -1) : given;
    },
    // https://dom.spec.whatwg.org/#dom-node-nodetype
    nodeType: () => 1,
    // Above the project there is more of the page in a browser.
    parentElement: () => (node.parent === null || node.parent.tag === STAGE ? report("parentElement", "it is outside of the project, or this element is no longer in the page", "Put another element around it.") : elementOfNode(node.parent)),
  };
  if (isCanvas(node)) {
    const getContext = contextMaker(node, () => elementOfNode(node));
    parts["getContext"] = () => getContext;
    parts["width"] = () => sizeIn(node, "width");
    parts["height"] = () => sizeIn(node, "height");
  }
  const other = (part: string): unknown => {
    const found = layoutPart(node, part);
    return found === null ? report(part) : found.value;
  };
  const ofStyle = isMadeStyle(node) ? stylePartsOf(node, report) : null;
  const write = (part: string, value: unknown) => {
    if (isCanvas(node) && isSide(part)) return methods.setAttribute(part, sizeText(part, value));
    // https://dom.spec.whatwg.org/#dom-element-classlist: what is written goes to its value.
    if (part === "classList") return writeClass(String(value));
    if (part !== "textContent") report(part);
    const text = value === null || value === undefined ? "" : String(value);
    if (ofStyle !== null) ofStyle.writeText(text);
    else node.writeText(text);
  };
  if (node.isMade) {
    const remove = () => takeFromBody(node);
    parts["remove"] = () => remove;
  }
  if (ofStyle !== null) Object.assign(parts, ofStyle.parts);
  // An <svg> that is not in another one has none: https://svgwg.org/svg2-draft/types.html#__svg__SVGElement__ownerSVGElement
  if (node.isSvg) parts["ownerSVGElement"] = () => ownerOf(node);
  // Only HTML elements have it: https://html.spec.whatwg.org/multipage/interaction.html#dom-iscontenteditable
  else parts["isContentEditable"] = () => isEditable(node);
  // Packages ask for `length` to tell a list from an element. Only these two have one: https://html.spec.whatwg.org/multipage/forms.html#dom-form-length
  const absent = [...(node.isSvg ? [...SIZES, "isContentEditable"] : ["ownerSVGElement"]), ...(["form", "select"].includes(node.tag) ? [] : ["length"])];
  return reporting(report, parts, other, write, absent, kindOf(node.isSvg).prototype, (part) => SIZES.includes(part) || ((node.isSvg ? hasSvgName(node.tag, part) : null) ?? report(`${JSON.stringify(part)} in`)));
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
findElementsWith(elementOf);

/** The first element of the project with this id. https://dom.spec.whatwg.org/#dom-nonelementparentnode-getelementbyid */
export function elementById(given: unknown): object | null {
  const id = String(given);
  const search = (nodes: readonly HostNode[]): HostElement | null => {
    for (const node of nodes) {
      if (node instanceof HostText || node.tag === PROBLEM) continue;
      const found = node.writable.attributes.get("id") === id ? node : search(node.shownChildren);
      if (found !== null) return found;
    }
    return null;
  };
  const found = id === "" ? null : (search(inPage()) ?? search(boxesInBody()));
  return found === null ? null : elementOfNode(found);
}

/** The two searches, of an element, the head or, with null, the document. The names are put together as in MAKE. */
export function searchesOf(inside: HostElement | "head" | null, report: (part: string, why: string, fix: string) => never): Record<string, (...given: unknown[]) => unknown> {
  const [one, all] = [["query", "Selector"].join(""), ["query", "SelectorAll"].join("")];
  const find = (name: string, given: unknown[]) => {
    if (given.length === 0) throw new TypeError(`${name}() needs a selector`);
    const text = String(given[0]);
    return search(text, inside, (why) => report(`${name}(${JSON.stringify(text)})`, why, "Use a ref, or give the element a class or an id and search for that."));
  };
  return {
    [one]: (...given) => {
      const [first] = find(one, given);
      return first === undefined ? null : elementOfNode(first);
    },
    [all]: (...given) => listOfNodes(find(all, given).map(elementOfNode)),
  };
}

export const searchHead = (report: (part: string, why: string, fix: string) => never) => searchesOf("head", report);

// ---- Elements that the project makes itself. They are in no page, and only an empty one can be put there, so nobody sees them. See body.ts.

const [XHTML, SVG] = ["http://www.w3.org/1999/xhtml", "http://www.w3.org/2000/svg"];
const MADE_FIX = "Return the elements from the component instead.";
/** Put together here, because the renderer takes the word in a bundle for code that makes style sheets. */
export const MAKE = ["create", "Element"].join("");
function made(node: HostElement): object {
  node.isMade = true;
  return elementOfNode(node);
}
/** https://dom.spec.whatwg.org/#dom-document-createelement */
export function makeElement(given: unknown, options?: unknown): object {
  const name = String(given);
  if (options !== undefined || !/^[a-z][a-z\d-]*$/i.test(name)) refuse("browserGlobal", `document.${MAKE}(${JSON.stringify(name)}${options === undefined ? "" : ", …"})`, "this is not supported", MADE_FIX);
  return made(new HostElement(name.toLowerCase(), {}));
}
/** https://dom.spec.whatwg.org/#dom-document-createelementns */
export function makeElementNS(space: unknown, given: unknown, options?: unknown): object {
  const name = String(given);
  if (options !== undefined || (space !== XHTML && space !== SVG) || !(space === SVG ? /^[a-z][a-z\d-]*$/i : /^[a-z][a-z\d-]*$/).test(name)) {
    refuse("browserGlobal", `document.${MAKE}NS(${JSON.stringify(space === null ? null : String(space))}, ${JSON.stringify(name)}${options === undefined ? "" : ", …"})`, "this is not supported", MADE_FIX);
  }
  return made(new HostElement(name, {}, space === SVG));
}
