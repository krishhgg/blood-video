// The elements that React has built, and the changes that turn the last message's tree into this one.
//
// Changes are found by comparing the two trees once per frame, not by recording what React did. React may build elements that it
// throws away, or commit several times before a frame is complete, and none of that may reach the message.
import type { Drawing } from "./canvas.ts";
import { type Diagnostic, note, problem, type SourcePosition } from "./problem.ts";
import { sourceOf } from "./sources.ts";
import { type Content, contentOf, hasId, hiddenContent, ID_PREFIX, type Texts } from "./style.ts";
import { SceneWriter } from "./wire.ts";
import { shownAgain, withChanges, withStyle, writtenNames } from "./written.ts";

export type Props = Record<string, unknown>;

/**
 * Host elements that only our own components create. They never reach a message. A PROBLEM has a `problem`, or a `check` that looks at
 * the nodes beside it once the frame is complete.
 */
export const STAGE = "blood-video:stage";
export const PROBLEM = "blood-video:problem";
export const LISTED = "blood-video:composition";

/** What the last message said about an element. */
interface Sent {
  content: Content;
  source: SourcePosition | null;
  children: readonly HostNode[];
  /** The version of what is drawn on it. */
  drawing: number;
}

/** One for all elements without children, because an empty list for each takes memory. Frozen, so that a write by mistake is an error. */
export const NO_NODES: readonly HostNode[] = Object.freeze([]);

/** What the project has written to an element through a ref. */
interface Written {
  /** What React's props say. */
  own: Content;
  /** What is shown, also while React hides the element. */
  shown: Content;
  /** Shown in place of the children, if the project has set `textContent`. */
  text: readonly HostText[] | null;
}

const MOVED = ["transform", "opacity", "-webkit-transform", "all"];
let styleElements = false;
/** Whether React has made a <style> since the project was loaded. */
export const hasStyleElement = (): boolean => styleElements;
let writes = 0;
/** Grows each time a project writes to an element through a ref, or an animation gives it another value. */
export const writeCount = (): number => writes;
/** For what a project writes to the page beside its elements. */
export const wrote = (): void => void writes++;

const NO_WATCHERS: readonly never[] = Object.freeze([]);

export class HostElement {
  /** 0 until the node has been sent. */
  id = 0;
  hidden = false;
  children: readonly HostNode[] = NO_NODES;
  sent: Sent | null = null;
  readonly tag: string;
  readonly isSvg: boolean;
  props: Props;
  /** What is shown. */
  content: Content;
  source: SourcePosition | null;
  written: Written | null = null;
  /** Null at the top, and once React has taken it away. */
  parent: HostElement | null = null;
  /** At the top of what React renders. False once React has taken it away. */
  isAtTop = false;
  /** Whether a script has made it, and React has not. */
  isMade = false;
  /** Whether a script has put it into <body>. See body.ts. */
  isInBody = false;
  /** Whether a script has put it into <head>. See head.ts. */
  isInHead = false;
  /** What an animation shows in place of the styles. Null if there is none. */
  animated: ReadonlyMap<string, string> | null = null;
  /** Whether it may have had another transform or opacity before, from which a transition would come. */
  mayComeFromValue = false;
  /** What a ref gets, once one has asked. */
  instance: object | null = null;
  /** What is on a canvas, once the project has asked for its context. */
  drawing: Drawing | null = null;
  /** Each is told the name of an attribute, once for each time that somebody writes it. See mutation-observer.ts. */
  watchers: readonly ((attribute: string) => void)[] = NO_WATCHERS;

