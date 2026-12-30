import assert from "node:assert/strict";
import { test } from "node:test";
import { textLines } from "../lib/text-lines.mjs";

// Characters of 10 by 20 px, as the browser would report them.
const word = (text, x, y, block = 0, w = 10, h = 20) => [...text].map((c, i) => [block, c === " " ? 1 : 0, x + i * w, y, w, h]);
const lines = (characters, unplaced = 0) => textLines({ characters, unplaced }, 200, 100);

test("characters of one row are one line, with its spaces and its own size", () => {
  assert.deepEqual(lines(word("ab cd", 10.5, 20.25)), {
    characters: 4,
    lines: [{ characters: 4, width: 50, height: 20, box: { x: 10, y: 20, width: 51, height: 21 } }],
  });
});

test("a new row, another block and a wide gap start a new line", () => {
  const count = (characters) => lines(characters).lines.map((l) => l.characters);
  assert.deepEqual(count([...word("abc", 0, 0), ...word("de", 0, 24)]), [3, 2]);
  assert.deepEqual(count([...word("abc", 0, 0), ...word("de", 30, 0, 1)]), [3, 2]);
  assert.deepEqual(count([...word("abc", 0, 0), ...word("de", 90, 0)]), [3, 2]);
  // A larger word in the same row stays in it.
  assert.deepEqual(count([...word("abc", 0, 5), ...word("de", 30, 0, 0, 14, 28)]), [5]);
});

test("spaces alone are no line, and those at the ends do not count", () => {
  assert.deepEqual(lines(word("   ", 0, 0)), { characters: 0, lines: [] });
  assert.deepEqual(lines(word(" ab ", 0, 0)).lines[0].box, { x: 10, y: 0, width: 20, height: 20 });
});

test("text outside of the picture is left out, and boxes end at its edge", () => {
  assert.deepEqual(lines(word("ab", -40, 0)), { characters: 0, lines: [] });
  assert.deepEqual(lines(word("ab", 300, 0)), { characters: 0, lines: [] });
  assert.deepEqual(lines(word("abc", -15, 0)), { characters: 2, lines: [{ characters: 2, width: 15, height: 20, box: { x: 0, y: 0, width: 15, height: 20 } }] });
  // Only the last fifth of one character: it may show nothing but the empty space beside the letter.
  assert.deepEqual(lines(word("a", -8, 0)), { characters: 0, lines: [] });
  assert.equal(lines(word("a", -7, 0)).characters, 1);
});

test("text without a rectangle is counted, so that the boxes do not hold all characters", () => {
  const { characters, lines: found } = lines(word("ab", 0, 0), 3);
  assert.deepEqual([characters, found.length, found[0].characters], [5, 1, 2]);
});
