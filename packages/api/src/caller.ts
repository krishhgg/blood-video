// Which npm package has called one of our functions. The bundler writes down which lines of the bundle belong to a package.
import { stackOf } from "./problem.ts";

/** First and last line in the bundle, from 1, and the package's name. null is our own code and React, which only pass a call on. */
type Lines = readonly [first: number, last: number, name: string | null];

const globals = globalThis as unknown as { __bloodVideoLines?: readonly Lines[]; __bloodVideoLoadFailed?: unknown };
const EngineError = Error as unknown as { new (): Error; stackTraceLimit?: unknown; prepareStackTrace?: unknown };
let table: readonly Lines[] = [];
let isTaken = false;
// From before the project loads. What the project puts in their place must not decide which package is named, so nothing below
// goes through an iterator or a method that can be replaced either. QuickJS calls String.prototype.concat for a template with values.
const { exec } = RegExp.prototype;
const { apply } = Reflect;
const { hasOwn } = Object;
/** Of each line that has been looked up. undefined is the project. */
const known = { __proto__: null } as unknown as Record<number, string | null | undefined>;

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

/** Whether the bundle has code of one of these packages. Right once the table is taken. */
export const hasPackage = (names: readonly string[]): boolean => table.some(([, , name]) => name !== null && names.includes(name));

function ownerOf(line: number): string | null | undefined {
  if (line in known) return known[line];
  let at = 0;
  while (at < table.length && !(table[at]![0] <= line && line <= table[at]![1])) at++;
  return (known[line] = at < table.length ? table[at]![2] : undefined);
}

/** The project may have changed how stacks are written, or that there are any. */
function stackText(): string {
  const { stackTraceLimit, prepareStackTrace } = EngineError;
  const hadLimit = hasOwn(EngineError, "stackTraceLimit");
  const hadPrepare = hasOwn(EngineError, "prepareStackTrace");
  try {
    EngineError.stackTraceLimit = 50; // Enough to get past our own functions.
    EngineError.prepareStackTrace = undefined;
    return "" + new EngineError().stack;
  } finally {
    // Exactly as before. A host may look for built-in objects that a frame has changed.
    if (hadLimit) EngineError.stackTraceLimit = stackTraceLimit;
    else delete EngineError.stackTraceLimit;
    if (hadPrepare) EngineError.prepareStackTrace = prepareStackTrace;
    else delete EngineError.prepareStackTrace;
  }
}

/**
 * Gives the next place in the stack with each call, and null at the end. Every engine we know ends with file:line:column, some in
 * brackets. Functions of the engine, such as Array.from, have no line.
 */
function placesIn(stack: string): () => { file: string; line: number } | null {
  const pattern = /^\s*at (?:.*\()?(.*):(\d+):\d+\)?$/gm;
  return () => {
    const found = apply(exec, pattern, [stack]);
    return found === null ? null : { file: found[1]!, line: +found[2]! };
  };
}

/**
 * The name of the package whose code called us, or null if that was the project. Whatever cannot be told counts as the project, so a
 * mistake here is an error for the user and never a wrong picture. A function that the project hands to a package is called by the package.
 */
export function callingPackage(): string | null {
  if (table.length === 0) return null;
  const next = placesIn(stackText());
  const first = next(); // In this file.
  for (let place = first; place !== null; place = next()) {
    if (place.file !== first!.file) return null; // From eval() or new Function().
    const owner = ownerOf(place.line);
    if (owner !== null) return owner ?? null;
  }
  return null;
}

/** The name of the package whose code has thrown the error, or has called what threw it in our code. null is the project. undefined if that cannot be told. */
export function throwerOf(error: Error): string | null | undefined {
  if (table.length === 0) return undefined;
  const bundle = placesIn(stackText())()?.file;
  const next = placesIn(stackOf(error) ?? "");
  for (let place = next(); place !== null; place = next()) {
    if (place.file !== bundle) return undefined;
    const owner = ownerOf(place.line);
    if (owner !== null) return owner ?? null;
  }
  return undefined;
}
