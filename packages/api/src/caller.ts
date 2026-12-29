// Which npm package has called one of our functions. The bundler writes down which lines of the bundle belong to a package.

/** First and last line in the bundle, from 1, and the package's name. null is our own code and React, which only pass a call on. */
type Lines = readonly [first: number, last: number, name: string | null];

const globals = globalThis as unknown as { __bloodVideoLines?: readonly Lines[] };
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

/**
 * The name of the package whose code called us, or null if that was the project. Whatever cannot be told counts as the project, so a
 * mistake here is an error for the user and never a wrong picture. A function that the project hands to a package is called by the package.
 */
export function callingPackage(): string | null {
  if (table.length === 0) return null;
  let bundle: string | undefined;
  for (const entry of stackText().split("\n")) {
    // Every engine we know ends with file:line:column, some in brackets. Functions of the engine, such as Array.from, have no line.
    const [, file, line] = /^\s*at (?:.*\()?(.*):(\d+):\d+\)?$/.exec(entry) ?? [];
    if (file === undefined) continue;
    bundle ??= file; // The first one is this file.
    if (file !== bundle) return null; // From eval() or new Function().
    const owner = ownerOf(Number(line));
    if (owner !== null) return owner ?? null;
  }
  return null;
}
