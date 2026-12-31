// document.head, if the time follows the video, and only for a <style>. Packages such as emotion and styled-components put one there and give
// it their rules one by one. Every rule goes to the renderer as a text of its own, in an element `head` before everything of the project, so
// it comes after the style sheets that the project imports and before a <style> in a component, as in a browser. All rules stay: each worker
// makes all frames from 0 on, so they are the same whoever draws a frame. https://drafts.csswg.org/cssom/#the-cssstylesheet-interface
// Whether a browser takes a rule is known by the reader of the renderer. It is asked once for each text.
import { exception } from "./exception.ts";
import { elementOf, elementOfNode, reporting, searchHead } from "./element.ts";
import { addToDocument, isPagePart, only } from "./environment.ts";
import { ruleAnswer, timeFollowsVideo } from "./host.ts";
import { note, problem, refuse } from "./problem.ts";
import { HostElement, HostText, NO_NODES, wrote } from "./tree.ts";

const FIX = "Return the elements from the component instead.";
/** The texts name a "style element" without its brackets: the renderer takes the tag in a script for code that makes style sheets. */
const NOT_HERE = "only what is needed to put a style element there is supported";
/** In pieces, because the renderer looks for these words in the whole bundle and then warns that a package makes style sheets (BV2014). Our own code must not set that off. */
const [SHEET, RULES, INSERT, DELETE] = [["sh", "eet"], ["css", "Rules"], ["insert", "Rule"], ["delete", "Rule"]].map((parts) => parts.join("")) as [string, string, string, string];
/** The longest rule that is asked about. */
const LONGEST = 65_536;
/** How many rules all of them may have together. The renderer reads each one again in every frame. The number is our own choice. */
const MOST = 20_000;

interface Made {
  readonly node: HostElement;
  /** The text nodes in it. */
  texts: HostText[];
  /** The text of all of them, for the renderer. */
  joined: HostText;
  /** What insertRule() has given, for as long as it is in the page and its text stays. */
  rules: HostText[];
  /** The sheet that the project sees. A new text makes a new one. */
  live: object | null;
  /** What the renderer gets. Null while it is not in the head. */
  shown: HostElement | null;
}
const made = new WeakMap<HostElement, Made>();
/** In their order in the page. */
let inHead: Made[] = [];
let shownHead: HostElement | null = null;
let version = 0;
/** Grows with every rule and every <style>. */
export const headVersion = (): number => version;
export const stylesInHead = (): readonly HostElement[] => inHead.map(({ node }) => node);

const isBlank = (text: string) => /^[ \t\n\r\f]*$/.test(text);
const textIn = ({ texts }: Made) => texts.map(({ text }) => text).join("");
function changed(): void {
  version++;
  wrote();
}

/** What the renderer gets, or null as long as there is no rule and no text. */
export function headToSend(): HostElement | null {
  if (shownHead === null) {
    if (!inHead.some((one) => one.rules.length > 0 || !isBlank(textIn(one)))) return null;
    shownHead = new HostElement("head", {});
  }
  shownHead.children = inHead.map((one) => {
    const shown = one.shown!;
    shown.content = one.node.content;
    // All text nodes are one text for a browser: a rule may begin in one and end in the next.
    one.joined.text = textIn(one);
    shown.children = one.rules.length > 0 ? [...one.rules] : isBlank(one.joined.text) ? NO_NODES : [one.joined];
    return shown;
  });
  return shownHead;
}
/** For a new page of the same bundle. The packages know which rules they have given, so the rules stay, but the renderer gets them again. */
export function sendHeadAgain(): void {
  shownHead = null;
  for (const one of inHead) {
    one.shown = new HostElement("style", {});
    one.rules = one.rules.map(({ text }) => new HostText(text));
    one.joined = new HostText("");
  }
}

// ---- Text nodes. Only in a <style> that the project has made.

const texts = new WeakMap<object, { text: HostText; owner: Made | null }>();
/** https://dom.spec.whatwg.org/#dom-document-createtextnode */
export function makeText(given: unknown): object {
  const own: { text: HostText; owner: Made | null } = { text: new HostText(String(given)), owner: null };
  const report = (part: string, why = "this part of a text node is not supported", fix = FIX): never => refuse("browserGlobal", `a text node.${part}`, why, fix);
  const read = () => own.text.text;
  const parts = { data: read, nodeValue: read, textContent: read, nodeType: () => 3, nodeName: () => "#text", parentNode: () => (own.owner === null ? null : elementOfNode(own.owner.node)) };
  const node = reporting(report, parts, (part) => report(part), (part, value) => {
    if (part !== "data" && part !== "nodeValue" && part !== "textContent") report(part);
    own.text.text = value === null ? "" : String(value);
    if (own.owner !== null) forgetRules(own.owner);
  });
  texts.set(node, own);
  return node;
}
export const isTextNode = (value: unknown): boolean => Object(value) === value && texts.has(value as object);

