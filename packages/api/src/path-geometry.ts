// The lines and curves of a path: how long they are, where a place on them is, and how far they reach. It is our own calculation.
// "SVG" is https://www.w3.org/TR/SVG2/paths.html.
import { absolute, type Instruction } from "./path-data.ts";

export type Point = readonly [x: number, y: number];
/** A line or a Bézier curve with one or two control points: all of its points, with both ends. */
export interface Bezier {
  points: readonly Point[];
}
/** A part of an ellipse from an angle on, in radians on the circle that the ellipse is made of. */
export interface Arc {
  center: Point;
  radii: Point;
  /** The turn of the ellipse. */
  cos: number;
  sin: number;
  from: number;
  sweep: number;
  points: readonly Point[];
}
export type Curve = Bezier | Arc;
export interface Piece {
  curve: Curve;
  /** The instruction that it comes from. */
  index: number;
  type: Instruction["type"];
}

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const isArc = (curve: Curve): curve is Arc => "center" in curve;
export const startOf = (curve: Curve): Point => curve.points[0]!;
export const endOf = (curve: Curve): Point => curve.points[curve.points.length - 1]!;

const notFinite = (type: string, index: number): Error => new Error(`This path has numbers that are too large or too small to calculate with: its command ${index + 1}, ${type}, has no length or place that can be calculated`);

/** SVG, implementation notes, B.2.4 and B.2.5: https://www.w3.org/TR/SVG2/implnote.html#ArcImplementationNotes. */
function arc(from: Point, to: Point, rx: number, ry: number, degrees: number, isLarge: boolean, isSweep: boolean, index: number): Curve {
  if (rx === 0 || ry === 0 || (from[0] === to[0] && from[1] === to[1])) return { points: [from, to] };
  let [a, b] = [Math.abs(rx), Math.abs(ry)];
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  const [halfX, halfY] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2];
  const [x, y] = [cos * halfX + sin * halfY, cos * halfY - sin * halfX];
  // How often the radii fit into the way between the ends. They are divided by the larger one first, so that tiny ones do not give infinity.
  const larger = Math.max(a, b);
  const way = Math.hypot(x / (a / larger), y / (b / larger));
  const reach = way / larger;
  if (reach > 1) [a, b] = [(a / larger) * way, (b / larger) * way];
  const size = (isLarge === isSweep ? -1 : 1) * (reach < 1 ? Math.sqrt((1 - reach) * (1 + reach)) / reach : 0);
  const [centerX, centerY] = [(size * a * y) / b, (-size * b * x) / a];
  const start = Math.atan2((y - centerY) / b, (x - centerX) / a);
  let sweep = Math.atan2((-y - centerY) / b, (-x - centerX) / a) - start;
  if (isSweep && sweep < 0) sweep += 2 * Math.PI;
  if (!isSweep && sweep > 0) sweep -= 2 * Math.PI;
  const center: Point = [cos * centerX - sin * centerY + (from[0] + to[0]) / 2, sin * centerX + cos * centerY + (from[1] + to[1]) / 2];
  if (![...center, a, b, start, sweep].every(Number.isFinite)) throw notFinite("A", index);
  return { center, radii: [a, b], cos, sin, from: start, sweep, points: [from, to] };
}

/** The last control point, for S and T, and which of them may use it. */
interface Handle {
  point: Point;
  for: "S" | "T";
}

/** The lines and curves of a path. A move has none, and a line that closes a part has one also if it has no length. */
export function piecesOf(instructions: readonly Instruction[]): Piece[] {
  const out: Piece[] = [];
  let [at, start]: [Point, Point] = [[0, 0], [0, 0]];
  let handle = null as Handle | null;
  const mirrored = (type: "S" | "T"): Point => (handle?.for === type ? [2 * at[0] - handle.point[0], 2 * at[1] - handle.point[1]] : at);
  for (const [index, one] of absolute(instructions).entries()) {
    let curve: Curve | null = null;
    let next: Handle | null = null;
    switch (one.type) {
      case "M":
        at = start = [one.x, one.y];
        break;
      case "Z":
        curve = { points: [at, start] };
        break;
      case "L":
        curve = { points: [at, [one.x, one.y]] };
        break;
      case "H":
        curve = { points: [at, [one.x, at[1]]] };
        break;
      case "V":
        curve = { points: [at, [at[0], one.y]] };
        break;
      case "C":
        next = { point: [one.cp2x, one.cp2y], for: "S" };
        curve = { points: [at, [one.cp1x, one.cp1y], next.point, [one.x, one.y]] };
        break;
      case "S":
        next = { point: [one.cpx, one.cpy], for: "S" };
        curve = { points: [at, mirrored("S"), next.point, [one.x, one.y]] };
        break;
      case "Q":
        next = { point: [one.cpx, one.cpy], for: "T" };
        curve = { points: [at, next.point, [one.x, one.y]] };
        break;
      case "T":
        next = { point: mirrored("T"), for: "T" };
        curve = { points: [at, next.point, [one.x, one.y]] };
        break;
      case "A":
        curve = arc(at, [one.x, one.y], one.rx, one.ry, one.xAxisRotation, one.largeArcFlag, one.sweepFlag, index);
        break;
    }
    handle = next;
    if (curve === null) continue;
    out.push({ curve, index, type: one.type });
    at = endOf(curve);
  }
  return out;
}

