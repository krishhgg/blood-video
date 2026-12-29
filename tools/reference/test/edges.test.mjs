import assert from "node:assert/strict";
import { test } from "node:test";
import { textEdges } from "../lib/edges.mjs";

const [W, H] = [200, 20];
const box = { x: 0, y: 0, width: W, height: H };
const ink = [213, 223, 219];
const paper = (x) => [23, 65, 74].map((v, c) => v + ((([16, 45, 53][c] - v) * x) / (W - 1))); // a gradient, as in the title card

/** Slanted strokes on the gradient. shift moves the red and blue coverage apart by that many pixels, as LCD text does. */
function strokes(shift, fade = 1) {
  const data = Buffer.alloc(W * H * 4, 255);
  const cover = (x, y) => Math.max(0, 1 - Math.abs(((x + y / 3) % 20) - 10) / 3) * (x > 10 && x < W - 10 ? fade : 0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      paper(x).forEach((back, c) => (data[(y * W + x) * 4 + c] = Math.round(back + (ink[c] - back) * cover(x + (c - 1) * shift, y))));
    }
  }
  return { width: W, height: H, data };
}

test("textEdges accepts grey edges, also in text that fades", () => {
  for (const fade of [1, 0.4]) {
    const { edges, coloured } = textEdges(strokes(0, fade), box, ink);
    assert.ok(edges > 500, `${edges}`);
    assert.equal(coloured, 0);
  }
});

test("textEdges finds LCD edges", () => {
  const { edges, coloured } = textEdges(strokes(1 / 3), box, ink);
  assert.ok(coloured > edges / 2, `${coloured} of ${edges}`);
});

test("textEdges finds no edges on an empty backdrop", () => {
  assert.deepEqual(textEdges(strokes(0, 0), box, ink), { edges: 0, coloured: 0 });
});
