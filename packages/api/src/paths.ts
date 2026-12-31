// What `import … from "@remotion/paths"` gives a project. "Docs" is a page of https://www.remotion.dev/docs/paths, and "recorded" is what
// version 4.0.552 returned for paths made for the purpose: test/observed-paths.json. The calculations are in path-geometry.ts.
import { absolute, type Instruction, parsePath, type ReducedInstruction, serializeInstructions } from "./path-data.ts";
import { type Bezier, boxAround, type Curve, directionOn, firstPart, type Measured, measure, type MeasuredPiece, parameterAt, type Piece, piecesOf, placeOn, type Point as Place, splitEvenly, toCubics } from "./path-geometry.ts";

export { type Instruction, parsePath, type ReducedInstruction, serializeInstructions } from "./path-data.ts";

/** Docs, get-bounding-box. */
export interface BoundingBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  viewBox: string;
  width: number;
  height: number;
}

/** Projects ask for the same path in every frame, or for hundreds of places on it. */
const measured = new Map<string, Measured>();
function measuredPath(path: string): Measured {
  let known = measured.get(path);
  if (known === undefined) {
    known = measure(parsePath(path));
    if (measured.size === 64) measured.clear();
    measured.set(path, known);
  }
  return known;
}

/** Docs, get-length. */
export const getLength = (path: string): number => measuredPath(path).length;

/**
 * The piece of a path that is at a length, and the parameter there, or what is wrong. A path that starts with two moves is on the first one
 * at 0, and so is a path that has no length. Recorded: a length less than 0 is an error, and one that is not a number is the start.
 */
function findPlace(path: string, length: number): { piece: MeasuredPiece; t: number } | "beyond" | "start" {
  const { pieces, length: whole } = measuredPath(path);
  if (length < 0) throw new RangeError(`A length on a path cannot be less than 0, but got ${length}`);
  // `length * frame / frames` can come out one rounding step above the length.
  if (length > whole * (1 + 1e-12)) return "beyond";
  const at = Math.max(length || 0, 0);
  const piece = pieces.find((one) => one.length > 0 && at <= one.before + one.length) ?? pieces.findLast((one) => one.length > 0);
  if (piece === undefined || (at === 0 && piece.index > 1)) return "start";
  const own = Math.min(at - piece.before, piece.length);
  // Recorded: on an arc it is the share of the angle, which is not the share of the length if the ellipse is no circle.
  return { piece, t: piece.type === "A" ? own / piece.length : parameterAt(piece, own) };
}

export interface Point {
  x: number;
  y: number;
}

/** Docs, get-point-at-length: null beyond the end. */
export function getPointAtLength(path: string, length: number): Point | null {
  const found = findPlace(path, length);
  if (found === "beyond") return null;
  if (found === "start") {
    const first = absolute(parsePath(path))[0] as { x: number; y: number };
    return { x: first.x, y: first.y };
  }
  const [x, y] = placeOn(found.piece.curve, found.t);
  return { x, y };
}

/**
 * Docs, get-tangent-at-length: the direction, with the length 1, and null beyond the end. Recorded: 0, 0 where there is none, and on an arc
 * it points back to where the path comes from.
 */
export function getTangentAtLength(path: string, length: number): Point | null {
  const found = findPlace(path, length);
  if (found === "beyond") return null;
  if (found === "start") return { x: 0, y: 0 };
  const [x, y] = directionOn(found.piece.curve, found.t);
  return found.piece.type === "A" ? { x: 0 - x, y: 0 - y } : { x, y };
}

/** Docs, get-instruction-index-at-length. Its example and the recording do not count the first command, which is a move. */
export function getInstructionIndexAtLength(path: string, length: number): { index: number; lengthIntoInstruction: number } {
  const found = findPlace(path, length);
  if (found === "beyond") throw new RangeError(`A length of ${length} was passed to getInstructionIndexAtLength(), but the total length of the path is only ${getLength(path)}`);
  return found === "start" ? { index: 0, lengthIntoInstruction: 0 } : { index: found.piece.index - 1, lengthIntoInstruction: length - found.piece.before };
}

/** Docs, evolve-path: the dash that shows a share of the line. Recorded: at 0 all is half as long again, so that no end of the line shows. */
export function evolvePath(progress: number, path: string): { strokeDasharray: string; strokeDashoffset: number } {
  const length = getLength(path);
  const dash = progress === 0 ? length * 1.5 : length;
  return { strokeDasharray: `${dash} ${dash}`, strokeDashoffset: dash - progress * length };
}

