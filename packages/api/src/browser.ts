// Says which part of the browser is missing when code uses a global that only a browser has. Nothing is put in its place.
import { BROWSER_NAMES } from "./browser-names.ts";
import { throwerOf } from "./caller.ts";
import { type Diagnostic, problem, refusalOf } from "./problem.ts";

// Texts are joined with + here, for the reason in caller.ts.
const whoUses = (by: string | null | undefined) => (by === undefined ? "" : by === null ? ", and the project's own code uses it" : ', and the npm package "' + by + '" uses it');
/** In the messages for code that moves by real time. */
export const BY_FRAME = "interpolate(frame, [0, 30], [0, 1])";
const OwnReferenceError = ReferenceError;
// From before the project loads, because it can replace them.
const { exec } = RegExp.prototype;
const { includes } = Array.prototype;
const { apply, get: read, getOwnPropertyDescriptor, getPrototypeOf, has, setPrototypeOf } = Reflect;

const answers = new Map<string, () => void>();
const answerTo = answers.get.bind(answers);
/** For a global that is not there: `answer` runs when code looks for it. Writing puts an ordinary property in its place, after `onWrite`. */
export function answerLooks(name: string, answer: () => void, onWrite?: () => void): void {
  if (name in globalThis) return;
  answers.set(name, answer);
  const set = (value: unknown): void => {
    onWrite?.();
    Object.defineProperty(globalThis, name, { value, writable: true, enumerable: true, configurable: true });
  };
  Object.defineProperty(globalThis, name, { get: answer, set, enumerable: true, configurable: true });
}
/**
 * Calls `tell` when code looks for a global of `names` that is not there, and changes no answer: `"x" in globalThis` stays false too. So this stands
 * behind the global object, where only what it does not have itself is looked for. `staysMissing` is the one of the host.
 */
export function hearLooks(names: readonly string[], staysMissing: (name: string | symbol) => boolean, tell: (name: string) => void): void {
  const heard = new Set<string | symbol>(names);
  const isOne = heard.has.bind(heard);
  setPrototypeOf(globalThis, new Proxy(getPrototypeOf(globalThis)!, {
    has: (behind, name) => has(behind, name) || (isOne(name) && tell(name as string), false),
    get(behind, name, from) {
      if (has(behind, name)) return read(behind, name, from) as unknown;
      // Asked for every name: without it, a misspelled variable would be undefined instead of an error.
      if (!staysMissing(name) && isOne(name)) tell(name as string);
      return undefined;
    },
  }));
}
/** A look with `in` would be heard as one of the project. */
function isHere(name: string): boolean {
  const own = getOwnPropertyDescriptor(globalThis, name);
  return own !== undefined && (own.get === undefined || own.get !== answerTo(name));
}

/** Whether a browser has a global with this name, and there is none here. Not for a misspelled variable. */
export const isMissingPart = (name: string): boolean => !isHere(name) && apply(includes, BROWSER_NAMES, [name]);

/** If the error comes from a global that only a browser has. Null for every other error, also for a misspelled variable. */
export function missingBrowserPart(error: unknown): Diagnostic | null {
  if (!(error instanceof OwnReferenceError)) return null;
  // V8 writes: x is not defined. QuickJS: 'x' is not defined.
  const name = apply(exec, /^'?([\w$]+)'? is not defined$/, [error.message])?.[1];
  if (name === undefined || !isMissingPart(name)) return null;
  const by = throwerOf(error);
  const moves = typeof by !== "string" && (name === "requestAnimationFrame" || name === "cancelAnimationFrame");
  const fix = moves ? "It moves things by real time. Calculate them from the frame, for example with " + BY_FRAME + ", and frame from useCurrentFrame()." : typeof by === "string" ? "Look for an option or a version of the package that works without a browser." : "Remove the code that needs it, or pass the value in as a prop. A check such as typeof " + name + " only hides this, because the code then takes another path than in a browser. If this is a variable or a component of your own, declare or import it.";
  return problem("browserGlobal", name, "this part of the browser does not exist here" + whoUses(by), fix);
}

/** What an error that stops the bundle while it loads says, with who has called what threw it. Null if it is just an error of the project. */
export function loadProblem(error: unknown): Diagnostic | null {
  const refused = refusalOf(error);
  return refused === null ? missingBrowserPart(error) : { ...refused, message: refused.message + whoUses(throwerOf(error as Error)) };
}

/** For a host that has only the message of the error, so that gets the whole report. */
export function explainLoadError(error: unknown): void {
  const found = loadProblem(error);
  if (found !== null) Reflect.set(error as Error, "message", `${found.code}: ${found.feature}: ${found.message}${found.fix === "" ? "" : `. ${found.fix}`}`);
}
