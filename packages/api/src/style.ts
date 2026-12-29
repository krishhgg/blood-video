// React's props to CSS text and HTML attributes. The rules are React's own, and test/content.test.ts compares them with react-dom.
import { type Diagnostic, problem, type SourcePosition } from "./problem.ts";

/** Everything SceneOps says about one element, apart from its children. */
export interface Content {
  className: string;
  /** In the order of the style object. */
  style: Map<string, string>;
  attributes: Map<string, string>;
  problems: Diagnostic[];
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

const cssNames = new Map<string, string>([["cssFloat", "float"]]);
function cssName(name: string): string {
  let known = cssNames.get(name);
  if (known === undefined) {
    known = name.startsWith("--") ? name : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).replace(/^ms-/, "-ms-");
    cssNames.set(name, known);
  }
  return known;
}

function readStyle(style: unknown, content: Content, source: SourcePosition | null): void {
  if (style === null || style === undefined) return;
  if (typeof style !== "object") throw new TypeError(`The style prop needs an object, such as {marginRight: 5}, but got ${typeof style}.`);
  for (const key in style) {
    const value = (style as Record<string, unknown>)[key];
    if (value === null || value === undefined || typeof value === "boolean" || value === "" || key === "") continue;
    const name = cssName(key);
    let text: string;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        content.problems.push(problem("styleValue", `${key}: ${value}`, "this is not a number that CSS can use", "Check the calculation that gives this value.", source));
        continue;
      }
      text = value === 0 || UNITLESS.has(name) || name.startsWith("--") ? `${value}` : `${value}px`;
    } else {
      text = String(value).trim();
      if (text === "") continue;
      if (/!\s*important$/i.test(text)) {
        content.problems.push(problem("styleValue", `${key}: ${text}`, "browsers ignore a style prop with !important, so it is left out", "Remove !important.", source, "warning"));
        continue;
      }
    }
    // Two spellings of one name: the later one counts, in its own place.
    content.style.delete(name);
    content.style.set(name, text);
  }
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

export function contentOf(tag: string, props: Record<string, unknown>, source: SourcePosition | null): Content {
  const content: Content = { className: "", style: new Map(), attributes: new Map(), problems: [] };
  const className = props["className"] ?? props["class"];
  if (className !== null && className !== undefined && !["boolean", "function", "symbol"].includes(typeof className)) content.className = String(className);
  readStyle(props["style"], content, source);
  for (const name in props) {
    if (NOT_ATTRIBUTES.has(name)) continue;
    const value = props[name];
    if (/^on[A-Z]/.test(name)) {
      if (typeof value === "function" && !NEVER_FIRES.test(name)) {
        content.problems.push(problem("eventHandler", name, "this event does not happen in Blood Video, so the function never runs", "Remove it. Use delayRender() to wait for something.", source));
      }
      continue;
    }
    // defaultValue and defaultChecked only count without value and checked.
    if ((name === "defaultValue" && props["value"] != null) || (name === "defaultChecked" && props["checked"] != null)) continue;
    const text = attributeText(name === "defaultChecked" ? "checked" : name, value);
    if (text === null) continue;
    // React leaves these out, because an empty URL would load the page itself.
    if (text === "" && (name === "src" || (name === "href" && tag !== "a"))) continue;
    if (!/^[A-Za-z_:][\w:.\-\u00B7-\uFFFD]*$/.test(name)) continue;
    content.attributes.set(RENAMED.get(name) ?? name, text);
  }
  if (props["dangerouslySetInnerHTML"] != null) {
    content.problems.push(problem("rawHtml", "dangerouslySetInnerHTML", "HTML text is not supported", "Write the elements as JSX.", source));
  }
  return content;
}
