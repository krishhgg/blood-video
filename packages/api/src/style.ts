// React's props to CSS text and HTML attributes. The rules are React's own, and test/content.test.ts compares them with react-dom.
import { timeFollowsVideo } from "./host.ts";
import { type Diagnostic, note, problem, type SourcePosition } from "./problem.ts";
import { listKey } from "./text.ts";

/** Names and their values, side by side. They never change once they are in a Content. */
export interface Texts {
  readonly names: readonly string[];
  readonly values: readonly string[];
}
/** Everything SceneOps says about one element, apart from its children. */
export interface Content {
  className: string;
  /** In the order of the style object. */
  style: Texts;
  attributes: ReadonlyMap<string, string>;
  /** Usually the shared empty list. addProblem() makes a list of its own. */
  problems: readonly Diagnostic[];
  /** False when no text has anything from useId() in it. */
  mayHaveId: boolean;
  /** What `style` was made from, if there is exactly one text for each key. It belongs to the newest Content of an element. */
  written: { keys: readonly string[]; values: unknown[] } | null;
}

/** What React's useId() begins with, after a "_". */
export const ID_PREFIX = "bv-";
const ID_START = `_${ID_PREFIX}`;
export const hasId = (text: string): boolean => text.includes(ID_START);

const NO_TEXTS: Texts = { names: [], values: [] };
const NO_ATTRIBUTES: ReadonlyMap<string, string> = new Map();
/** One for all elements, because an empty list for each takes memory. Frozen, so that a write by mistake is an error. */
const NO_PROBLEMS: readonly Diagnostic[] = Object.freeze([]);
function addProblem(content: Content, found: Diagnostic): void {
  content.problems = [...content.problems, found];
}

const words = (text: string) => new Set(text.split(/\s+/));

// Numbers here have no unit. Everywhere else React means pixels.
const UNITLESS = words(`animation-iteration-count aspect-ratio border-image-outset border-image-slice border-image-width box-flex box-flex-group
  box-ordinal-group column-count columns flex flex-grow flex-positive flex-shrink flex-negative flex-order grid-area grid-row grid-row-end grid-row-span
  grid-row-start grid-column grid-column-end grid-column-span grid-column-start font-weight line-clamp line-height opacity order orphans scale tab-size
  widows z-index zoom fill-opacity flood-opacity stop-opacity stroke-dasharray stroke-dashoffset stroke-miterlimit stroke-opacity stroke-width
  -webkit-animation-iteration-count -webkit-box-flex -webkit-box-ordinal-group -webkit-column-count -webkit-columns -webkit-flex
  -webkit-flex-positive -webkit-line-clamp -moz-animation-iteration-count -moz-box-flex -moz-box-flex-group -moz-line-clamp -ms-animation-iteration-count
  -ms-flex -ms-zoom -ms-flex-positive`);

interface CssName {
  name: string;
  /** What follows a number other than 0. */
  unit: "" | "px";
}
const cssNames = new Map<string, CssName>();
export function cssName(key: string): CssName {
  let known = cssNames.get(key);
  if (known === undefined) {
    const name = key === "cssFloat" ? "float" : key.startsWith("--") ? key : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).replace(/^ms-/, "-ms-");
    known = { name, unit: UNITLESS.has(name) || name.startsWith("--") ? "" : "px" };
    cssNames.set(key, known);
  }
  return known;
}

/** The CSS text for one value, or null if it is left out. The reason goes to `content`, if there is one. */
export function styleText(key: string, value: unknown, content: Content | null, source: SourcePosition | null): string | null {
  if (value === null || value === undefined || typeof value === "boolean" || value === "" || key === "") return null;
  if (typeof value === "number") {
    if (Number.isFinite(value)) return value === 0 ? "0" : value + cssName(key).unit;
    if (content !== null) addProblem(content, problem("styleValue", `${key}: ${value}`, "this is not a number that CSS can use", "Check the calculation that gives this value.", source));
    return null;
  }
  const text = String(value).trim();
  if (text === "") return null;
  if (text.includes("!") && /!\s*important$/i.test(text)) {
    if (content !== null) addProblem(content, problem("styleValue", `${key}: ${text}`, "browsers ignore a style prop with !important, so it is left out", "Remove !important.", source, "warning"));
    return null;
  }
  return text;
}

