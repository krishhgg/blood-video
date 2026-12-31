// The writer against the golden file, which was made from the contract's pages without our code.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { rememberSource, sourceOf } from "../src/sources.ts";
import { SceneWriter, ScriptWriter } from "../src/wire.ts";
import { Replayer } from "./engine-host.ts";

const file = "src/Title.tsx";
const golden = new Uint8Array(readFileSync(join(import.meta.dirname, "../../../pkg/contract/golden/scene.bin")));

test("every operation has the golden bytes", () => {
  const w = new SceneWriter(30);
  w.create(1, "div", { file, line: 8, column: 5 });
  w.setClass(1, "card");
  w.setStyle(1, "opacity", "0.5");
  w.setStyle(1, "transform", "translateY(12px)");
  w.create(2, "h1", { file, line: 9, column: 7 });
  w.createText(3, "Héllo 👋");
  w.insert(3, 2, 0);
  w.insert(2, 1, 0);
  w.create(4, "img", null);
  w.setAttribute(4, "src", "public/logo.png");
  w.setAttribute(4, "alt", "");
  w.insert(4, 1, 2);
  w.insert(1, 0, 0);
  w.setText(3, "Hello");
  w.removeStyle(1, "transform");
  w.removeAttribute(4, "alt");
  w.insert(2, 1, 4);
  w.setSource(2, { file, line: 11, column: 7 });
  w.remove(4);
  w.create(5, "canvas", null);
  const shapes = new Float64Array([0, -1.5, 0, 4, 4.25, 0, 10, 20.5, 3, 0]);
  new Uint32Array(shapes.buffer).set([1, 1], 10); // The second colour, and a circle.
  w.setDrawing(5, 300, 150, Uint32Array.of(0xff0000ff, 0x80030201), shapes);
  w.insert(5, 0, 0);
  const ours = w.finish()!;
  // Bytes 8 to 12 are the length, and the golden file goes on with audio, which we refuse.
  assert.deepEqual(ours.subarray(0, 8), golden.subarray(0, 8));
  assert.deepEqual(ours.subarray(12, -4), golden.subarray(12, ours.length - 4));
  assert.deepEqual([...ours.subarray(-4)], [0, 0, 0, 0]);
  assert.equal(new DataView(golden.buffer).getUint32(ours.length - 4, true), 2, "the golden audio list starts where ours does");
  new Replayer().apply(ours);
});

test("text is the UTF-8 that TextEncoder writes, also for half a pair", () => {
  for (const text of ["", "plain", "é\u07ff\u0800\uffff", "👋𝄞", "a\ud83d", "\udc4b!", "\ud83d\ud83d\udc4b", "\0"]) {
    const w = new SceneWriter(0);
    w.createText(1, text);
    assert.deepEqual(w.finish()!.slice(30, -4), new TextEncoder().encode(text), JSON.stringify(text));
  }
});

test("a message larger than the contract allows is not sent", () => {
  const w = new SceneWriter(0);
  const text = "x".repeat(2 ** 22);
  for (let id = 1; id <= 17; id++) w.createText(id, text);
  assert.equal(w.finish(), null);
});

test("a message with more operations than the contract allows is not sent", () => {
  const w = new SceneWriter(0);
  for (let count = 0; count < 1_048_576; count++) w.remove(1);
  assert.ok(w.finish(), "the largest number is allowed");
  w.remove(1);
  assert.equal(w.finish(), null);
});

test("a source position that the contract forbids is left out", () => {
  const props = (file: string, line = 1) => {
    const made = {};
    rememberSource(made, { file, line, column: 1 });
    return sourceOf(made);
  };
  assert.deepEqual(props("src/A.tsx"), { file: "src/A.tsx", line: 1, column: 1 });
  for (const wrong of [props("/src/A.tsx"), props("src\\A.tsx"), props(""), props("a", 0), props("a", 4294967296)]) assert.equal(wrong, null);
});

test("a message above the limit does not copy the buffer for each operation", () => {
  const Plain = globalThis.Uint8Array;
  const sizes: number[] = [];
  const w = new ScriptWriter(0);
  globalThis.Uint8Array = class extends Plain {
    constructor(size: number) {
      super(size);
      sizes.push(size);
    }
  } as typeof Plain;
  try {
    const value = "a".repeat(981);
    // An operation takes 1000 bytes here: 6, 4 + 5 and 4 + 981. While it is written, a text needs room for three times its length.
    for (let i = 0; i < 67_100; i++) w.setStyle(1, "color", value);
    assert.ok(Math.max(...sizes) <= 64 * 1024 * 1024, "below the limit the buffer is no larger than the limit");
    sizes.length = 0;
    for (let i = 0; i < 50; i++) w.setStyle(1, "color", value);
  } finally {
    globalThis.Uint8Array = Plain;
  }
  assert.equal(sizes.length, 0, `${sizes.length} copies`);
  assert.equal(w.finish(), null);
});

test("a message may have every byte that the contract allows, and its buffer is never larger", () => {
  const Plain = globalThis.Uint8Array;
  const limit = 64 * 1024 * 1024;
  let largest = 0;
  globalThis.Uint8Array = class extends Plain {
    constructor(size: number) {
      super(size);
      largest = Math.max(largest, size);
    }
  } as typeof Plain;
  try {
    // 20 bytes of header, 10 for each text and 4 for the empty audio list. The last text is one of three-byte characters.
    const first = "x".repeat(limit - 3 * 2 ** 20 - 44);
    for (const [last, fits] of [["中".repeat(2 ** 20), true], ["中".repeat(2 ** 20 - 1) + "abc", true], ["中".repeat(2 ** 20) + "a", false]] as const) {
      const w = new ScriptWriter(0);
      w.createText(1, first);
      w.createText(2, last);
      assert.equal(w.finish()?.length, fits ? limit : undefined);
    }
  } finally {
    globalThis.Uint8Array = Plain;
  }
  assert.equal(largest, limit);
});

test("a list in a drawing has as many entries as the contract allows", () => {
  const finished = (colors: number, entries: number) => {
    const w = new ScriptWriter(0);
    w.setDrawing(1, 1, 1, new Uint32Array(colors), new Float64Array(entries * 5));
    return w.finish() !== null;
  };
  assert.deepEqual([finished(1 << 20, 1 << 20), finished((1 << 20) + 1, 0), finished(1, (1 << 20) + 1)], [true, false, false]);
});