/** Where a share of the curve's own parameter is. For a curve that is not the share of its length. */
export function placeOn(curve: Curve, t: number): Point {
  if (t <= 0) return startOf(curve);
  if (t >= 1) return endOf(curve);
  if (isArc(curve)) {
    const angle = curve.from + curve.sweep * t;
    const [x, y] = [curve.radii[0] * Math.cos(angle), curve.radii[1] * Math.sin(angle)];
    return [curve.center[0] + curve.cos * x - curve.sin * y, curve.center[1] + curve.sin * x + curve.cos * y];
  }
  let points = curve.points;
  while (points.length > 1) points = points.slice(1).map((point, i) => lerp(points[i]!, point, t));
  return points[0]!;
}

/** How fast and in which direction the place moves with the parameter: the first derivative. */
function speedOn(curve: Curve, t: number): Point {
  if (isArc(curve)) {
    const angle = curve.from + curve.sweep * t;
    const [x, y] = [-curve.radii[0] * Math.sin(angle) * curve.sweep, curve.radii[1] * Math.cos(angle) * curve.sweep];
    return [curve.cos * x - curve.sin * y, curve.sin * x + curve.cos * y];
  }
  const { points } = curve;
  const degree = points.length - 1;
  let steps: Point[] = points.slice(1).map((point, i) => [degree * (point[0] - points[i]![0]), degree * (point[1] - points[i]![1])]);
  while (steps.length > 1) steps = steps.slice(1).map((step, i) => lerp(steps[i]!, step, t));
  return steps[0]!;
}

/**
 * Places and weights of the Gauss-Legendre quadrature on [-1, 1], https://dlmf.nist.gov/3.5#v. The places are where the Legendre
 * polynomial is 0, found by Newton's method.
 */
const RULE = ((count: number): [number, number][] =>
  Array.from({ length: count }, (_, i) => {
    let x = Math.cos((Math.PI * (i + 0.75)) / (count + 0.5));
    for (let round = 0; ; round++) {
      let [last, value] = [1, x];
      for (let n = 2; n <= count; n++) [last, value] = [value, ((2 * n - 1) * x * value - (n - 1) * last) / n];
      const slope = (count * (x * value - last)) / (x * x - 1);
      if (round === 20) return [x, 2 / ((1 - x * x) * slope * slope)];
      x -= value / slope;
    }
  }))(12);

/** The quadrature of the size of speedOn(). It is written out in plain numbers, because long paths need it hundreds of thousands of times. */
function lengthBetween(curve: Curve, from: number, to: number): number {
  const half = (to - from) / 2;
  let sum = 0;
  if (isArc(curve)) {
    // The turn of the ellipse does not change the size.
    const [a, b] = curve.radii;
    for (const [x, weight] of RULE) {
      const angle = curve.from + curve.sweep * (from + half * (1 + x));
      sum += weight * Math.hypot(a * Math.sin(angle), b * Math.cos(angle));
    }
    return sum * half * Math.abs(curve.sweep);
  }
  // The derivative of a cubic curve is 3 (c + b t + a t²), and of a quadratic one 2 (c + b t).
  const [p, q, s, end] = curve.points as [Point, Point, Point, Point?];
  const [cx, cy, bend] = [q[0] - p[0], q[1] - p[1], end === undefined ? 1 : 2];
  const [bx, by] = [bend * (s[0] - q[0] - cx), bend * (s[1] - q[1] - cy)];
  const [ax, ay] = end === undefined ? [0, 0] : [end[0] - p[0] - 3 * (s[0] - q[0]), end[1] - p[1] - 3 * (s[1] - q[1])];
  for (const [x, weight] of RULE) {
    const t = from + half * (1 + x);
    sum += weight * Math.hypot(cx + (bx + ax * t) * t, cy + (by + ay * t) * t);
  }
  return sum * half * (end === undefined ? 2 : 3);
}