/** A project may make up new names in every frame. After this many lists, new ones are no longer shared, which only costs memory. */
const MOST_LISTS = 1000;
/** Most elements have one of a few lists of names, so equal lists are one object. It is frozen, because a change would reach all of them. */
const lists = new Map<string, readonly string[]>();
export function sharedList(list: readonly string[]): readonly string[] {
  const all = listKey(list);
  const known = lists.get(all);
  if (known !== undefined) return known;
  Object.freeze(list);
  if (lists.size < MOST_LISTS) lists.set(all, list);
  return list;
}

function readStyle(style: unknown, content: Content, source: SourcePosition | null): void {
  if (style === null || style === undefined) return;
  if (typeof style !== "object") throw new TypeError(`The style prop needs an object, such as {marginRight: 5}, but got ${typeof style}.`);
  const names: string[] = [];
  const values: string[] = [];
  const written = { keys: [] as string[], values: [] as unknown[] };
  let oneEach = true;
  for (const key in style) {
    const value = (style as Record<string, unknown>)[key];
    const text = styleText(key, value, content, source);
    if (text === null) {
      oneEach = false;
      continue;
    }
    const { name } = cssName(key);
    // Two spellings of one name: the later one counts, in its own place.
    const at = names.indexOf(name);
    if (at !== -1) {
      names.splice(at, 1);
      values.splice(at, 1);
      oneEach = false;
    }
    names.push(name);
    values.push(text);
    written.keys.push(key);
    written.values.push(value);
    if (hasId(text)) content.mayHaveId = true;
  }
  content.style = { names: sharedList(names), values };
  if (oneEach) content.written = { keys: sharedList(written.keys), values: written.values };
}

/**
 * Most elements get the same keys in every frame, and most of the values are the same too. Only what differs is converted.
 * The values are compared, not the style objects, because a project may change an object and pass it again.
 * Returns false if the style has to be read from the start.
 */
function readStyleAgain(style: unknown, content: Content, last: Content): boolean {
  const { written } = last;
  if (written === null || typeof style !== "object" || style === null) return false;
  last.written = null; // It is about to change, so it no longer belongs to `last`.
  const { keys, values: before } = written;
  let changed: string[] | null = null;
  let mayHaveId = last.mayHaveId;
  let at = 0;
  for (const key in style) {
    if (key !== keys[at]) return false;
    const value = (style as Record<string, unknown>)[key];
    // An object may give another text each time, so it is only asked once, by readStyle().
    if (typeof value !== "string" && typeof value !== "number") return false;
    if (value !== before[at]) {
      const text = styleText(key, value, null, null);
      if (text === null) return false;
      before[at] = value;
      if (text !== last.style.values[at]) {
        changed ??= last.style.values.slice();
        changed[at] = text;
        mayHaveId ||= hasId(text);
      }
    }
    at++;
  }
  if (at !== keys.length) return false;
  content.style = changed === null ? last.style : { names: last.style.names, values: changed };
  content.mayHaveId = mayHaveId;
  content.written = written;
  return true;
}

