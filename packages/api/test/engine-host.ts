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
  /** The fields of SetVideo, in the order of the contract. Left out of elements that never had one. */
  video?: number[];
  children?: ReplayedNode[];
}
export interface ReplayedSound {
  source: string | null;
  asset: string;
  localFrame: number;
  volume: number;
  monoVolume: number;
  playbackRate: number;
  looped: boolean;
  trimStart: number;
  trimEnd: number | null;
}
interface Node {
  tag: string | null;
  text: string;
  className: string;
  style: Map<string, string>;
  attributes: Map<string, string>;
  source: string | null;
  video: number[] | null;
  parent: Node | null;
  children: Node[];
}

const OPS: Record<number, string> = { 1: "Create", 2: "CreateText", 3: "Insert", 4: "Remove", 32: "SetText", 33: "SetClass", 34: "SetStyle", 35: "RemoveStyle", 36: "SetAttribute", 37: "RemoveAttribute", 38: "SetSource", 64: "SetVideo" };

/** Reads messages from the pages in docs/contracts, and refuses what they forbid. */
export class Replayer {
  readonly #nodes = new Map<number, Node>();
  readonly #used = new Set<number>([0]);
  readonly #root: Node;
  frame = -1;
  ops: string[] = [];
  sounds: ReplayedSound[] = [];

  constructor() {
    this.#root = this.#node("root", null);
    this.#nodes.set(0, this.#root);
  }
  #node(tag: string | null, source: string | null, text = ""): Node {
    return { tag, text, className: "", style: new Map(), attributes: new Map(), source, video: null, parent: null, children: [] };
  }

  apply(bytes: Uint8Array): this {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    const u8 = () => view.getUint8(at++);
    const u16 = () => view.getUint16((at += 2) - 2, true);
    const u32 = () => view.getUint32((at += 4) - 4, true);
    const f64 = () => {
      const value = view.getFloat64((at += 8) - 8, true);
      assert.ok(Number.isFinite(value) && !Object.is(value, -0), "a finite number");
      return value;
    };
    const flag = () => {
      const value = u8();
      assert.ok(value < 2, "a flag is 0 or 1");
      return value === 1;
    };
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
    const video = (tag: string) => {
      const [time, rule, loop, from, length, fit, fps] = [f64(), u8(), u8(), f64(), f64(), u8(), f64()];
      assert.equal(tag, { 1: "canvas", 2: "img", 3: "video" }[rule], "each rule has its element");
      assert.ok(0 <= from && from <= time && time <= 500_000, "a time in the file");
      if (loop === 0) assert.deepEqual([from, length], [0, 0]);
      else if (loop === 1) assert.ok(length > 0 && time < from + length, "inside its round");
      else assert.deepEqual([loop, length], [2, 0]);
      assert.ok(rule !== 2 || loop === 0, "no loop for OffthreadVideo");
      assert.ok(rule === 1 ? fit >= 1 && fit <= 5 : fit === 0, "a fit only for Video");
      assert.ok(rule === 3 ? fps > 0 : fps === 0, "a rate only for Html5Video");
      return [time, rule, loop, from, length, fit, fps];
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
        else if (op === "SetVideo") node.video = video(node.tag!);
        else node.source = source();
      }
    }
    this.sounds = Array.from({ length: u32() }, () => ({
      source: source(), asset: name(), localFrame: u32(), volume: f64(), monoVolume: f64(), playbackRate: f64(), looped: flag(), trimStart: f64(), trimEnd: flag() ? f64() : null,
    }));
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
    const plain = (node: Node): ReplayedNode =>
      node.tag === null
        ? { text: node.text }
        : { tag: node.tag, className: node.className, style: [...node.style], attributes: [...node.attributes].sort(([a], [b]) => (a < b ? -1 : 1)), source: node.source, ...(node.video && { video: node.video }), children: node.children.map(plain) };
    return this.#root.children.map(plain);
  }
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