/** So many parts of a curve are measured at most. Curves with radii and places up to 1e10 needed no more than about 100. */
const MOST_PARTS = 1000;

/**
 * Halves the curve until both halves together say the same as the whole. A sharp turn needs the most steps, and they end after 40.
 * With enormous radii the halves can never agree, because the rounding is larger than the tolerance. MOST_PARTS ends that, and measure() refuses it.
 */
function addLengths(curve: Curve, from: number, to: number, whole: number, tolerance: number, depth: number, out: { t: number; length: number }[]): void {
  const middle = (from + to) / 2;
  const [left, right] = [lengthBetween(curve, from, middle), lengthBetween(curve, middle, to)];
  const off = Math.abs(left + right - whole);
  // measure() refuses what is not finite.
  if (depth === 0 || out.length > 2 * MOST_PARTS || off <= tolerance || !Number.isFinite(off)) {
    const before = out[out.length - 1]!.length;
    out.push({ t: middle, length: before + left }, { t: to, length: before + left + right });
    return;
  }
  addLengths(curve, from, middle, left, tolerance / 2, depth - 1, out);
  addLengths(curve, middle, to, right, tolerance / 2, depth - 1, out);
}

/** How long a curve is from its start up to some of its parameters, from 0 to 1. */
function lengthsOf(curve: Curve): { t: number; length: number }[] {
  const [from, to] = [startOf(curve), endOf(curve)];
  if (!isArc(curve) && curve.points.length === 2) return [{ t: 0, length: 0 }, { t: 1, length: Math.hypot(to[0] - from[0], to[1] - from[1]) }];
  const whole = lengthBetween(curve, 0, 1);
  const out = [{ t: 0, length: 0 }];
  addLengths(curve, 0, 1, whole, 1e-12 * whole, 40, out);
  return out;
}

export interface MeasuredPiece extends Piece {
  /** How long the path is before it. */
  before: number;
  length: number;
  lengths: { t: number; length: number }[];
}
export interface Measured {
  pieces: MeasuredPiece[];
  length: number;
}

export function measure(instructions: readonly Instruction[]): Measured {
  let length = 0;
  const pieces = piecesOf(instructions).map((piece): MeasuredPiece => {
    const lengths = lengthsOf(piece.curve);
    const own = lengths[lengths.length - 1]!.length;
    if (!Number.isFinite(own) || lengths.length > 2 * MOST_PARTS) throw notFinite(piece.type, piece.index);
    const before = length;
    length += own;
    return { ...piece, before, length: own, lengths };
  });
  return { pieces, length };
}

/** The parameter at which a piece is so long. */
export function parameterAt({ curve, lengths }: MeasuredPiece, length: number): number {
  let i = 1;
  while (i < lengths.length - 1 && lengths[i]!.length < length) i++;
  const [a, b] = [lengths[i - 1]!, lengths[i]!];
  if (b.length <= a.length) return a.t;
  if (!isArc(curve) && curve.points.length === 2) return length / b.length;
  // Newton's method, and halves where that would leave the range.
  let [low, high] = [a.t, b.t];
  let t = a.t + ((length - a.length) / (b.length - a.length)) * (b.t - a.t);
  for (let round = 0; round < 60; round++) {
    const off = a.length + lengthBetween(curve, a.t, t) - length;
    if (Math.abs(off) <= 1e-13 * Math.max(b.length, 1)) break;
    if (off > 0) high = t;
    else low = t;
    const next = t - off / Math.hypot(...speedOn(curve, t));
    t = next > low && next < high ? next : (low + high) / 2;
  }
  return t;
}

/** The direction at a parameter, with the length 1, and 0, 0 where the curve stands still, such as at a cubic control point on its end. */
export function directionOn(curve: Curve, t: number): Point {
  let [x, y] = speedOn(curve, t);
  // A quadratic curve with its control point on an end is a straight line.
  if (x === 0 && y === 0 && curve.points.length === 3) [x, y] = [endOf(curve)[0] - startOf(curve)[0], endOf(curve)[1] - startOf(curve)[1]];
  const size = Math.hypot(x, y);
  return size === 0 ? [0, 0] : [x / size, y / size];
}