// Attributes whose name differs from the prop. SVG names with a hyphen are written in camel case in JSX.
const RENAMED = new Map<string, string>([
  ["acceptCharset", "accept-charset"], ["htmlFor", "for"], ["httpEquiv", "http-equiv"], ["tabIndex", "tabindex"], ["crossOrigin", "crossorigin"], ["defaultValue", "value"], ["defaultChecked", "checked"],
  ["panose1", "panose-1"], ["xHeight", "x-height"], ["xlinkActuate", "xlink:actuate"], ["xlinkArcrole", "xlink:arcrole"], ["xlinkHref", "xlink:href"], ["xlinkRole", "xlink:role"],
  ["xlinkShow", "xlink:show"], ["xlinkTitle", "xlink:title"], ["xlinkType", "xlink:type"], ["xmlBase", "xml:base"], ["xmlLang", "xml:lang"], ["xmlSpace", "xml:space"], ["xmlnsXlink", "xmlns:xlink"],
  ...[...words(`accent-height alignment-baseline arabic-form baseline-shift cap-height clip-path clip-rule color-interpolation color-interpolation-filters
    color-profile color-rendering dominant-baseline enable-background fill-opacity fill-rule flood-color flood-opacity font-family font-size font-size-adjust
    font-stretch font-style font-variant font-weight glyph-name glyph-orientation-horizontal glyph-orientation-vertical horiz-adv-x horiz-origin-x image-rendering
    letter-spacing lighting-color marker-end marker-mid marker-start overline-position overline-thickness paint-order pointer-events rendering-intent
    shape-rendering stop-color stop-opacity strikethrough-position strikethrough-thickness stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin
    stroke-miterlimit stroke-opacity stroke-width text-anchor text-decoration text-rendering transform-origin underline-position underline-thickness unicode-bidi
    unicode-range units-per-em v-alphabetic v-hanging v-ideographic v-mathematical vector-effect vert-adv-y vert-origin-x vert-origin-y word-spacing writing-mode`)]
    .map((name): [string, string] => [name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()), name]),
]);

// true gives an empty attribute and false gives none.
const SWITCHES = words(`allowFullScreen async autoPlay checked controls credentialless default defer disabled disablePictureInPicture disableRemotePlayback
  formNoValidate hidden inert itemScope loop multiple muted noModule noValidate open playsInline readOnly required reversed scoped seamless selected`);
const SWITCH_OR_TEXT = words("capture download");
// Here true and false are words.
const SPELLED_OUT = words("contentEditable spellCheck draggable value autoReverse externalResourcesRequired focusable preserveAlpha");
const FROM_ONE = words("cols rows size span");
const COUNTS = words("rowSpan start");
const NOT_ATTRIBUTES = words("children className class style suppressContentEditableWarning suppressHydrationWarning innerText textContent autoFocus dangerouslySetInnerHTML innerHTML ref key");

// These need a person or a broken file, so they never run in a render that succeeds.
const NEVER_FIRES = /^on(Abort|AuxClick|BeforeInput|Blur|Cancel|Change|Click|Close|Composition|ContextMenu|Copy|Cut|DoubleClick|Drag|Drop|Error|Focus|GotPointer|Input|Invalid|Key|LostPointer|Mouse|Paste|Pointer|Reset|Scroll|Select|Submit|Toggle|Touch|Wheel)/;

function attributeText(name: string, value: unknown): string | null {
  if (value === null || value === undefined || typeof value === "function" || typeof value === "symbol") return null;
  if (SWITCHES.has(name)) return value ? "" : null;
  if (SWITCH_OR_TEXT.has(name) && typeof value === "boolean") return value ? "" : null;
  if (FROM_ONE.has(name)) return Number(value) >= 1 ? String(value) : null;
  if (COUNTS.has(name)) return Number.isNaN(Number(value)) ? null : String(value);
  if (typeof value === "boolean" && !SPELLED_OUT.has(name) && !/^(data|aria)-/.test(name)) return null;
  return String(value);
}

/** The attribute that a prop is written to, or null if it is none. */
export const attributeOf = (prop: string): string | null => (kindOf(prop) === "attribute" ? (RENAMED.get(prop) ?? prop) : null);

type Kind = "none" | "event" | "eventThatNeverFires" | "badName" | "attribute";
const kinds = new Map<string, Kind>();
function kindOf(prop: string): Kind {
  let kind = kinds.get(prop);
  if (kind === undefined) {
    if (NOT_ATTRIBUTES.has(prop)) kind = "none";
    else if (/^on[A-Z]/.test(prop)) kind = NEVER_FIRES.test(prop) ? "eventThatNeverFires" : "event";
    else kind = /^[A-Za-z_:][\w:.\-\u00B7-\uFFFD]*$/.test(prop) ? "attribute" : "badName";
    kinds.set(prop, kind);
  }
  return kind;
}

