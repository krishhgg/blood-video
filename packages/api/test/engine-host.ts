// A host for the engine interface, as the Blood side will have one, and a replayer that keeps the tree that the messages describe.
import assert from "node:assert/strict";
import type { Engine, Request, Result } from "../src/engine.ts";

export interface ReplayedNode {
  tag?: string;
  text?: string;
  className?: string;
  style?: [string, string][];
  attributes?: [string, string][];
  source?: string | null;
  children?: ReplayedNode[];
  drawn?: Drawn;
}
/** What is on a canvas. `color` is red, green, blue and alpha in hexadecimal digits. `kind` is 0 for a rectangle and 1 for a circle. */
export interface Drawn {
  width: number;
  height: number;
  shapes: { kind: number; color: string; numbers: number[]; texts?: string[] }[];
}
interface Node {
  tag: string | null;
  text: string;
  className: string;
  style: Map<string, string>;
  attributes: Map<string, string>;
  source: string | null;
  parent: Node | null;
  children: Node[];
  drawn?: Drawn;
}

const OPS: Record<number, string> = { 1: "Create", 2: "CreateText", 3: "Insert", 4: "Remove", 32: "SetText", 33: "SetClass", 34: "SetStyle", 35: "RemoveStyle", 36: "SetAttribute", 37: "RemoveAttribute", 38: "SetSource", 39: "SetDrawing" };

/** Reads messages from the pages in docs/contracts, and refuses what they forbid. */
export class Replayer {
  readonly #nodes = new Map<number, Node>();
  readonly #used = new Set<number>([0]);
  readonly #shown = new WeakMap<ReplayedNode, number>();
  readonly #root: Node;
  frame = -1;
  ops: string[] = [];