/** The curve up to a parameter. */
export function firstPart(curve: Curve, t: number): Curve {
  if (isArc(curve)) return { ...curve, sweep: curve.sweep * t, points: [startOf(curve), placeOn(curve, t)] };
  const out: Point[] = [];
  let points = curve.points;
  for (;;) {
    out.push(points[0]!);
    if (points.length === 1) return { points: out };
    points = points.slice(1).map((point, i) => lerp(points[i]!, point, t));
  }
}

/** The parameters between the ends at which the curve turns around, across or down. */
function turns(curve: Curve, side: 0 | 1): number[] {
  if (isArc(curve)) {
    // Across: a cos(u) cos - b sin(u) sin is largest where its derivative is 0, and down the same with the other two.
    const [a, b] = curve.radii;
    const angle = side === 0 ? Math.atan2(-b * curve.sin, a * curve.cos) : Math.atan2(b * curve.cos, a * curve.sin);
    const out: number[] = [];
    for (let k = -4; k <= 4; k++) out.push((angle + k * Math.PI - curve.from) / curve.sweep);
    return out;
  }
  const p = curve.points.map((point) => point[side]);
  if (p.length === 3) return [(p[0]! - p[1]!) / (p[0]! - 2 * p[1]! + p[2]!)];
  if (p.length !== 4) return [];
  // The derivative is a t^2 + b t + c. The sum of b and the root has no two numbers that nearly cancel each other.
  const a = p[3]! - 3 * p[2]! + 3 * p[1]! - p[0]!;
  const b = 2 * (p[2]! - 2 * p[1]! + p[0]!);
  const c = p[1]! - p[0]!;
  const under = b * b - 4 * a * c;
  if (under < 0) return [];
  const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(under)) / 2;
  return [q / a, c / q];
}

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
/** The smallest box around the curves. */
export function boxAround(curves: readonly Curve[]): Box {
  const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  for (const curve of curves) {
    const places = [startOf(curve), endOf(curve)];
    for (const side of [0, 1] as const) for (const t of turns(curve, side)) if (t > 0 && t < 1) places.push(placeOn(curve, t));
    for (const [x, y] of places) {
      box.x1 = Math.min(box.x1, x);
      box.y1 = Math.min(box.y1, y);
      box.x2 = Math.max(box.x2, x);
      box.y2 = Math.max(box.y2, y);
    }
  }
  return box;
}

/**
 * A curve as lines and cubic curves. A quadratic one has its control points at 2/3 of the way to its own. An ellipse gets one cubic curve for
 * each quarter: each control point is on the tangent of its end, and so far away that the middle of the curve is on the ellipse too.
 */
export function toCubics(curve: Curve): Bezier[] {
  if (!isArc(curve)) {
    const [a, b, c] = curve.points as [Point, Point, Point];
    return [curve.points.length === 3 ? { points: [a, lerp(a, b, 2 / 3), lerp(c, b, 2 / 3), c] } : curve];
  }
  const count = Math.max(1, Math.ceil((Math.abs(curve.sweep) * 2) / Math.PI - 1e-9));
  const share = curve.sweep / count;
  // The middle of the curve is at 1 on the circle if (4 cos a + 3 k sin a) / 4 = 1 for the half angle a and the distance k.
  // Between two ends that are almost the same point, rounding leaves no angle.
  const far = curve.sweep === 0 ? 0 : (4 * (1 - Math.cos(share / 2))) / (3 * Math.sin(share / 2)) / curve.sweep;
  return Array.from({ length: count }, (_, i) => {
    const [t, u] = [i / count, (i + 1) / count];
    const [from, to, a, b] = [placeOn(curve, t), placeOn(curve, u), speedOn(curve, t), speedOn(curve, u)];
    return { points: [from, [from[0] + a[0] * far, from[1] + a[1] * far], [to[0] - b[0] * far, to[1] - b[1] * far], to] };
  });
}

/** The curve cut into parts with the same share of the parameter. */
export function splitEvenly(curve: Bezier, count: number): Bezier[] {
  const out: Bezier[] = [];
  let rest = curve;
  for (let left = count; left > 1; left--) {
    out.push(firstPart(rest, 1 / left) as Bezier);
    const turned = firstPart({ points: [...rest.points].reverse() }, 1 - 1 / left) as Bezier;
    rest = { points: [...turned.points].reverse() };
  }
  return [...out, rest];
}