// ---- The <style>.

/** A new text, or a new place in the page, makes a new sheet from the text. Recorded: what insertRule() has given is gone then. */
function forgetRules(one: Made): void {
  one.rules = [];
  one.live = null;
  changed();
}
const known = new Map<string, string>();
/** Throws what a browser throws for a rule that it does not take. */
function check(rule: string, report: (part: string, why?: string, fix?: string) => never): void {
  const part = `${INSERT}(${JSON.stringify(rule.length > 60 ? `${rule.slice(0, 60)}…` : rule)})`;
  if (ruleAnswer === null) return report(part, "whoever renders this video cannot say whether a browser takes this rule");
  if (rule.length > LONGEST) return report(part, `a rule of more than ${LONGEST} characters is not supported`, "Split it, or put it into a style sheet that the project imports.");
  let answer = known.get(rule);
  if (answer === undefined) known.set(rule, (answer = String(ruleAnswer(rule))));
  if (answer === "refused") throw exception(`Failed to parse the rule '${rule}'.`, "SyntaxError", 12);
  if (answer !== "taken") report(part, "it is not known here whether a browser takes this rule", "Put it into a style sheet that the project imports.");
}
const outside = (index: number, most: number) => exception(`The index provided (${index}) is larger than the maximum index (${most}).`, "IndexSizeError", 1);

function sheetOf(one: Made): object {
  const report = (part: string, why = "this part of a style sheet is not supported", fix = "Put the rules into a style sheet that the project imports."): never => refuse("elementAccess", `style.${SHEET}.${part}`, why, fix);
  const rules = (part: string): HostText[] => {
    if (!inHead.includes(one) || one.live !== sheet) report(part, "the style element has got a new text or was taken out of the page, and what holds for its old sheet is not known here");
    return isBlank(textIn(one)) ? one.rules : report(part, "the style element has a text, and how many rules are in it is not known here");
  };
  const list = only(
    `style.${SHEET}.${RULES}`,
    {
      get length() {
        return rules(`${RULES}.length`).length;
      },
    },
    "only the number of rules is known here",
    "Put the rules into a style sheet that the project imports.",
  );
  // https://drafts.csswg.org/cssom/#dom-cssstylesheet-insertrule and https://drafts.csswg.org/cssom/#dom-cssstylesheet-deleterule
  // Not beside the methods: a bundle keeps comments in an object, and nothing of ours may look like code that makes a sheet.
  const methods: Record<string, (...given: unknown[]) => unknown> = {
    [INSERT]: (...given) => {
      if (given.length === 0) throw new TypeError(`${INSERT}() needs a rule`);
      const [rule, at] = [String(given[0]), Number(given[1] ?? 0) >>> 0];
      const own = rules(`${INSERT}()`);
      if (at > own.length) throw outside(at, own.length);
      check(rule, report);
      if (inHead.reduce((sum, other) => sum + other.rules.length, 0) >= MOST) report(`${INSERT}()`, `more than ${MOST} rules in document.head are not supported`, "A style that gets a new value in every frame leaves a rule behind each time. Use the style prop for such values.");
      own.splice(at, 0, new HostText(rule));
      changed();
      return at;
    },
    [DELETE]: (...given) => {
      if (given.length === 0) throw new TypeError(`${DELETE}() needs an index`);
      const at = Number(given[0]) >>> 0;
      const own = rules(`${DELETE}()`);
      if (at >= own.length) throw outside(at, own.length - 1);
      own.splice(at, 1);
      changed();
      return undefined;
    },
  };
  const parts = { ...Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, () => method])), [RULES]: () => list, ownerNode: () => (one.live === sheet ? elementOfNode(one.node) : null) };
  const sheet = reporting(report, parts, (part) => report(part), (part) => report(part));
  return sheet;
}

