import assert from "node:assert/strict";

type Matrix = [number, number, number, number, number, number];
/** What getComputedStyle() makes of a transform. Percentages are of `size`. https://www.w3.org/TR/css-transforms-1/#mathematical-description */
export function matrixOf(transform: string, size = NaN): Matrix {
  let all: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [text, name, inner = ""] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const numbers = inner.split(",").map((one) => Number.parseFloat(one) * (one.includes("%") ? size / 100 : 1));
    if (name === "matrix") return numbers as Matrix;
    const [x = NaN, y = x] = numbers;
    const turn = (x * Math.PI) / 180;
    const one = { translate: [1, 0, 0, 1, x, y], translateX: [1, 0, 0, 1, x, 0], translateY: [1, 0, 0, 1, 0, x], scale: [x, 0, 0, y, 0, 0], rotate: [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0] }[name!];
    assert.ok(one, `${text} is not known to this test`);
    const [a, b, c, d, e, f] = all;
    const [g, h, i, j, k, l] = one as Matrix;
    all = [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
  }
  return all;
}
