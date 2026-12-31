// Elements that a script puts into <body>. The layout knows nothing of them, so they are only allowed as long as nobody could see them:
// an empty <div> over the page or beside it, as code makes one that later draws something on a click. Before each picture they are looked
// at again, because a style or a text can come at any time. "It cannot be seen" has to be certain, and "it could be" can be wrong.
// What Chrome answers is in test/fixtures/window/questions.ts, and which styles stay unseen there in test/fixtures/body/styles.ts.
import { SPACE, trimmed, isImportant, withoutImportant } from "./css-text.ts";
import { exception } from "./exception.ts";
import { elementOf } from "./element.ts";
import { addToBody, isPagePart } from "./environment.ts";
import { sheetText } from "./host.ts";
import { type Diagnostic, problem, refuse } from "./problem.ts";
import { type Need, readSheet } from "./sheet-names.ts";
import { hasStyleElement, type HostElement } from "./tree.ts";

const FIX = "Return the elements from the component instead.";
/** In the order in which they are in the page, behind everything of the project. */
let boxes: HostElement[] = [];
export const boxesInBody = (): readonly HostElement[] => boxes;
/** For a new page. */
export function emptyBody(): void {
  for (const box of boxes) box.isInBody = false;
  boxes = [];
}
/** https://dom.spec.whatwg.org/#dom-childnode-remove. For an element that is nowhere, nothing happens. */
export function takeFromBody(node: HostElement): void {
  node.isInBody = false;
  boxes = boxes.filter((box) => box !== node);
}

function given(value: unknown, method: string): HostElement {
  const node = elementOf(value);
  if (node === null && !(Object(value) === value && isPagePart(value as object))) throw new TypeError(`document.body.${method}() needs an element`);
  if (node === null || !node.isMade) return refuse("browserGlobal", `document.body.${method}`, "it is only supported for an element that the project has made itself", FIX, node?.source ?? null);
  return node;
}
/** https://dom.spec.whatwg.org/#dom-node-appendchild */
function appendChild(value: unknown): unknown {
  const node = given(value, "appendChild");
  if (node.isSvg || node.tag !== "div") return refuse("browserGlobal", "document.body.appendChild", `a <${node.tag}> there could be seen, and only an empty <div> is supported`, FIX);
  takeFromBody(node); // A second time moves it to the end.
  boxes.push(node);
  node.isInBody = true;
  return value;
}
/** https://dom.spec.whatwg.org/#dom-node-removechild */
function removeChild(value: unknown): unknown {
  const node = given(value, "removeChild");
  if (!node.isInBody) throw exception("The element is not in document.body", "NotFoundError", 8);
  takeFromBody(node);
  return value;
}
export const openBody = (): void => addToBody({ appendChild, removeChild });

// ---- Whether a box could be seen.

const words = (list: string): string[] => list.trim().split(/\s+/);
/** With any value they paint nothing on an element that has nothing in it, and no scrollbar. */
const UNSEEN = new Set(
  words(`
  position top right bottom left z-index width height min-width min-height max-width max-height box-sizing
  pointer-events user-select touch-action cursor opacity visibility transform transform-origin rotate scale translate will-change isolation contain
  color color-scheme line-height letter-spacing white-space tab-size list-style border-radius border-color outline-color outline-offset
  gap align-items align-content justify-items justify-content place-items place-content -webkit-text-size-adjust -webkit-tap-highlight-color`),
);
const UNSEEN_FAMILY = /^(?:--|(?:inset|margin|padding|font|text|flex|grid|transition)(?:-|$)|border-(?:[a-z]+-){1,2}(?:color|radius)$)/;
const NONE = /^none$/i;
const NO_LINE = new RegExp(`^(?:0(?:px)?|none)(?:${SPACE}+(?:solid|dashed|dotted|double))?$`, "i");
const NO_WIDTH = new RegExp(`^0(?:px)?(?:${SPACE}+0(?:px)?){0,3}$`);
const CUT = new RegExp(`^(?:hidden|visible|clip)(?:${SPACE}+(?:hidden|visible|clip))?$`, "i");
/** Something with :has() on <html>, <body> or any element. */
const HAS = new RegExp(String.raw`(?:^|[\t\n\f\r >+~,()])(?:html|body|\*)?(?:[:[#&][^\t\n\f\r >+~,().]*)?:has\(`, "i");
/** With these values too. */
const HARMLESS: readonly (readonly [name: RegExp, value: RegExp])[] = [
  [/^display$/, /^(?:none|contents|block|inline|inline-block|flex|inline-flex|grid|inline-grid)$/i],
  [/^overflow(?:-[xy])?$/, CUT],
  [/^(?:border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|outline)$/, NO_LINE],
  [/^(?:border|outline)(?:-[a-z]+){0,2}-width$/, NO_WIDTH],
  [/^(?:border|outline)(?:-[a-z]+){0,2}-style$/, NONE],
  [/^background$/, /^(?:none|transparent)$/i],
  [/^background-color$/, /^transparent$/i],
  [/^(?:background-image|box-shadow|filter|backdrop-filter|animation|animation-name)$/, NONE],
  [/^content$/, /^(?:none|normal)$/i],
];
const isUnseen = (name: string, value: string): boolean => UNSEEN.has(name) || UNSEEN_FAMILY.test(name) || HARMLESS.some(([names, values]) => names.test(name) && values.test(value));

