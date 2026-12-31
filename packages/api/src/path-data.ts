// SVG path data as text and as a list of instructions. "SVG" is https://www.w3.org/TR/SVG2/paths.html, and "docs" is a page of
// https://www.remotion.dev/docs/paths. "Recorded" is what version 4.0.552 of @remotion/paths returned: test/observed-paths.json.

/** One type for each letter, so that `Extract` finds them. */
type Each<Letter extends string, Fields> = Letter extends string ? { type: Letter } & Fields : never;
/** Docs, parse-path. */
export type Instruction =
  | Each<"M" | "L" | "T", { x: number; y: number }>
  | { type: "H"; x: number }
  | { type: "V"; y: number }
  | { type: "C"; cp1x: number; cp1y: number; cp2x: number; cp2y: number; x: number; y: number }
  | Each<"S" | "Q", { cpx: number; cpy: number; x: number; y: number }>
  | { type: "A"; rx: number; ry: number; xAxisRotation: number; largeArcFlag: boolean; sweepFlag: boolean; x: number; y: number }
  | Each<"m" | "l" | "t", { dx: number; dy: number }>
  | { type: "h"; dx: number }
  | { type: "v"; dy: number }
  | { type: "c"; cp1dx: number; cp1dy: number; cp2dx: number; cp2dy: number; dx: number; dy: number }
  | Each<"s" | "q", { cpdx: number; cpdy: number; dx: number; dy: number }>
  | { type: "a"; rx: number; ry: number; xAxisRotation: number; largeArcFlag: boolean; sweepFlag: boolean; dx: number; dy: number }
  | { type: "Z" };
/** Docs, reduce-instructions. */
export type ReducedInstruction = Extract<Instruction, { type: "M" | "L" | "C" | "Z" }>;
export type AbsoluteInstruction = Extract<Instruction, { type: "M" | "L" | "T" | "H" | "V" | "C" | "S" | "Q" | "A" | "Z" }>;

/** The numbers of each instruction, in the order of the path data. */
const FIELDS: Record<string, readonly string[]> = {
  M: ["x", "y"],
  L: ["x", "y"],
  T: ["x", "y"],
  H: ["x"],
  V: ["y"],
  C: ["cp1x", "cp1y", "cp2x", "cp2y", "x", "y"],
  S: ["cpx", "cpy", "x", "y"],
  Q: ["cpx", "cpy", "x", "y"],
  A: ["rx", "ry", "xAxisRotation", "largeArcFlag", "sweepFlag", "x", "y"],
  m: ["dx", "dy"],
  l: ["dx", "dy"],
  t: ["dx", "dy"],
  h: ["dx"],
  v: ["dy"],
  c: ["cp1dx", "cp1dy", "cp2dx", "cp2dy", "dx", "dy"],
  s: ["cpdx", "cpdy", "dx", "dy"],
  q: ["cpdx", "cpdy", "dx", "dy"],
  a: ["rx", "ry", "xAxisRotation", "largeArcFlag", "sweepFlag", "dx", "dy"],
  Z: [],
};
const isFlag = (field: string): boolean => field.endsWith("Flag");