/**
 * Whether React moves this element to the head of the page, where it stays after its component has gone. As documented:
 * https://react.dev/reference/react-dom/components/style and https://react.dev/reference/react-dom/components/link
 */
function staysInHead(tag: string, props: Record<string, unknown>, attributes: ReadonlyMap<string, string>): boolean {
  if (!attributes.has("href") || !attributes.has("precedence")) return false;
  if (tag === "style") return true;
  return tag === "link" && attributes.get("rel") === "stylesheet" && ["onLoad", "onError", "disabled", "itemProp"].every((name) => props[name] == null);
}

/** `last` is what the same element had before, if anything. It only saves work: the result is the same without it. */
export function contentOf(tag: string, props: Record<string, unknown>, source: SourcePosition | null, last: Content | null = null): Content {
  const content: Content = { className: "", style: NO_TEXTS, attributes: NO_ATTRIBUTES, problems: NO_PROBLEMS, mayHaveId: false, written: null };
  const className = props["className"] ?? props["class"];
  if (className !== null && className !== undefined && !["boolean", "function", "symbol"].includes(typeof className)) content.className = String(className);
  if (last === null || !readStyleAgain(props["style"], content, last)) readStyle(props["style"], content, source);
  if (content.className !== "" && hasId(content.className)) content.mayHaveId = true;
  let attributes: Map<string, string> | null = null;
  for (const name in props) {
    const kind = kindOf(name);
    if (kind === "none" || kind === "eventThatNeverFires") continue;
    const value = props[name];
    if (kind === "event") {
      if (typeof value === "function") {
        addProblem(content, problem("eventHandler", name, "this event does not happen in Blood Video, so the function never runs", "Remove it. Use delayRender() to wait for something.", source));
      }
      continue;
    }
    // defaultValue and defaultChecked only count without value and checked.
    if ((name === "defaultValue" && props["value"] != null) || (name === "defaultChecked" && props["checked"] != null)) continue;
    const text = attributeText(name === "defaultChecked" ? "checked" : name, value);
    if (text === null || kind === "badName") continue;
    // React leaves these out, because an empty URL would load the page itself.
    if (text === "" && (name === "src" || (name === "href" && tag !== "a"))) continue;
    attributes ??= new Map();
    attributes.set(RENAMED.get(name) ?? name, text);
    if (hasId(text)) content.mayHaveId = true;
  }
  if (attributes !== null) {
    content.attributes = attributes;
    // The renderer says the same about a <style> in the frame that it draws, in the same words, so that the two become one. Noted, it is also
    // in all later frames, where the element may be gone here and not in a browser. The tag comes from the variable, because the renderer takes
    // a bundle with such a tag in its text for one that makes style sheets.
    if (timeFollowsVideo && staysInHead(tag, props, attributes)) {
      const fix = tag === "style" ? `Use a plain <${tag}>, without \`href\` and \`precedence\`.` : "Import the style sheet in a file of the project instead.";
      note(problem("attribute", `<${tag} href precedence>`, "React moves such an element out of the video, where it stays for later frames, and that is not supported", fix, source));
    }
  }
  if (props["dangerouslySetInnerHTML"] != null) {
    const found = problem("rawHtml", "dangerouslySetInnerHTML", "HTML text is not supported", "Write the elements as JSX.", source);
    // Some packages for styles give each rule only once in a run. The frames after that have the class and not the rule, so they need the error
    // too. What is noted stays for all later frames.
    if (timeFollowsVideo && tag === "style") note(found);
    else addProblem(content, found);
  }
  return content;
}

/** The same content, but not displayed. */
export function hiddenContent(content: Content): Content {
  const names = [...content.style.names];
  const values = [...content.style.values];
  const at = names.indexOf("display");
  if (at === -1) {
    names.push("display");
    values.push("none");
  } else values[at] = "none";
  return { ...content, style: { names, values }, written: null };
}