  constructor(tag: string, props: Props, isSvg = false) {
    this.tag = tag;
    this.isSvg = isSvg;
    this.props = props;
    this.source = sourceOf(props);
    this.content = contentOf(tag, props, this.source);
    this.#readText();
    if (tag === "style") styleElements = true;
  }
  /** False too while React is still building it. */
  get isInPage(): boolean {
    let top: HostElement = this;
    while (top.parent !== null) top = top.parent;
    return top.isAtTop || top.isInBody;
  }
  update(props: Props) {
    const before = this.props;
    this.props = props;
    this.source = sourceOf(props);
    if (this.drawing !== null && (before["width"] !== props["width"] || before["height"] !== props["height"])) this.drawing.reset();
    this.#checkField(before, props);
    const { written } = this;
    if (this.watchers.length > 0) {
      for (const name of writtenNames(this.writable, before, props, contentOf(this.tag, props, this.source))) this.tell(name);
    }
    if (written !== null) {
      written.own = contentOf(this.tag, props, this.source, written.own);
      written.shown = withChanges(written.shown, before, props, written.own, (name) => this.#unclear(`React takes away ${name}`, "the project has written a short form that covers it, and what is left of that has no text here"));
      if (written.text !== null) {
        // React writes its text only if it has changed. The node that was replaced is gone on the other side, so this needs a new one.
        const text = onlyText(this.tag, props);
        // The text of a <style> can be in another prop than its children.
        const isSame = before["children"] === props["children"] && onlyText(this.tag, before) === text;
        if (isSame || text === null) return this.#show();
        written.text = null;
        this.children = NO_NODES;
      }
    }
    this.#show();
    this.#readText();
  }
  /**
   * Once an <input> has shown a text, only `value` changes it: a new `defaultValue` is in the attribute, but not in the picture. Recorded with
   * React 19 in Chrome. So the picture would depend on the frame with which a tab begins.
   */
  #checkField(before: Props, props: Props) {
    if (this.tag !== "input" || (props["value"] ?? null) !== null) return;
    const had = before["value"] ?? null;
    const [old, now] = [String(had ?? before["defaultValue"] ?? ""), String(props["defaultValue"] ?? "")];
    if (old === now || (had === null && old === "")) return;
    note(problem("elementAccess", "<input> with another defaultValue", "a browser goes on to show the first one, so the picture would depend on the frame that it began with", "Use `value` for a text that changes.", this.source));
  }
  #unclear(what: string, why: string) {
    note(problem("elementAccess", `${this.tag} ref: ${what}`, why, "Let either React or the ref write this, and not both.", this.source));
  }
  #readText() {
    const text = onlyText(this.tag, this.props);
    if (text === null) return;
    const [known] = this.children;
    if (text === "") this.children = NO_NODES;
    else if (known instanceof HostText) known.text = text;
    else this.children = [new HostText(text)];
  }
  /** React hides what it has already built while something beside it is still loading. */
  setHidden(hidden: boolean) {
    if (this.hidden !== hidden) this.tell("style");
    this.hidden = hidden;
    if (!hidden && this.written !== null) this.written.shown = shownAgain(this.written.shown, this.written.own);
    this.#show();
  }
  #show() {
    const content = this.written?.shown ?? contentOf(this.tag, this.props, this.source, this.content);
    const before = this.content;
    let next = content;
    for (const [name, value] of this.animated ?? []) next = withStyle(next, name, value);
    this.content = this.hidden ? hiddenContent(next) : next;
    this.mayComeFromValue ||= before.className !== content.className || MOVED.some((name) => before.style.names.includes(name));
  }

  /** What a write through a ref changes and reads. Without the `display` that React hides the element with. */
  get writable(): Content {
    return this.written?.shown ?? (this.hidden || this.animated !== null ? contentOf(this.tag, this.props, this.source) : this.content);
  }
  /** Somebody has written this attribute, also if its text is the same as before. */
  tell(attribute: string) {
    for (const watcher of this.watchers) watcher(attribute);
  }
  /** Writes what the project gives through a ref. It is in `content` at once. */
  write(shown: Content) {
    writes++;
    this.#beWritten().shown = shown;
    this.#show();
  }
  /** What an animation gives stays apart from the styles, which are there again after it. */
  animate(values: ReadonlyMap<string, string> | null) {
    const before = this.animated;
    if (before?.size !== values?.size || [...(values ?? [])].some(([name, value]) => before!.get(name) !== value)) writes++;
    this.animated = values;
    this.#show();
  }
  /** Puts a text in place of the children. */
  writeText(text: string) {
    writes++;
    const written = this.#beWritten();
    const known = written.text?.[0];
    if (text === "") written.text = this.children.length === 0 ? null : (NO_NODES as readonly HostText[]);
    else if (known) known.text = text;
    else written.text = [new HostText(text)];
  }
  #beWritten(): Written {
    const own = this.writable;
    return (this.written ??= { own, shown: own, text: null });
  }
  /** React is about to add, move or take away a child. In a browser this gives a mix with the written text, or an exception. */
  childrenChange() {
    if (this.written?.text) this.#unclear("React changes the children", "the project has set textContent on this element, so a browser would show a mix of both or throw an error");
  }
  /** React takes away all text, before it adds elements. */
  clear() {
    this.children = NO_NODES;
    if (this.written !== null) this.written.text = null;
  }
  /** What is in the picture. `children` is what React has built. */
  get shownChildren(): readonly HostNode[] {
    return this.written?.text ?? this.children;
  }
}