  constructor() {
    this.#root = this.#node("root", null);
    this.#nodes.set(0, this.#root);
  }
  #node(tag: string | null, source: string | null, text = ""): Node {
    return { tag, text, className: "", style: new Map(), attributes: new Map(), source, parent: null, children: [] };
  }

  apply(bytes: Uint8Array): this {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    const u8 = () => view.getUint8(at++);
    const u16 = () => view.getUint16((at += 2) - 2, true);
    const u32 = () => view.getUint32((at += 4) - 4, true);
    const str = () => {
      const size = u32();
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(at, (at += size)));
    };
    const name = () => {
      const text = str();
      assert.notEqual(text, "", "a name is never empty");
      return text;
    };
    const source = () => {
      if (u8() === 0) return null;
      const [file, line, column] = [str(), u32(), u32()];
      assert.ok(file !== "" && !file.startsWith("/") && !file.includes("\\") && line > 0 && column > 0, "valid source position");
      return `${file}:${line}:${column}`;
    };
    assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), "BVSO");
    at = 4;
    assert.deepEqual([u16(), u16(), u32()], [0, 0, bytes.length]);
    this.frame = u32();
    this.ops = [];
    for (let count = u32(); count > 0; count--) {
      const op = OPS[u16()];
      const id = u32();
      assert.ok(op, "known operation");
      this.ops.push(op);
      if (op === "Create" || op === "CreateText") {
        assert.ok(!this.#used.has(id), `id ${id} is new`);
        this.#used.add(id);
        this.#nodes.set(id, op === "Create" ? this.#node(name(), source()) : this.#node(null, null, str()));
        continue;
      }
      const node = this.#nodes.get(id);
      assert.ok(node && id !== 0, `${op}: node ${id} exists`);
      const isText = node.tag === null;
      if (op === "Insert") this.#insert(node, u32(), u32());
      else if (op === "Remove") {
        assert.ok(node.parent, "a removed node was in the tree");
        node.parent.children.splice(node.parent.children.indexOf(node), 1);
        this.#forget(node);
      } else if (op === "SetText") {
        assert.ok(isText);
        node.text = str();
      } else {
        assert.ok(!isText, `${op} is for elements`);
        if (op === "SetClass") node.className = str();
        else if (op === "SetStyle") node.style.set(name(), str());
        else if (op === "RemoveStyle") assert.ok(node.style.delete(name()), "a removed style was set");
        else if (op === "SetAttribute") node.attributes.set(name(), str());
        else if (op === "RemoveAttribute") assert.ok(node.attributes.delete(name()), "a removed attribute was set");
        else if (op === "SetDrawing") {
          assert.equal(node.tag, "canvas");
          const [width, height] = [u32(), u32()];
          const digits = () => u8().toString(16).padStart(2, "0");
          const colors = Array.from({ length: u32() }, () => digits() + digits() + digits() + digits());
          const f64 = () => view.getFloat64((at += 8) - 8, true);
          const entries = Array.from({ length: u32() }, () => {
            const [color, kind] = [colors[u32()], u32()];
            assert.ok(color !== undefined && kind <= 7, "a known colour and kind");
            return { kind, color, numbers: [f64(), f64(), f64(), f64()] };
          });
          const texts = Array.from({ length: u32() }, name);
          const shapes = entries.map((entry) => (entry.kind === 7 ? { ...entry, texts: entry.numbers.slice(0, 2).map((place) => (assert.ok(texts[place] !== undefined, "a known text"), texts[place])) } : entry));
          // An ellipse, a shape with four corners and a text have a second entry.
          for (const [i, { kind, color }] of shapes.entries()) if (kind > 1) assert.ok(kind % 2 === 0 ? shapes[i + 1]?.kind === kind + 1 && shapes[i + 1]!.color === color : shapes[i - 1]?.kind === kind - 1, "both entries of a shape");
          node.drawn = { width, height, shapes };
        } else node.source = source();
      }
    }
    assert.equal(u32(), 0, "no audio");
    assert.equal(at, bytes.length, "no bytes left over");
    const inTree = (node: Node): number => 1 + node.children.reduce((sum, child) => sum + inTree(child), 0);
    assert.equal(inTree(this.#root), this.#nodes.size, "every node is in the tree");
    return this;
  }

  #insert(node: Node, parentId: number, beforeId: number) {
    const parent = this.#nodes.get(parentId);
    assert.ok(parent && parent.tag !== null, "the parent is an element");
    for (let up: Node | null = parent; up; up = up.parent) assert.notEqual(up, node, "an insert makes no cycle");
    node.parent?.children.splice(node.parent.children.indexOf(node), 1);
    const before = beforeId === 0 ? null : this.#nodes.get(beforeId);
    assert.ok(before === null || before?.parent === parent, "`before` is a child of the parent");
    parent.children.splice(before ? parent.children.indexOf(before) : parent.children.length, 0, node);
    node.parent = parent;
  }
  #forget(node: Node) {
    for (const [id, known] of this.#nodes) if (known === node) this.#nodes.delete(id);
    for (const child of node.children) this.#forget(child);
  }

  /** Style order counts, and attribute order does not. Ids are left out, because they may differ. */
  tree(): ReplayedNode[] {
    const plain = (node: Node): ReplayedNode => {
      const shown = copy(node);
      for (const [id, one] of this.#nodes) if (one === node) this.#shown.set(shown, id);
      return shown;
    };
    const copy = (node: Node): ReplayedNode =>
      node.tag === null
        ? { text: node.text }
        : { tag: node.tag, className: node.className, style: [...node.style], attributes: [...node.attributes].sort(([a], [b]) => (a < b ? -1 : 1)), source: node.source, children: node.children.map(plain), ...(node.drawn && { drawn: node.drawn }) };
    return this.#root.children.map(plain);
  }
  /** The number of a node that tree() has given. */
  idOf = (node: ReplayedNode): number | undefined => this.#shown.get(node);
}

export type Settled = Exclude<Result, { status: "waiting" }>;
export interface Host {
  engine: Pick<Engine, "start" | "poll" | "settleFont">;
  /** Runs the engine's promise jobs until there are none. */
  runJobs: () => Promise<void> | void;
  /** null when the font can be used. */
  loadFont?: (url: string) => string | null;
}

export async function ask({ engine, runJobs, loadFont = () => null }: Host, request: Request, waits: string[][] = []): Promise<Settled> {
  engine.start(request);
  for (let polls = 0; polls < 10_000; polls++) {
    await runJobs();
    const result = engine.poll();
    if (result.status !== "waiting") return result;
    waits.push(result.on);
    for (const { id, url } of result.fonts) engine.settleFont(id, loadFont(url));
  }
  throw new Error("The frame never finished");
}

export async function frame(host: Host, composition: string, at: number, props: object = {}) {
  const result = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame: at });
  assert.equal(result.status, "frame", JSON.stringify(result, null, 1));
  return result as Extract<Result, { status: "frame" }>;
}

/** A fixed shuffle, so that a failure can be repeated. */
export function shuffled<T>(items: readonly T[], seed = 7): T[] {
  const mixed = [...items];
  for (let i = mixed.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j]!, mixed[i]!];
  }
  return mixed;
}
