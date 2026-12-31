import assert from "node:assert/strict";
import { test } from "node:test";
import { flatMisses, sumMisses } from "./flat-misses.mjs";

const [WIDTH, HEIGHT] = [200, 100];

/** Grey 126 on the left and white on the right, and the same as I420. `change` can spoil the luma of a pixel. */
function pictures(change = () => 0) {
  const rgba = Buffer.alloc(WIDTH * HEIGHT * 4, 255);
  const i420 = Buffer.alloc((WIDTH * HEIGHT * 3) / 2, 128);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const at = y * WIDTH + x;
      if (x < 100) rgba.fill(126, at * 4, at * 4 + 3);
      i420[at] = (x < 100 ? 124 : 235) + change(x, y);
    }
  }
  return [rgba, i420, WIDTH, HEIGHT, 4];
}

test("a right picture has no miss", () => {
  const found = flatMisses(...pictures());
  // 16 columns on each side of the edge are not flat.
  assert.deepEqual([found.flat, found.over, found.areas], [168 * HEIGHT, 0, []]);
  assert.ok(found.error <= 1);
  assert.deepEqual(found.groups.map(({ flat }) => flat), [16 * HEIGHT, 16 * HEIGHT, 64 * HEIGHT, 72 * HEIGHT]);
});

test("a whole area that is off is told apart from its rim", () => {
  const whole = flatMisses(...pictures((x) => (x < 100 ? 10 : 0)));
  assert.equal(whole.over, 84 * HEIGHT);
  assert.deepEqual(whole.areas, [{ x: 0, y: 0, flat: 84 * HEIGHT, over: 84 * HEIGHT, nearest: 17, furthest: 100 }]);

  const rim = flatMisses(...pictures((x) => (x >= 80 && x < 84 ? 10 : 0)));
  assert.deepEqual(rim.areas, [{ x: 80, y: 0, flat: 84 * HEIGHT, over: 4 * HEIGHT, nearest: 17, furthest: 20 }]);
  assert.deepEqual(rim.groups.map(({ over }) => over), [4 * HEIGHT, 0, 0, 0]);

  const sum = sumMisses([flatMisses(...pictures()), rim, whole]);
  assert.deepEqual([sum.pictures, sum.areas, sum.over, sum.flat], [2, 2, 88 * HEIGHT, 3 * 168 * HEIGHT]);
  assert.deepEqual([sum.worst.picture, sum.worst.over], [2, 84 * HEIGHT]);
});

test("the distance is that to the nearest other colour, on every side", () => {
  const [rgba, i420, ...rest] = pictures();
  rgba.fill(255);
  i420.fill(235, 0, WIDTH * HEIGHT);
  // One black pixel, and a miss 40 pixels to the right and 30 below it.
  rgba.fill(0, (20 * WIDTH + 50) * 4, (20 * WIDTH + 50) * 4 + 3);
  i420[50 * WIDTH + 90] = 200;
  const [area] = flatMisses(rgba, i420, ...rest).areas;
  assert.deepEqual([area.over, area.nearest, area.furthest], [1, 40, 40]);
});

test("a picture of one colour has no distance and counts as far", () => {
  const [rgba, i420, ...rest] = pictures();
  rgba.fill(255);
  i420.fill(200, 0, WIDTH * HEIGHT);
  const found = flatMisses(rgba, i420, ...rest);
  assert.deepEqual([found.over, found.groups[3].over], [WIDTH * HEIGHT, WIDTH * HEIGHT]);
});
