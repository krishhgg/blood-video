import assert from "node:assert/strict";
import { test } from "node:test";
import { proveLines, textLines } from "../lib/text-lines.mjs";

// Characters of 10 by 20 px, as the browser would report them.
const word = (text, x, y, block = 0, w = 10, h = 20) => [...text].map((c, i) => [block, c === " " ? 1 : 0, 1, x + i * w, y, w, h]);
const whole = { isFaint: false, isCut: false };
const lines = (characters, unplaced = 0) => textLines({ characters, unplaced }, 200, 100);

test("characters of one row are one line, with its spaces and its own size", () => {
  assert.deepEqual(lines(word("ab cd", 10.5, 20.25)), {
    characters: 4,
    lines: [{ characters: 4, width: 50, height: 20, box: { x: 10, y: 20, width: 51, height: 21 }, ...whole }],
    outside: [],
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
  assert.deepEqual(lines(word("   ", 0, 0)), { characters: 0, lines: [], outside: [] });
  assert.deepEqual(lines(word("   ", -31, 0)), { characters: 0, lines: [], outside: [] });
  assert.deepEqual(lines(word(" ab ", 0, 0)).lines[0].box, { x: 10, y: 0, width: 20, height: 20 });
});

test("text outside of the picture is left out, and boxes end at its edge", () => {
  assert.deepEqual(lines(word("ab", -60, 0)), { characters: 0, lines: [], outside: [] });
  assert.deepEqual(lines(word("ab", 300, 0)), { characters: 0, lines: [], outside: [] });
  assert.deepEqual(lines(word("abc", -15, 0)), { characters: 2, lines: [{ characters: 2, width: 15, height: 20, box: { x: 0, y: 0, width: 15, height: 20 }, isFaint: false, isCut: true }], outside: [{ x: 0, y: 0, width: 2, height: 20 }] });
});

test("a letter counts if any part of it is in the picture, at each edge", () => {
  for (const [x, y] of [[-9.9, 0], [199.9, 0], [50, -19.9], [50, 99.9]]) assert.equal(lines(word("a", x, y)).characters, 1, `${x},${y}`);
  assert.equal(lines(word("a", 50, 50)).lines[0].isCut, false);
  assert.equal(lines(word("a", -9.9, 0)).lines[0].isCut, true);
});

test("text beside the picture names the edge where it would come in", () => {
  const outside = (x, y) => lines(word("a", x, y)).outside;
  assert.deepEqual(outside(-10, 30), [{ x: 0, y: 30, width: 2, height: 20 }]);
  assert.deepEqual(outside(-30, 30), [{ x: 0, y: 30, width: 2, height: 20 }]);
  assert.deepEqual(outside(-30.5, 30), []);
  assert.deepEqual(outside(200, 30.5), [{ x: 198, y: 30, width: 2, height: 21 }]);
  assert.deepEqual(outside(50, -20), [{ x: 50, y: 0, width: 10, height: 2 }]);
  assert.deepEqual(outside(50, 100), [{ x: 50, y: 98, width: 10, height: 2 }]);
  assert.deepEqual(outside(-12, 105), [{ x: 0, y: 98, width: 2, height: 2 }]);
  assert.deepEqual(outside(50, 50), []);
});

test("text without a rectangle is counted, so that the boxes do not hold all characters", () => {
  const { characters, lines: found } = lines(word("ab", 0, 0), 3);
  assert.deepEqual([characters, found.length, found[0].characters], [5, 1, 2]);
});

const [W, H] = [60, 40];
/** A white picture with some pixels of other colours: { "x,y": grey }. */
const picture = (pixels = {}) => {
  const data = Buffer.alloc(W * H * 4, 255);
  for (const [at, grey] of Object.entries(pixels)) {
    const [x, y] = at.split(",").map(Number);
    data.fill(grey, (y * W + x) * 4, (y * W + x) * 4 + 3);
  }
  return { width: W, height: H, data };
};
const found = (more = {}) => ({ characters: 2, lines: [{ characters: 2, width: 20, height: 16, box: { x: 20, y: 10, width: 20, height: 16 }, ...whole, ...more }] });

test("pixels that change with the text have to be in a box", () => {
  const proof = proveLines(found(), picture({ "20,10": 0, "39,25": 9, "55,5": 0, "0,39": 254, "10,10": 7 }), picture({ "10,10": 7 }));
  assert.deepEqual(proof, { characters: 2, ink: 4, loose: 2, lines: [{ characters: 2, width: 20, height: 16, box: { x: 20, y: 10, width: 20, height: 16 } }], plain: [] });
  assert.equal(proveLines({ characters: 0, lines: [] }, picture({ "3,3": 254 }), picture()).loose, 1);
  assert.throws(() => proveLines(found(), picture(), { width: 1, height: 1, data: Buffer.alloc(4) }), /another size/);
});

test("a box grows to ink that is at most a quarter of the line away", () => {
  const { loose, lines: [{ box }] } = proveLines(found(), picture({ "16,10": 0, "43,29": 0 }), picture());
  assert.deepEqual([loose, box], [0, { x: 16, y: 10, width: 28, height: 20 }]);
  assert.equal(proveLines(found(), picture({ "15,10": 0 }), picture()).loose, 1);
  // It does not grow step by step from one pixel to the next.
  assert.equal(proveLines(found(), picture({ "18,10": 0, "16,10": 0, "14,10": 0, "12,10": 0 }), picture()).loose, 2);
});

test("only a cut or almost clear line is left out, and only where nothing shows", () => {
  const count = (more, ...pictures) => { const { characters, lines: kept } = proveLines(found(more), ...pictures); return [characters, kept.length]; };
  const [empty, ink] = [picture(), picture({ "25,15": 254 })];
  assert.deepEqual(count({ isCut: true }, empty, empty), [0, 0]);
  assert.deepEqual(count({ isFaint: true }, empty, empty), [0, 0]);
  assert.deepEqual(count({}, empty, empty), [2, 1]);
  assert.deepEqual(count({ isCut: true }, ink, empty), [2, 1]);
  // Something other than the text shows there.
  assert.deepEqual(count({ isCut: true }, ink, ink), [2, 1]);
  // The text fills its box.
  const full = picture(Object.fromEntries(Array.from({ length: 320 }, (_, i) => [`${20 + (i % 20)},${10 + Math.floor(i / 20)}`, 0])));
  assert.deepEqual(count({ isCut: true }, full, empty), [2, 1]);
  // Characters without a place stay missing.
  assert.equal(proveLines({ ...found({ isCut: true }), characters: 5 }, empty, empty).characters, 3);
});

test("a place where text shows nothing is kept, at least 2 px deep", () => {
  const plain = (what, ...pictures) => proveLines(what, ...pictures).plain;
  const cut = { characters: 1, lines: [{ characters: 1, width: 1, height: 16, box: { x: 0, y: 10, width: 1, height: 16 }, isFaint: false, isCut: true }] };
  assert.deepEqual(plain(cut, picture(), picture()), [{ x: 0, y: 10, width: 2, height: 16 }]);
  // The second column has something else in it.
  assert.deepEqual(plain(cut, picture({ "1,12": 0 }), picture({ "1,12": 0 })), [{ x: 0, y: 10, width: 1, height: 16 }]);
  const beside = { x: 58, y: 5, width: 2, height: 16 };
  assert.deepEqual(plain({ characters: 0, lines: [], outside: [beside, beside] }, picture(), picture()), [beside]);
  // A box of one pixel in the middle grows to the right and down.
  const small = { characters: 1, lines: [{ characters: 1, width: 1, height: 1, box: { x: 30, y: 20, width: 1, height: 1 }, isFaint: true, isCut: false }] };
  assert.deepEqual(plain(small, picture(), picture()), [{ x: 30, y: 20, width: 2, height: 2 }]);
});

test("of an edge with something else in it, each part with one colour is kept", () => {
  const plain = (outside, pixels) => proveLines({ characters: 0, lines: [], outside: [outside] }, picture(pixels), picture(pixels)).plain;
  const left = { x: 0, y: 5, width: 2, height: 20 };
  // A grey line of one pixel at the top, as wide as the place, and one that covers only one column.
  assert.deepEqual(plain(left, { "0,5": 221, "1,5": 221 }), [{ x: 0, y: 8, width: 2, height: 17 }]);
  assert.deepEqual(plain(left, { "0,12": 221 }), [{ x: 0, y: 5, width: 2, height: 5 }, { x: 0, y: 15, width: 2, height: 10 }]);
  assert.deepEqual(plain({ x: 10, y: 38, width: 20, height: 2 }, { "20,39": 0 }), [{ x: 10, y: 38, width: 8, height: 2 }, { x: 23, y: 38, width: 7, height: 2 }]);
  // Four pixels in a row are not flat, and a picture has no such part at all.
  assert.deepEqual(plain({ ...left, height: 5 }, { "0,9": 0 }), []);
  assert.deepEqual(plain(left, Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`${i % 2},${5 + (i >> 1)}`, i * 5]))), []);
});

test("a long edge with one other pixel is read a few times, and not once for every length", () => {
  const width = 3840;
  const data = Buffer.alloc(width * 2 * 4, 255);
  data[3000 * 4] = 0;
  let reads = 0;
  const read = data.readUInt32LE;
  data.readUInt32LE = function (at) {
    reads++;
    return read.call(this, at);
  };
  const picture = { width, height: 2, data };
  const { plain } = proveLines({ characters: 0, lines: [], outside: [{ x: 0, y: 0, width, height: 2 }] }, picture, picture);
  assert.deepEqual(plain, [{ x: 0, y: 0, width: 2998, height: 2 }, { x: 3003, y: 0, width: 837, height: 2 }]);
  assert.ok(reads < 20 * width * 2, `${reads} reads`);
});
