// The elements that React has built, and the changes that turn the last message's tree into this one.
//
// Changes are found by comparing the two trees once per frame, not by recording what React did. React may build elements that it
// throws away, or commit several times before a frame is complete, and none of that may reach the message.
import { type Diagnostic, type SourcePosition } from "./problem.ts";
import { sourceOf } from "./sources.ts";
import { type Content, contentOf } from "./style.ts";
import { SceneWriter } from "./wire.ts";

export type Props = Record<string, unknown>;

/** Host elements that only our own components create. They never reach a message. */
export const STAGE = "blood-video:stage";
export const PROBLEM = "blood-video:problem";
export const LISTED = "blood-video:composition";

/** What the last message said about a node. */
interface Sent {
  content: Content;
  source: SourcePosition | null;
  children: HostNode[];
}

export class HostElement {
  /** 0 until the node has been sent. */
  id = 0;
  hidden = false;
  children: HostNode[] = [];
  sent: Sent | null = null;
  readonly tag: string;
  props: Props;
  content: Content;
  source: SourcePosition | null;

  constructor(tag: string, props: Props) {
    this.tag = tag;
    this.props = props;
    this.source = sourceOf(props);
    this.content = this.#read();
  }
  update(props: Props) {
    this.props = props;
    this.source = sourceOf(props);
    this.content = this.#read();
  }
  /** React hides what it has already built while something beside it is still loading. */
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.content = this.#read();
  }
  #read(): Content {
    const content = contentOf(this.tag, this.props, this.source);
    if (this.hidden) content.style.set("display", "none");
    return content;
  }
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
  children: HostNode[];
}

export function place(parent: Container, child: HostNode, before: HostNode | null): void {
  const at = parent.children.indexOf(child);
  if (at !== -1) parent.children.splice(at, 1);
  if (before === null) parent.children.push(child);
  else parent.children.splice(parent.children.indexOf(before), 0, child);
}
export function take(parent: Container, child: HostNode): void {
  parent.children.splice(parent.children.indexOf(child), 1);
}

export function find(parent: Container, tag: string): HostElement[] {
  return parent.children.flatMap((child) => (child instanceof HostText ? [] : child.tag === tag ? [child] : find(child, tag)));
}

// React numbers useId() in the order in which components first appeared, which depends on the frames seen before.
// In a message they are numbered from the top of the tree instead.
export const ID_PREFIX = "bv-";
const USE_ID = /_bv-(r|t)_[0-9a-v]+_/g;

/** Turns what is in the stage into messages, one after the other. */
export class Scene {
  #lastId = 0;
  #sentChildren: HostNode[] = [];
  #writer = new SceneWriter(0);
  #problems: Diagnostic[] = [];
  #idNames = new Map<string, string>();

  message(frame: number, stage: Container): { bytes: Uint8Array | null; problems: Diagnostic[] } {
    this.#writer = new SceneWriter(frame);
    this.#problems = [];
    this.#idNames.clear();
    this.#sentChildren = this.#children(0, stage.children, this.#sentChildren);
    return { bytes: this.#writer.finish(), problems: this.#problems };
  }

  #children(parent: number, rendered: readonly HostNode[], sent: HostNode[]): HostNode[] {
    const wanted: HostNode[] = [];
    for (const child of rendered) {
      if (child instanceof HostElement && child.tag === PROBLEM) this.#problems.push(child.props["problem"] as Diagnostic);
      else wanted.push(child);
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
      if (child instanceof HostText) this.#text(child);
      else this.#element(child);
      if (!isNew && child === left[next]) next++;
      else {
        this.#writer.insert(child.id, parent, left[next]?.id ?? 0);
        placed.add(child);
      }
    }
    return wanted;
  }

  #text(node: HostText) {
    const text = node.hidden ? "" : this.#stable(node.text);
    if (node.id === 0) {
      node.id = ++this.#lastId;
      this.#writer.createText(node.id, text);
    } else if (node.sent !== text) this.#writer.setText(node.id, text);
    node.sent = text;
  }

  #element(node: HostElement) {
    const { source, sent } = node;
    const content = this.#stableContent(node.content);
    if (sent === null) {
      node.id = ++this.#lastId;
      this.#writer.create(node.id, node.tag, source);
    } else if (!samePosition(sent.source, source)) this.#writer.setSource(node.id, source);
    if (sent?.content !== content) {
      if ((sent?.content.className ?? "") !== content.className) this.#writer.setClass(node.id, content.className);
      this.#style(node.id, content.style, sent?.content.style);
      this.#attributes(node.id, content.attributes, sent?.content.attributes);
    }
    this.#problems.push(...content.problems);
    node.sent = { content, source, children: this.#children(node.id, node.children, sent?.children ?? []) };
  }

  /** Setting a name that is already there keeps its place, and a new one goes last. So all names after the first one out of place are set again. */
  #style(id: number, style: Map<string, string>, sent: Map<string, string> = new Map()) {
    const wanted = style.keys();
    let next = wanted.next();
    const inPlace = new Set<string>();
    for (const name of sent.keys()) {
      if (!next.done && name === next.value) {
        inPlace.add(name);
        next = wanted.next();
      } else this.#writer.removeStyle(id, name);
    }
    for (const [name, value] of style) if (!inPlace.has(name) || sent.get(name) !== value) this.#writer.setStyle(id, name, value);
  }

  #attributes(id: number, attributes: Map<string, string>, sent: Map<string, string> = new Map()) {
    for (const name of sent.keys()) if (!attributes.has(name)) this.#writer.removeAttribute(id, name);
    for (const [name, value] of attributes) if (sent.get(name) !== value) this.#writer.setAttribute(id, name, value);
  }

  #stable(text: string): string {
    if (!text.includes(`_${ID_PREFIX}`)) return text;
    return text.replace(USE_ID, (id) => {
      const name = this.#idNames.get(id) ?? `_${ID_PREFIX}${this.#idNames.size}_`;
      this.#idNames.set(id, name);
      return name;
    });
  }

  #stableContent(content: Content): Content {
    const hasId = (text: string) => text.includes(`_${ID_PREFIX}`);
    if (!hasId(content.className) && ![...content.style.values(), ...content.attributes.values()].some(hasId)) return content;
    const each = (texts: Map<string, string>) => new Map([...texts].map(([name, text]) => [name, this.#stable(text)]));
    return { ...content, className: this.#stable(content.className), style: each(content.style), attributes: each(content.attributes) };
  }
}

const samePosition = (a: SourcePosition | null, b: SourcePosition | null) => a === b || (a !== null && b !== null && a.file === b.file && a.line === b.line && a.column === b.column);
