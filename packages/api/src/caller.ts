// Which npm package has called one of our functions. The bundler writes down which lines of the bundle belong to a package.
import { stackOf } from "./problem.ts";

/** First and last line in the bundle, from 1, and the package's name. null is our own code and React, which only pass a call on. */
type Lines = readonly [first: number, last: number, name: string | null];

const globals = globalThis as unknown as { __bloodVideoLines?: readonly Lines[]; __bloodVideoLoadFailed?: unknown };
const EngineError = Error as unknown as { new (): Error; stackTraceLimit?: unknown; prepareStackTrace?: unknown };
let table: readonly Lines[] = [];
let isTaken = false;
/** Of each line that has been looked up. undefined is the project. */
const known = new Map<number, string | null | undefined>();

/**
 * When the whole bundle has run, because its last statement sets the table. Only the first call counts, so nothing that the project puts
 * there later is used, and the project does not see the table afterwards.
 */
export function takePackageLines(): void {
  if (isTaken) return;
  isTaken = true;
  table = globals.__bloodVideoLines ?? [];
  delete globals.__bloodVideoLines;
  delete globals.__bloodVideoLoadFailed; // Nothing can fail to load any more.
}

function ownerOf(line: number): string | null | undefined {
  if (!known.has(line)) known.set(line, table.find(([first, last]) => first <= line && line <= last)?.[2]);
  return known.get(line);
}

/** The project may have changed how stacks are written, or that there are any. */
function stackText(): string {
  const { stackTraceLimit, prepareStackTrace } = EngineError;
  const [hadLimit, hadPrepare] = [Object.hasOwn(EngineError, "stackTraceLimit"), Object.hasOwn(EngineError, "prepareStackTrace")];
  try {
    EngineError.stackTraceLimit = 50; // Enough to get past our own functions.
    EngineError.prepareStackTrace = undefined;
    return String(new EngineError().stack);
  } finally {
    // Exactly as before. A host may look for built-in objects that a frame has changed.
    if (hadLimit) EngineError.stackTraceLimit = stackTraceLimit;
    else delete EngineError.stackTraceLimit;
    if (hadPrepare) EngineError.prepareStackTrace = prepareStackTrace;
    else delete EngineError.prepareStackTrace;
  }
}

/** Every engine we know ends with file:line:column, some in brackets. Functions of the engine, such as Array.from, have no line. */
const placesIn = (stack: string) =>
  stack.split("\n").flatMap((entry) => {
    const [, file, line] = /^\s*at (?:.*\()?(.*):(\d+):\d+\)?$/.exec(entry) ?? [];
    return file === undefined ? [] : [{ file, line: Number(line) }];
  });

/**
 * The name of the package whose code called us, or null if that was the project. Whatever cannot be told counts as the project, so a
 * mistake here is an error for the user and never a wrong picture. A function that the project hands to a package is called by the package.
 */
export function callingPackage(): string | null {
  if (table.length === 0) return null;
  let bundle: string | undefined;
  for (const { file, line } of placesIn(stackText())) {
    bundle ??= file; // The first one is this file.
    if (file !== bundle) return null; // From eval() or new Function().
    const owner = ownerOf(line);
    if (owner !== null) return owner ?? null;
  }
  return null;
}

/** The name of the package whose code has thrown the error, or has called what threw it in our code. null is the project. undefined if that cannot be told. */
export function throwerOf(error: Error): string | null | undefined {
  if (table.length === 0) return undefined;
  const bundle = placesIn(stackText())[0]?.file;
  for (const { file, line } of placesIn(stackOf(error) ?? "")) {
    if (file !== bundle) return undefined;
    const owner = ownerOf(line);
    if (owner !== null) return owner ?? null;
  }
  return undefined;
}