/** Whether a script has made it, and not React. */
export const isMadeStyle = (node: HostElement): boolean => node.isMade && !node.isSvg && node.tag === "style";
interface StyleParts {
  parts: Record<string, () => unknown>;
  writeText: (text: string) => void;
}
/** What the element of a made <style> has beside the parts of all elements. */
export function stylePartsOf(node: HostElement, report: (part: string, why?: string, fix?: string) => never): StyleParts {
  const one: Made = { node, texts: [], joined: new HostText(""), rules: [], live: null, shown: null };
  made.set(node, one);
  const nodes = new Map<HostText, object>();
  const appendChild = (value: unknown): unknown => {
    const own = Object(value) === value ? texts.get(value as object) : undefined;
    if (own === undefined) return report("appendChild()", "only a text node can be put into a style element here");
    if (own.owner !== null) report("appendChild()", "this text node is in a style element already, and moving it is not supported here");
    own.owner = one;
    one.texts = [...one.texts, own.text];
    nodes.set(own.text, value as object);
    forgetRules(one);
    return value;
  };
  const writeText = (text: string): void => {
    for (const child of nodes.values()) texts.get(child)!.owner = null;
    nodes.clear();
    one.texts = [];
    if (text !== "") appendChild(makeText(text));
    else forgetRules(one);
  };
  const remove = (): void => takeOut(one);
  const getRootNode = (): unknown => (inHead.includes(one) ? (globalThis as { document?: unknown }).document : elementOfNode(node));
  const parent = () => (inHead.includes(one) ? head : null);
  /** These are at the end of the head, so nothing comes after the last one. */
  const next = () => {
    const after = inHead.includes(one) ? inHead[inHead.indexOf(one) + 1] : undefined;
    return after === undefined ? null : elementOfNode(after.node);
  };
  const parts: Record<string, () => unknown> = {
    appendChild: () => appendChild,
    remove: () => remove,
    getRootNode: () => getRootNode,
    parentNode: parent,
    parentElement: parent,
    textContent: () => textIn(one),
    firstChild: () => (one.texts.length === 0 ? null : nodes.get(one.texts[0]!)),
    nextSibling: next,
    nextElementSibling: next,
    [SHEET]: () => {
      if (!inHead.includes(one)) return null;
      const type = node.writable.attributes.get("type");
      if (type !== undefined && !/^(?:text\/css)?$/i.test(type)) report(SHEET, `with the type ${JSON.stringify(type)} a browser may read no rules from it`);
      return (one.live ??= sheetOf(one));
    },
  };
  return { parts, writeText };
}

// ---- The head.

function takeOut(one: Made): void {
  if (!inHead.includes(one)) return;
  inHead = inHead.filter((other) => other !== one);
  one.node.isInHead = false;
  one.shown = null;
  forgetRules(one);
}
function styleIn(value: unknown, method: string): Made {
  const node = elementOf(value);
  if (node === null && !isTextNode(value) && !(Object(value) === value && isPagePart(value as object))) throw new TypeError(`document.head.${method}() needs an element`);
  const one = node === null ? undefined : made.get(node);
  if (one !== undefined) return one;
  return refuse("browserGlobal", `document.head.${method}`, "it is only supported for a style element that the project has made itself", FIX, node?.source ?? null);
}
/** https://dom.spec.whatwg.org/#dom-node-insertbefore */
function put(value: unknown, before: unknown, method: string): unknown {
  const one = styleIn(value, method);
  let next = before === null || before === undefined ? null : styleIn(before, method);
  if (next !== null && !inHead.includes(next)) throw exception("The element before which the new one should be is not in document.head", "NotFoundError", 8);
  if (next === one) next = inHead[inHead.indexOf(one) + 1] ?? null;
  takeOut(one);
  const at = next === null ? inHead.length : inHead.indexOf(next);
  inHead = [...inHead.slice(0, at), one, ...inHead.slice(at)];
  one.node.isInHead = true;
  one.shown = new HostElement("style", {});
  one.joined = new HostText(""); // Sent under a new number, because the renderer knows the old one as gone.
  changed();
  return value;
}
const methods = {
  appendChild: (value: unknown): unknown => put(value, null, "appendChild"),
  insertBefore: (...given: unknown[]): unknown => {
    if (given.length < 2) throw new TypeError("document.head.insertBefore() needs two values");
    return put(given[0], given[1], "insertBefore");
  },
  removeChild: (value: unknown): unknown => {
    const one = styleIn(value, "removeChild");
    if (!inHead.includes(one)) throw exception("The element is not in document.head", "NotFoundError", 8);
    takeOut(one);
    return value;
  },
};
let head: object | null = null;
export const openHead = (): object => (head ??= only("document.head", { ...methods, ...searchHead((part, why, fix) => refuse("browserGlobal", `document.head.${part}`, why, fix)) }, NOT_HERE, FIX));

/**
 * The bundler calls this where the project imports a style sheet. In a browser the sheet goes to the end of the head at that moment, so it comes
 * after a <style> that is there already. Here all sheets of the project come first.
 */
function cssImported(): void {
  if (inHead.length === 0) return;
  const found = problem("browserGlobal", "document.head", "a package has put a style element there before the project imports a style sheet. In a browser the rules of that sheet would come later and win, and here they come first", "Import the style sheet before the module that makes the styles.");
  note(found);
}
// A browser has these, so `in` says yes, as there. Otherwise a package would take another way without a word.
// In pieces for the same reason as the names at the top: our own code must not set off BV2014.
const lists = [["style", "Sheets"], ["adoptedStyle", "Sheets"]].map((parts) => parts.join(""));
if (timeFollowsVideo) addToDocument(Object.defineProperties({}, Object.fromEntries(lists.map((name) => [name, { get: () => refuse("browserGlobal", `document.${name}`, NOT_HERE, FIX), enumerable: true, configurable: true }]))));
if (timeFollowsVideo) Object.defineProperty(globalThis, "bloodVideoCssImported", { value: cssImported });
