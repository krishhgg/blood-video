// querySelector() and querySelectorAll(), if the time follows the video: https://dom.spec.whatwg.org/#dom-parentnode-queryselector with the
// selectors of https://www.w3.org/TR/selectors-4/ that ask for a tag, an id, a class or an attribute. What is known here are the elements of
// the project. Around them a page has others, such as <body> and some <div>. So a search that could find one of those, or needs to know which
// ones there are, is an error, and so is every other selector. An empty list always means that there is nothing.
import { boxesInBody } from "./body.ts";
import { stylesInHead } from "./head.ts";
import { inPage } from "./sizes.ts";
import { type HostElement, type HostNode, HostText, PROBLEM, STAGE } from "./tree.ts";

interface Attribute {
  name: string;
  /** "" if it only has to be there. */
  how: string;
  value: string;
  ignoresCase: boolean;
}
interface Compound {
  /** In small letters, because Chrome ignores the case, also in an <svg>. Null for any. */
  tag: string | null;
  ids: string[];
  classes: string[];
  attributes: Attribute[];
  /** Attributes that it must not have. */
  without: string[];
  /** How it follows the one before: " ", ">", "+" or "~". "" for the first one. */
  joint: string;
}
type Refuse = (why: string) => never;

const NAME = String.raw`-?[A-Za-z_\u0080-\uffff][\w\u0080-\uffff-]*|--[\w\u0080-\uffff-]*`;
const PART = new RegExp(String.raw`(\*)|(${NAME})|#(${NAME})|\.(${NAME})|\[\s*(${NAME})\s*(?:([~|^$*]?=)\s*(?:"([^"\\\n]*)"|'([^'\\\n]*)'|(${NAME}))\s*([iI]?)\s*)?\]`, "y");
/** The one use of :not() that is known: emotion asks for the styles that it has not made itself. */
const NOT = new RegExp(String.raw`:not\(\s*\[\s*(${NAME})\s*\]\s*\)`, "y");
const JOINT = /\s*([>+~,])\s*|\s+/y;
/** What a page has that is not from the project. An attribute such as data-… or a class is taken as one of the project. */
const AROUND = new Set(["html", "head", "body", "div", "script", "style", "meta", "link", "title", "base", "noscript"]);
/** The attributes of HTML whose values are compared without regard to case: https://html.spec.whatwg.org/multipage/semantics-other.html#case-sensitivity-of-selectors */
const WITHOUT_CASE = new Set(
  `accept accept-charset align alink axis bgcolor charset checked clear codetype color compact declare defer dir direction disabled enctype face frame hreflang
  http-equiv lang language link media method multiple nohref noresize noshade nowrap readonly rel rev rules scope scrolling selected shape target text type valign
  valuetype vlink`.split(/\s+/),
);

/** Null if it is not one of the selectors that are known here. */
function parse(text: string): Compound[][] | null {
  const lists: Compound[][] = [[]];
  let [at, joint] = [0, ""];
  const source = text.trim();
  while (at < source.length) {
    const one: Compound = { tag: null, ids: [], classes: [], attributes: [], without: [], joint };
    const start = at;
    for (;;) {
      PART.lastIndex = at;
      const found = PART.exec(source);
      if (found === null) {
        NOT.lastIndex = at;
        const not = NOT.exec(source);
        if (not === null) break;
        one.without.push(not[1]!.toLowerCase());
        at += not[0].length;
        continue;
      }
      const [all, any, tag, id, name, attribute, how, inDouble, inSingle, plain, flag] = found;
      if ((any ?? tag) !== undefined && at !== start) return null;
      if (tag !== undefined) one.tag = tag.toLowerCase();
      if (id !== undefined) one.ids.push(id);
      if (name !== undefined) one.classes.push(name);
      if (attribute !== undefined) one.attributes.push({ name: attribute.toLowerCase(), how: how ?? "", value: inDouble ?? inSingle ?? plain ?? "", ignoresCase: flag !== undefined && flag !== "" });
      at += all.length;
    }
    if (at === start) return null;
    lists.at(-1)!.push(one);
    if (at === source.length) return lists;
    JOINT.lastIndex = at;
    const next = JOINT.exec(source);
    if (next === null) return null;
    at += next[0].length;
    joint = next[1] ?? " ";
    if (joint === ",") {
      lists.push([]);
      joint = "";
    }
  }
  return null;
}

const isOfTheProject = ({ tag, ids, classes, attributes }: Compound): boolean =>
  (tag !== null && !AROUND.has(tag)) || ids.length > 0 || classes.length > 0 || attributes.some(({ name, how }) => /^(?:data-|aria-|role$)/.test(name) || (name === "id" && how !== ""));