/** Docs, normalize-path. */
export const normalizePath = (path: string): string => serializeInstructions(absolute(parsePath(path)));

/** The first command is a move from 0, 0 also if it is an `m`, so it moves with the path. */
function translated(instructions: readonly Instruction[], x: number, y: number): Instruction[] {
  return instructions.map((one, i): Instruction => {
    if (one.type === "m" && i === 0) return { ...one, dx: one.dx + x, dy: one.dy + y };
    const moved: Record<string, unknown> = { ...one };
    for (const [key, value] of Object.entries(one)) {
      if (/^(cp\d?)?x$/.test(key)) moved[key] = (value as number) + x;
      if (/^(cp\d?)?y$/.test(key)) moved[key] = (value as number) + y;
    }
    return moved as Instruction;
  });
}

/** Docs, translate-path. */
export const translatePath = (path: string, x: number, y: number): string => serializeInstructions(translated(parsePath(path), x, y));

/** Docs, get-bounding-box. Recorded: the place of each move counts, also if no line starts there. */
export function getBoundingBox(path: string): BoundingBox {
  const instructions = parsePath(path);
  const moves = absolute(instructions).flatMap((one): Curve[] => (one.type === "M" ? [{ points: [[one.x, one.y]] }] : []));
  const { x1, y1, x2, y2 } = boxAround([...moves, ...piecesOf(instructions).map(({ curve }) => curve)]);
  const [width, height] = [x2 - x1, y2 - y1];
  return { x1, y1, x2, y2, viewBox: `${x1} ${y1} ${width} ${height}`, width, height };
}

/** Docs, reset-path: the upper left corner of its box goes to 0, 0. */
export function resetPath(path: string): string {
  const { x1, y1 } = getBoundingBox(path);
  return translatePath(path, -x1, -y1);
}

/** Docs, center-path: the middle of its box goes to a place. */
export function centerPath(path: string, target: Point = { x: 0, y: 0 }): string {
  const { x1, y1, width, height } = getBoundingBox(path);
  return translatePath(path, target.x - x1 - width / 2, target.y - y1 - height / 2);
}

/** Docs, extend-viewbox: wider in all directions around the same middle. */
export function extendViewBox(viewBox: string, scale: number): string {
  const [x = NaN, y = NaN, width = NaN, height = NaN, ...more] = viewBox.trim().split(/[\s,]+/).map(Number);
  if (more.length > 0 || ![x, y, width, height].every(Number.isFinite)) throw new Error(`extendViewBox() needs a viewBox with four numbers, such as "0 0 100 100", but got ${JSON.stringify(viewBox)}`);
  if (width < 0 || height < 0) throw new Error(`extendViewBox() needs a width and a height that are not less than 0, but got ${JSON.stringify(viewBox)}`);
  return [x - (width * (scale - 1)) / 2, y - (height * (scale - 1)) / 2, width * scale, height * scale].join(" ");
}

/** Docs, get-subpaths: each M or m starts one, and an m becomes an M. */
export function getSubpaths(path: string): string[] {
  const instructions = parsePath(path);
  const places = absolute(instructions);
  const out: Instruction[][] = [];
  for (const [i, one] of instructions.entries()) {
    if (one.type === "M" || one.type === "m") out.push([places[i]!]);
    else out[out.length - 1]!.push(one);
  }
  return out.map(serializeInstructions);
}

/** A part of a path from one move, or from behind a Z, to the next: only lines and cubic curves. A line that closes it is not among them. */
interface Part {
  start: Place;
  curves: Bezier[];
  isClosed: boolean;
}

function partsOf(instructions: readonly Instruction[], pieces: readonly Piece[]): Part[] {
  const out: Part[] = [];
  let part: Part | null = null;
  let start: Place = [0, 0];
  let next = 0;
  for (const [i, one] of absolute(instructions).entries()) {
    if (one.type === "M") [start, part] = [[one.x, one.y], null];
    if (part === null) out.push((part = { start, curves: [], isClosed: false }));
    // The pieces are in the order of their instructions, and some instructions have none.
    const piece = pieces[next]?.index === i ? pieces[next++] : undefined;
    if (piece?.type === "Z") part.isClosed = true;
    else if (piece !== undefined) part.curves.push(...toCubics(piece.curve));
    if (one.type === "Z") part = null;
  }
  return out;
}
const allParts = (instructions: readonly Instruction[]): Part[] => partsOf(instructions, piecesOf(instructions));

