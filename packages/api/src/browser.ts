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
const { apply, defineProperty } = Reflect;

/** Whether a browser has a global with this name, and there is none here. Not for a misspelled variable. */
export const isMissingPart = (name: string): boolean => !(name in globalThis) && apply(includes, BROWSER_NAMES, [name]);

/** null if it is no text, or throws when it is read. */
function messageOf(error: Error): string | null {
  try {
    const { message } = error;
    return typeof message === "string" ? message : null;
  } catch {
    return null;
  }
}

/** If the error comes from a global that only a browser has. Null for every other error, also for a misspelled variable. */
export function missingBrowserPart(error: unknown): Diagnostic | null {
  if (!(error instanceof OwnReferenceError)) return null;
  // V8 writes: x is not defined. QuickJS: 'x' is not defined.
  const message = messageOf(error);
  const name = message === null ? undefined : apply(exec, /^'?([\w$]+)'? is not defined$/, [message])?.[1];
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
  if (found === null) return;
  const value = `${found.code}: ${found.feature}: ${found.message}${found.fix === "" ? "" : `. ${found.fix}`}`;
  defineProperty(error as Error, "message", { __proto__: null, value, writable: true, enumerable: false, configurable: true } as PropertyDescriptor);
}