const SPACE = /[\t\n\f\r ,]*/y;
const NUMBER = /[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/y;

/**
 * Docs: a path that is not valid is an error. SVG, 9.3.9, has the grammar. Recorded: more commas than it allows are fine, and a text without
 * a command is an error. An unknown letter is an error here, and was a line there.
 */
export function parsePath(path: string): Instruction[] {
  if (typeof path !== "string") throw new TypeError(`Malformed path data: a path is a text, but got ${String(path)}`);
  let at = 0;
  const bad = (why: string): never => {
    const shown = path.length > 60 ? `${path.slice(0, 57)}...` : path;
    throw new Error(`Malformed path data: ${why}, at place ${at} of ${JSON.stringify(shown)}`);
  };
  const skip = (): void => {
    SPACE.lastIndex = at;
    SPACE.exec(path);
    at = SPACE.lastIndex;
  };
  const number = (field: string): number | boolean | null => {
    if (isFlag(field)) {
      const flag = path[at];
      if (flag !== "0" && flag !== "1") return null;
      at += 1;
      return flag === "1";
    }
    NUMBER.lastIndex = at;
    const text = NUMBER.exec(path)?.[0];
    if (text === undefined) return null;
    at += text.length;
    return Number(text);
  };
  const out: Instruction[] = [];
  skip();
  if (at === path.length) throw new Error("Malformed path data: the path is empty");
  while (at < path.length) {
    let letter = path[at]!;
    const fields = FIELDS[letter === "z" ? "Z" : letter];
    if (fields === undefined || !/[a-z]/i.test(letter)) bad(`${JSON.stringify(letter)} is no command`);
    if (out.length === 0 && letter !== "M" && letter !== "m") bad("it has to start with M or m");
    if (letter === "z") letter = "Z";
    at += 1;
    skip();
    // SVG: more numbers after a command repeat it, and after a move they are lines.
    for (let round = 0; ; round++) {
      const instruction: Record<string, unknown> = { type: letter };
      let isEnd = false;
      for (const [i, field] of fields!.entries()) {
        const value = number(field);
        if (value === null) {
          if (i === 0 && round > 0) {
            isEnd = true;
            break;
          }
          bad(`${letter} needs ${fields!.length} ${fields!.length === 1 ? "number" : "numbers"}`);
        }
        instruction[field] = value;
        skip();
      }
      if (isEnd) break;
      out.push(instruction as Instruction);
      if (fields!.length === 0) break;
      if (letter === "M") letter = "L";
      if (letter === "m") letter = "l";
    }
  }
  return out;
}

/** Docs, serialize-instructions. */
export function serializeInstructions(instructions: readonly Instruction[]): string {
  return instructions
    .map((instruction) => {
      const fields = FIELDS[instruction.type];
      if (fields === undefined) throw new TypeError(`serializeInstructions() got an instruction of the type ${JSON.stringify((instruction as { type: unknown }).type)}, which is none of SVG`);
      const values = instruction as unknown as Record<string, unknown>;
      return [instruction.type, ...fields.map((field) => (isFlag(field) ? (values[field] ? 1 : 0) : values[field]))].join(" ");
    })
    .join(" ");
}

/** The same path without relative coordinates. SVG, 9.3.2: they count from the current point, and after a Z that is the start of the part. */
export function absolute(instructions: readonly Instruction[]): AbsoluteInstruction[] {
  let [x, y, startX, startY] = [0, 0, 0, 0];
  return instructions.map((instruction): AbsoluteInstruction => {
    const [fromX, fromY] = [x, y];
    let made: AbsoluteInstruction;
    switch (instruction.type) {
      case "Z":
        [x, y] = [startX, startY];
        return instruction;
      case "h":
        made = { type: "H", x: fromX + instruction.dx };
        break;
      case "v":
        made = { type: "V", y: fromY + instruction.dy };
        break;
      case "m":
      case "l":
      case "t":
        made = { type: instruction.type.toUpperCase() as "M" | "L" | "T", x: fromX + instruction.dx, y: fromY + instruction.dy };
        break;
      case "c":
        made = { type: "C", cp1x: fromX + instruction.cp1dx, cp1y: fromY + instruction.cp1dy, cp2x: fromX + instruction.cp2dx, cp2y: fromY + instruction.cp2dy, x: fromX + instruction.dx, y: fromY + instruction.dy };
        break;
      case "s":
      case "q":
        made = { type: instruction.type.toUpperCase() as "S" | "Q", cpx: fromX + instruction.cpdx, cpy: fromY + instruction.cpdy, x: fromX + instruction.dx, y: fromY + instruction.dy };
        break;
      case "a": {
        const { rx, ry, xAxisRotation, largeArcFlag, sweepFlag, dx, dy } = instruction;
        made = { type: "A", rx, ry, xAxisRotation, largeArcFlag, sweepFlag, x: fromX + dx, y: fromY + dy };
        break;
      }
      default:
        made = instruction;
    }
    if ("x" in made) x = made.x;
    if ("y" in made) y = made.y;
    if (made.type === "M") [startX, startY] = [x, y];
    return made;
  });
}