function holds(value: string, how: string, wanted: string): boolean {
  switch (how) {
    case "": return true;
    case "=": return value === wanted;
    case "~=": return wanted !== "" && !/\s/.test(wanted) && value.split(/[\t\n\f\r ]+/).includes(wanted);
    case "|=": return value === wanted || value.startsWith(`${wanted}-`);
    case "^=": return wanted !== "" && value.startsWith(wanted);
    case "$=": return wanted !== "" && value.endsWith(wanted);
    default: return wanted !== "" && value.includes(wanted);
  }
}
function valueOf(node: HostElement, name: string, refuse: Refuse): string | null {
  const { className, attributes, style } = node.writable;
  if (name === "class") return className !== "" ? className : node.written === null && (node.props["className"] ?? node.props["class"] ?? null) === null ? null : refuse("an element has an empty class, and it is not known here if the attribute is there");
  if (name === "style") return style.names.length === 0 && node.written === null ? null : refuse("the text of the attribute style is not known here");
  for (const [known, value] of attributes) if (known.toLowerCase() === name) return value;
  return null;
}
const lower = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
function fits(node: HostElement, one: Compound, refuse: Refuse): boolean {
  if (one.tag !== null && node.tag.toLowerCase() !== one.tag) return false;
  if (!one.ids.every((id) => node.writable.attributes.get("id") === id)) return false;
  const classes = one.classes.length === 0 ? [] : node.writable.className.split(/[\t\n\f\r ]+/);
  if (!one.classes.every((name) => classes.includes(name))) return false;
  if (!one.without.every((name) => valueOf(node, name, refuse) === null)) return false;
  return one.attributes.every(({ name, how, value, ignoresCase }) => {
    const own = valueOf(node, name, refuse);
    if (own === null) return false;
    return ignoresCase || (!node.isSvg && WITHOUT_CASE.has(name)) ? holds(lower(own), how, lower(value)) : holds(own, how, value);
  });
}

const elementsIn = (nodes: readonly HostNode[]): HostElement[] => nodes.filter((node): node is HostElement => !(node instanceof HostText) && node.tag !== PROBLEM);
/** Null at the top of what the project renders. Our own element around it is not in a page. */
const parentOf = ({ parent }: HostElement): HostElement | null => (parent === null || parent.tag === STAGE ? null : parent);
/** Whether the selector up to its part `at` matches this element. */
function matches(node: HostElement, chain: readonly Compound[], at: number, refuse: Refuse): boolean {
  const one = chain[at]!;
  if (!fits(node, one, refuse)) return false;
  if (at === 0) return true;
  const before = chain[at - 1]!;
  if (one.joint === " " || one.joint === ">") {
    for (let up = parentOf(node); up !== null; up = parentOf(up)) {
      if (matches(up, chain, at - 1, refuse)) return true;
      if (one.joint === ">") return false;
    }
    if ((!node.isInPage && !node.isInHead) || isOfTheProject(before)) return false;
    // Everything is inside of these two, and what a script has put into <body> is right in there.
    const isBare = before.ids.length + before.classes.length + before.attributes.length + before.without.length === 0;
    if (at === 1 && isBare && node.isInHead && (before.tag === "head" || (one.joint === " " && before.tag === "html"))) return true;
    if (at === 1 && isBare && !node.isInHead && (one.joint === " " ? before.tag === "html" || before.tag === "body" : before.tag === "body" && node.isInBody)) return true;
    return refuse("it asks for an element around those of the project, and which ones there are is not known here");
  }
  const parent = parentOf(node);
  const siblings = elementsIn(parent !== null ? parent.shownChildren : node.isInHead ? stylesInHead() : node.isInPage ? (node.isInBody ? [] : inPage()) : [node]);
  const place = siblings.indexOf(node);
  for (let i = place - 1; i >= 0; i--) {
    if (matches(siblings[i]!, chain, at - 1, refuse)) return true;
    if (one.joint === "+") return false;
  }
  if (parent !== null || (!node.isInPage && !node.isInHead) || isOfTheProject(before)) return false;
  return refuse("it asks for an element beside those of the project, and which ones there are is not known here");
}

/** styled-components looks for these two before it makes a <style>. Recorded: the page around the project has neither. */
const NO_NONCE = /^meta\[(?:property="csp-nonce"|name="sc-nonce")\]$/;
/** All elements that it finds, in their order in the page. `inside` is what is searched: an element, the head, or with null the document. */
export function search(text: string, inside: HostElement | "head" | null, refuse: Refuse): HostElement[] {
  if (inside === "head" && NO_NONCE.test(text)) return [];
  const lists = parse(text);
  if (lists === null) return refuse("only selectors with a tag, #id, .class and [attribute] are supported, joined with a space, >, + and ~, and lists of them");
  // In the page, what is inside of an element of the project is one of the project too.
  if ((inside === null || inside === "head") && !lists.every((chain) => isOfTheProject(chain.at(-1)!) || chain.some((one, at) => isOfTheProject(one) && chain.slice(at + 1).every(({ joint }) => joint === " " || joint === ">")))) {
    return refuse("it could also find elements of the page around the project, which are not known here");
  }
  const found: HostElement[] = [];
  const visit = (nodes: readonly HostNode[]) => {
    for (const node of elementsIn(nodes)) {
      if (lists.some((chain) => matches(node, chain, chain.length - 1, refuse))) found.push(node);
      visit(node.shownChildren);
    }
  };
  if (inside === null || inside === "head") visit(stylesInHead());
  if (inside === "head") return found;
  if (inside !== null) visit(inside.shownChildren);
  else {
    visit(inPage());
    visit(boxesInBody());
  }
  return found;
}