/** What a rule for a <div> without a class could paint, or null. Only the renderer knows which rule wins, so each one counts. */
function paintedBySheet(css: string): string | null {
  let found: string | null = null;
  const mayMatch = ({ tag, classes }: Need) => classes.length === 0 && (tag === null || tag === "div");
  const loadsMore = readSheet(css, {
    declaration(name, text, needs, inKeyframes) {
      if (found !== null || inKeyframes) return; // An animation is only seen if something names it.
      const value = withoutImportant(text);
      const isForced = isImportant(text);
      // Without `content` there is no ::before, whatever else it is given.
      const isBad = ({ isPseudo }: Need) => (isPseudo ? name === "content" && !isUnseen(name, value) : !isUnseen(name, value) || (name === "position" && isForced));
      if (needs.some((need) => mayMatch(need) && isBad(need))) found = `${name}: ${value}`;
    },
    selector(text, around) {
      // `html:has(#box) p` is about an element of the project, and the renderer does not know the box. Around the box are only <html> and <body>.
      const inside = around.length > 0 && around.every(({ classes }) => classes.length > 0) ? text.replace(/&:has\(/gi, "") : text;
      if (HAS.test(inside)) found ??= "something through a selector with :has()";
    },
  });
  return loadsMore ? "another sheet, which @import loads" : found;
}
let painted: { reason: string | null } | null = null;

function reasonFor(box: HostElement): string | null {
  // What is shown, also if something else than a write has changed it.
  const { className, style, attributes } = box.content;
  if (box.shownChildren.length > 0) return "it has a text";
  if (className !== "") return "it has a class";
  for (const name of attributes.keys()) if (!/^(?:id|role|(?:aria|data)-.*)$/.test(name)) return `it has the attribute ${name}`;
  for (const [at, name] of style.names.entries()) if (!isUnseen(name, trimmed(style.values[at]!))) return `its style has ${name}: ${style.values[at]!}`;
  // In the flow it would make the page longer, or move what is beside it.
  if (!/^(?:fixed|absolute)$/i.test(style.values[style.names.indexOf("position")] ?? "")) return "its style has neither position: fixed nor position: absolute, so it could move something";
  if (sheetText === null) return "whoever renders this video does not say which style sheets it has";
  if (hasStyleElement()) return "the project has an element named style, and what is in it is not known here";
  painted ??= { reason: paintedBySheet(sheetText) };
  return painted.reason === null ? null : `a style sheet may give it ${painted.reason}`;
}
/** To be asked before each picture. */
export function seenInBody(): Diagnostic[] {
  return boxes.flatMap((box) => {
    const reason = reasonFor(box);
    return reason === null ? [] : [problem("browserGlobal", "document.body.appendChild", `the <div> that a script has put there could be seen, and nothing would draw it: ${reason}`, FIX)];
  });
}