/** The text of an element that has nothing else in it. "" is no node at all, and null means that React builds the children. */
export function onlyText(tag: string, props: Props): string | null {
  const { children } = props;
  const raw = tag === "style" ? props["dangerouslySetInnerHTML"] : null;
  if (raw !== null && raw !== undefined) {
    // Recorded from react-dom 19.3.1 in Chrome, the messages too.
    if (typeof raw !== "object" || !("__html" in raw)) throw new Error("`props.dangerouslySetInnerHTML` must be in the form `{__html: ...}`. Please visit https://react.dev/link/dangerously-set-inner-html for more information.");
    if (raw.__html !== null && raw.__html !== undefined) {
      if (children !== null && children !== undefined) throw new Error("Can only set one of `children` or `props.dangerouslySetInnerHTML`.");
      // A template and not String(), which would take a symbol. The browser reads no HTML inside of a <style>.
      return `${raw.__html}`;
    }
  }
  return typeof children === "string" ? children : typeof children === "number" || typeof children === "bigint" ? `${children}` : null;
}

export class HostText {
  id = 0;
  hidden = false;
  text: string;
  sent: string | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

export type HostNode = HostElement | HostText;
export interface Container {
  /** Only to read. ownChildren() gives the list to change. */
  children: readonly HostNode[];
}
function ownChildren(parent: Container): HostNode[] {
  if (parent.children === NO_NODES) parent.children = [];
  return parent.children as HostNode[];
}

function setParent(child: HostNode, parent: Container | null): void {
  if (!(child instanceof HostElement)) return;
  child.parent = parent instanceof HostElement ? parent : null;
  child.isAtTop = parent !== null && child.parent === null;
}

export function place(parent: Container, child: HostNode, before: HostNode | null): void {
  if (parent instanceof HostElement) parent.childrenChange();
  setParent(child, parent);
  const children = ownChildren(parent);
  const at = children.indexOf(child);
  if (at !== -1) children.splice(at, 1);
  if (before === null) children.push(child);
  else children.splice(children.indexOf(before), 0, child);
}
/** Puts a new child last. */
export function append(parent: Container, child: HostNode): void {
  setParent(child, parent);
  ownChildren(parent).push(child);
}
export function take(parent: Container, child: HostNode): void {
  if (parent instanceof HostElement) parent.childrenChange();
  setParent(child, null);
  const children = ownChildren(parent);
  children.splice(children.indexOf(child), 1);
}

/**
 * What is shown, as a flat list. Two lists are the same if the pictures are, also from two trees: nodes have no ids here, and those of useId()
 * are numbered as in a message.
 */
export function pictureOf(nodes: readonly HostNode[], out: unknown[] = [], idNames = new Map<string, string>()): unknown[] {
  for (const node of nodes) {
    if (node instanceof HostText) out.push(TEXT_NODE, node.hidden ? "" : stableText(node.text, idNames));
    else if (node.tag !== PROBLEM) {
      const { className, style, attributes } = stableContent(node.content, idNames);
      out.push(node.tag, className, style.names.length, ...style.names, ...style.values, attributes.size, ...[...attributes].flat());
      if (node.drawing !== null) {
        const { colors, shapes, texts } = node.drawing;
        out.push(colors.length);
        for (const color of colors) out.push(color);
        for (const number of shapes) out.push(number);
        out.push(texts.length);
        for (const text of texts) out.push(stableText(text, idNames));
      }
      pictureOf(node.shownChildren, out, idNames);
      out.push(END);
    }
  }
  return out;
}
/**
 * Whether what differs between the four pictures of a frame would also differ if no listener was called. That is only so for the numbers in ids
 * that something else makes, such as a package: they rise by the same step each time and are written in the same way. A listener was called
 * after the first two and not after the third, so what it counts gives uneven steps. If it cannot be told, the answer is no.
 */
export function countsByItself(first: readonly unknown[], second: readonly unknown[], third: readonly unknown[], fourth: readonly unknown[]): boolean {
  const all = [first, second, third, fourth];
  if (all.some(({ length }) => length !== first.length)) return false;
  return first.every((value, at) => {
    const values = all.map((picture) => picture[at]);
    return values.every((other) => Object.is(other, value)) || onlyIdsRise(values);
  });
}
function onlyIdsRise(values: readonly unknown[]): boolean {
  if (!values.every((value) => typeof value === "string")) return false;
  const [pattern, ...others] = values.map((text) => text.replace(/\d+/g, "0"));
  if (others.some((other) => other !== pattern)) return false;
  const runs = values.map((text) => [...text.matchAll(/\d+/g)]);
  return runs[0]!.every(([run], at) => {
    const found = runs.map((list) => list[at]!);
    const digits = found.map(([text]) => text);
    if (digits.every((other) => other === run)) return true;
    if (!found.every(isInId)) return false;
    // "0" and "00" are one number, so the way of writing must stay the same too: without zeros in front, or with one length.
    if (digits.some((one) => /^0\d/.test(one)) && digits.some(({ length }) => length !== run.length)) return false;
    const [a, b, c, d] = digits.map(Number) as [number, number, number, number];
    return Number.isSafeInteger(d) && b > a && b - a === d - c && c - b === d - c;
  });
}
/**
 * As in clip1, mask-12, a1-2, :r3: and url(#a_7): after a letter, or after "_", "-" or ":" in a word that has a letter or "_" before that.
 * Any other number can be a value: 12, 0.8, -1, 0:01, 10-20, 1e5, or the colour #a10. It is a guess from the form alone.
 */
function isInId({ 0: run, index, input }: RegExpExecArray): boolean {
  const before = input.slice(0, index);
  const after = input.slice(index + run.length);
  const word = /[a-z\d_:-]*$/i.exec(before)![0];
  if (!/([a-z]|(?<!\d)_|[a-z_]([a-z\d_:-]*[a-z\d])?[-_:])$/i.test(word) || /\de-?$/i.test(before) || /^\.\d/.test(after)) return false;
  const [, hex] = /(?<!url\(["']?)#([\da-f]*)$/i.exec(before) ?? [];
  return hex === undefined || ![3, 4, 6, 8].includes(`${hex}${run}${/^[\da-z_-]*/i.exec(after)![0]}`.length);
}
const TEXT_NODE = Symbol("text");
const END = Symbol("end");

export function find(parent: Container, tag: string): HostElement[] {
  return parent.children.flatMap((child) => (child instanceof HostText ? [] : child.tag === tag ? [child] : find(child, tag)));
}

const plain = (text: string) => text.toLowerCase().replace(/["']/g, " ").replace(/\s+/g, " ").trim();
// Only what is certainly valid and certainly names a family. Anything else could leave the choice to a stylesheet.
const isFamilyList = (value: string) =>
  value.split(",").every((one) => /^\s*("[^"]+"|'[^']+'|(?!(inherit|initial|unset|revert|revert-layer|default)\s*$)-?[a-z_\u0080-\uffff][\w\u0080-\uffff-]*(\s+-?[a-z_\u0080-\uffff][\w\u0080-\uffff-]*)*)\s*$/i.test(one));
const FONT_BEFORE_FAMILY = /^\s*((normal|italic|oblique|small-caps|bold|bolder|lighter|[1-9]00)\s+)*\d*\.?\d+(px|em|rem|%|pt|vw|vh)(\s*\/\s*\d*\.?\d+(px|em|rem|%|pt|vw|vh)?)?(\s+|(?=["']))/i;
/** Whether an element's own style decides its family. Of "font" and "font-family", the later one counts. */
function setsFamily({ names, values }: Texts): boolean {
  let sets = false;
  for (let i = 0; i < names.length; i++) {
    if (names[i] === "font-family") sets = isFamilyList(values[i]!);
    else if (names[i] === "font") sets = FONT_BEFORE_FAMILY.test(values[i]!) && isFamilyList(values[i]!.replace(FONT_BEFORE_FAMILY, ""));
    else if (names[i] === "all") sets = false;
  }
  return sets;
}
/**
 * Whether anything in the frame could be drawn with one of these fonts. Stylesheets are not visible from here, so any class counts, and
 * so does text whose own element does not set a font. Layout knows the real family of each element and can make this exact later.
 */
export function couldUse(parent: Container, families: readonly string[]): boolean {
  const names = families.map(plain);
  // A backslash or a comment can hide a name.
  const mentions = (property: string, value: string) =>
    /\\|\/\*/.test(value) || value.split(",").map(plain).some((one) => names.some((name) => one === name || (property !== "font-family" && one.endsWith(` ${name}`))));
  const isFont = (name: string) => name === "font-family" || name === "font" || name.startsWith("--");
  const inside = (node: HostElement, setsFont: boolean): boolean =>
    (node instanceof HostElement ? node.shownChildren : (node as Container).children).some((child) => {
      if (child instanceof HostText) return !setsFont && child.text.trim() !== "";
      if (child.tag === PROBLEM) return false;
      const { className, style, attributes } = child.content;
      if (className !== "" || mentions("font-family", attributes.get("font-family") ?? "")) return true;
      if (style.names.some((name, at) => isFont(name) && mentions(name, style.values[at]!))) return true;
      return inside(child, setsFamily(style));
    });
  return inside(parent as HostElement, false);
}

// React numbers useId() in the order in which components first appeared, which depends on the frames seen before.
// In a message they are numbered from the top of the tree instead.
const USE_ID = /_bv-(r|t)_[0-9a-v]+_/g;
/** `names` has the ids that were met before in the same picture. */
function stableText(text: string, names: Map<string, string>): string {
  if (!hasId(text)) return text;
  return text.replace(USE_ID, (id) => {
    const name = names.get(id) ?? `_${ID_PREFIX}${names.size}_`;
    names.set(id, name);
    return name;
  });
}
function stableContent(content: Content, names: Map<string, string>): Content {
  if (!content.mayHaveId) return content;
  return {
    ...content,
    className: stableText(content.className, names),
    style: { names: content.style.names, values: content.style.values.map((text) => stableText(text, names)) },
    attributes: new Map([...content.attributes].map(([name, text]) => [name, stableText(text, names)])),
  };
}

/** Turns what is in the stage into messages, one after the other. */
export class Scene {
  #lastId = 0;
  #sentChildren: readonly HostNode[] = NO_NODES;
  /** The ids of nodes at the top that the next message has to remove. */
  #gone: number[] = [];
  #writer = new SceneWriter(0);
  #problems: Diagnostic[] = [];
  #idNames = new Map<string, string>();

  /** `head` comes before everything else. */
  message(frame: number, stage: Container, head: HostElement | null = null): { bytes: Uint8Array | null; problems: Diagnostic[] } {
    this.#writer = new SceneWriter(frame);
    this.#problems = [];
    this.#idNames.clear();
    for (const id of this.#gone) this.#writer.remove(id);
    this.#gone = [];
    this.#sentChildren = this.#children(0, head === null ? stage.children : [head, ...stage.children], this.#sentChildren, stage.children);
    return { bytes: this.#writer.finish(), problems: this.#problems };
  }

  /** To be called when React has dropped the tree. Keeps only the ids, so that the old elements are not in memory beside the new ones. */
  leaveTree(): void {
    for (const { id } of this.#sentChildren) this.#gone.push(id);
    this.#sentChildren = NO_NODES;
  }

  /** `stage` is what is rendered without the head, for those who look at the nodes beside theirs. */
  #children(parent: number, rendered: readonly HostNode[], sent: readonly HostNode[], stage = rendered): readonly HostNode[] {
    if (sameNodes(rendered, sent)) {
      for (const child of sent) this.#node(child);
      return sent;
    }
    const wanted: HostNode[] = [];
    for (const child of rendered) {
      if (child instanceof HostElement && child.tag === PROBLEM) {
        const { problem, check } = child.props as { problem?: Diagnostic; check?: (nodes: readonly HostNode[]) => Diagnostic | null };
        const found = check ? check(stage) : problem!;
        if (found !== null) this.#problems.push(found);
      } else wanted.push(child);
    }
    const isWanted = new Set(wanted);
    const left = sent.filter((child) => {
      if (!isWanted.has(child)) this.#writer.remove(child.id);
      return isWanted.has(child);
    });
    // `left` is the order on the other side. Whatever is not next there is put in front of what is.
    const placed = new Set<HostNode>();
    let next = 0;
    for (const child of wanted) {
      while (next < left.length && placed.has(left[next]!)) next++;
      const isNew = child.id === 0;
      this.#node(child);
      if (!isNew && child === left[next]) next++;
      else {
        this.#writer.insert(child.id, parent, left[next]?.id ?? 0);
        placed.add(child);
      }
    }
    return wanted.length === 0 ? NO_NODES : wanted;
  }

  #node(node: HostNode) {
    if (node instanceof HostText) this.#text(node);
    else this.#element(node);
  }

  #text(node: HostText) {
    const text = node.hidden ? "" : stableText(node.text, this.#idNames);
    if (node.id === 0) {
      node.id = ++this.#lastId;
      this.#writer.createText(node.id, text);
    } else if (node.sent !== text) this.#writer.setText(node.id, text);
    node.sent = text;
  }

  #element(node: HostElement) {
    const { source, sent } = node;
    const content = stableContent(node.content, this.#idNames);
    if (content.problems.length > 0) this.#problems.push(...content.problems);
    if (sent === null) {
      node.id = ++this.#lastId;
      this.#writer.create(node.id, node.tag, source);
      this.#content(node.id, content, NO_CONTENT);
      this.#drawing(node, -1);
      node.sent = { content, source, drawing: node.drawing?.version ?? -1, children: this.#children(node.id, node.shownChildren, NO_NODES) };
      return;
    }
    if (!samePosition(sent.source, source)) this.#writer.setSource(node.id, source);
    if (sent.content !== content) this.#content(node.id, content, sent.content);
    this.#drawing(node, sent.drawing);
    sent.drawing = node.drawing?.version ?? -1;
    sent.source = source;
    sent.content = content;
    sent.children = this.#children(node.id, node.shownChildren, sent.children);
  }

  #drawing({ id, drawing, source }: HostElement, sent: number) {
    if (drawing === null) return;
    const family = drawing.changedFamily;
    if (family !== null) this.#problems.push(problem("elementAccess", "canvas: fillText()", `the fonts for ${JSON.stringify(family)} are not those that were there when the text was drawn. In a browser the text would stay as it was`, "Draw it after the font is loaded, or clear the canvas and draw it again then.", source));
    if (drawing.version === sent) return;
    if (typeof this.#writer.setDrawing !== "function") {
      this.#problems.push(problem("elementAccess", "canvas", "whoever renders this video cannot draw what is on a canvas", "Use an <svg> instead.", source));
    } else this.#writer.setDrawing(id, drawing.width, drawing.height, drawing.colors, drawing.shapes, drawing.texts);
  }

  #content(id: number, content: Content, sent: Content) {
    if (sent.className !== content.className) this.#writer.setClass(id, content.className);
    if (sent.style !== content.style) this.#style(id, content.style, sent.style);
    if (sent.attributes !== content.attributes) this.#attributes(id, content.attributes, sent.attributes);
  }

  /** Setting a name that is already there keeps its place, and a new one goes last. So all names after the first one out of place are set again. */
  #style(id: number, { names, values }: Texts, sent: Texts) {
    let before = sent.values;
    if (names !== sent.names) {
      // The names that stay in place are the first ones of `names`, and `kept` has what they were.
      const kept: string[] = [];
      for (let i = 0; i < sent.names.length; i++) {
        const name = sent.names[i]!;
        if (kept.length < names.length && name === names[kept.length]) kept.push(sent.values[i]!);
        else this.#writer.removeStyle(id, name);
      }
      before = kept;
    }
    // A value is never undefined, so a name beyond `before` is always set.
    for (let i = 0; i < names.length; i++) if (values[i] !== before[i]) this.#writer.setStyle(id, names[i]!, values[i]!);
  }

  #attributes(id: number, attributes: ReadonlyMap<string, string>, sent: ReadonlyMap<string, string>) {
    for (const name of sent.keys()) if (!attributes.has(name)) this.#writer.removeAttribute(id, name);
    for (const [name, value] of attributes) if (sent.get(name) !== value) this.#writer.setAttribute(id, name, value);
  }
}

const NO_CONTENT = contentOf("", {}, null);
const sameNodes = (a: readonly HostNode[], b: readonly HostNode[]) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const samePosition = (a: SourcePosition | null, b: SourcePosition | null) => a === b || (a !== null && b !== null && a.file === b.file && a.line === b.line && a.column === b.column);