const instructionsOf = (parts: readonly Part[]): ReducedInstruction[] =>
  parts.flatMap(({ start, curves, isClosed }): ReducedInstruction[] => [
    { type: "M", x: start[0], y: start[1] },
    ...curves.map(({ points }): ReducedInstruction => {
      const [x, y] = points[points.length - 1]!;
      if (points.length === 2) return { type: "L", x, y };
      const [, a, b] = points as [Place, Place, Place, Place];
      return { type: "C", cp1x: a[0], cp1y: a[1], cp2x: b[0], cp2y: b[1], x, y };
    }),
    ...(isClosed ? [{ type: "Z" } as const] : []),
  ]);
const pathOf = (parts: readonly Part[]): string => serializeInstructions(instructionsOf(parts));

/** Docs, reduce-instructions: the same path with M, L, C and Z only. */
export const reduceInstructions = (instructions: readonly Instruction[]): ReducedInstruction[] => instructionsOf(allParts(instructions));

/** Docs, cut-path: the path up to a length. */
export function cutPath(path: string, length: number): string {
  const { pieces, length: whole } = measuredPath(path);
  const instructions = parsePath(path);
  if (length > 0 && length >= whole) return pathOf(allParts(instructions));
  const kept: Piece[] = [];
  for (const piece of pieces) {
    const own = length - piece.before;
    if (!(own > 0)) break;
    // A line that is cut on its way back to the start does not close the path.
    kept.push(own >= piece.length ? piece : { index: piece.index, type: "L", curve: firstPart(piece.curve, parameterAt(piece, own)) });
  }
  return pathOf(partsOf(instructions.slice(0, (kept[kept.length - 1]?.index ?? 0) + 1), kept));
}

/** Docs, reverse-path. Recorded: the parts stay in their order, and a closed one starts at the point in front of its Z. */
export function reversePath(path: string): string {
  const reversed = allParts(parsePath(path)).map(({ start, curves, isClosed }): Part => {
    const last = curves[curves.length - 1]?.points;
    return { start: last === undefined ? start : last[last.length - 1]!, curves: curves.map(({ points }) => ({ points: [...points].reverse() })).reverse(), isClosed };
  });
  return pathOf(reversed);
}

/** Docs, scale-path: the upper left corner of the box of the path stays where it is. */
export function scalePath(path: string, scaleX: number, scaleY: number): string {
  const { x1, y1 } = getBoundingBox(path);
  const scaled = ([x, y]: Place): Place => [x1 + (x - x1) * scaleX, y1 + (y - y1) * scaleY];
  return pathOf(allParts(parsePath(path)).map((part) => ({ ...part, start: scaled(part.start), curves: part.curves.map(({ points }) => ({ points: points.map(scaled) })) })));
}

/** As many curves as the other path has. Recorded: the end of curve i of n becomes the end of the curve ceil(i m / n) of m. */
function stretched({ start, curves }: Part, count: number): Bezier[] {
  if (curves.length === 0) return Array.from({ length: count }, () => ({ points: [start, start] }));
  if (curves.length >= count) return curves;
  const endAt = (i: number): number => Math.ceil((i * count) / curves.length);
  return curves.flatMap((curve, i) => splitEvenly(curve, endAt(i + 1) - endAt(i)));
}

/**
 * Docs, interpolate-path. Recorded: at 0 and 1 it is the given text. Between them a curve is a line if the second path has one there, and a
 * line counts as a curve with its control points at its ends. A part is closed if it is in both paths.
 */
export function interpolatePath(value: number, firstPath: string, secondPath: string): string {
  if (value === 0) return firstPath;
  if (value === 1) return secondPath;
  const [first, second] = [allParts(parsePath(firstPath)), allParts(parsePath(secondPath))];
  if (first.length !== second.length) throw new Error(`interpolatePath() needs two paths with as many parts, but one has ${first.length} and the other ${second.length}. A part starts with M or behind a Z`);
  const between = ([x, y]: Place, [toX, toY]: Place): Place => [x + (toX - x) * value, y + (toY - y) * value];
  const parts = first.map((a, i): Part => {
    const b = second[i]!;
    const count = Math.max(a.curves.length, b.curves.length);
    const [from, to] = [stretched(a, count), stretched(b, count)];
    const curves = from.map(({ points }, k): Bezier => {
      const target = to[k]!.points;
      const [start, end] = [points[0]!, points[points.length - 1]!];
      const own = target.length === 2 ? [start, end] : points.length === 2 ? [start, start, end, end] : points;
      return { points: own.map((point, n) => between(point, target[n]!)) };
    });
    return { start: between(a.start, b.start), curves, isClosed: a.isClosed && b.isClosed };
  });
  return pathOf(parts);
}
