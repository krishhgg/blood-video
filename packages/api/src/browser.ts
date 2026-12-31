// Says which part of the browser is missing when code uses a global that only a browser has. Nothing is put in its place.
import { BROWSER_NAMES } from "./browser-names.ts";
import { throwerOf } from "./caller.ts";
import { type Diagnostic, problem, refusalOf } from "./problem.ts";

// Texts are joined with + here, for the reason in caller.ts.
const whoUses = (by: string | null | undefined) => (by === undefined ? "" : by === null ? ", and the project's own code uses it" : ', and the npm package "' + by + '" uses it');
/** In the messages for code that moves by real time. */
export const BY_FRAME = "interpolate(frame, [0, 30], [0, 1])";
/** What is said about a part that follows the scrolling of a page, or null for any other. https://drafts.csswg.org/scroll-animations-1/ */
export const notScrolled = (name: string): { why: string; fix: string } | null =>
  name === "ScrollTimeline" || name === "ViewTimeline" ? { why: "it follows the scrolling of a page, and a video does not scroll", fix: "Calculate the progress from the frame, for example with " + BY_FRAME + ", and frame from useCurrentFrame()." } : null;
const OwnReferenceError = ReferenceError;
const OwnTypeError = TypeError;
// From before the project loads, because it can replace them.
const { exec } = RegExp.prototype;
const { includes } = Array.prototype;
const { apply } = Reflect;

/** Whether a browser has a global with this name, and there is none here. Not for a misspelled variable. */
export const isMissingPart = (name: string): boolean => !(name in globalThis) && apply(includes, BROWSER_NAMES, [name]);

const absent: { feature: string; parts: readonly string[] }[] = [];
/** The code has asked for something that a browser has only in some pages, and got undefined. `parts` is what it would have had. */
export function noteAbsent(feature: string, parts: readonly string[]): void {
  absent[absent.length] = { feature, parts };
}
/** If the error may come from using what noteAbsent() was told. The message says only what is certain. */
function usesAbsentPart(error: Error): Diagnostic | null {
  // V8 writes: Cannot read properties of undefined (reading 'x'). QuickJS: cannot read property 'x' of undefined.
  const found = apply(exec, /^[Cc]annot read propert(?:y '([\w$]+)' of undefined|ies of undefined \(reading '([\w$]+)'\))$/, [error.message]);
  const part = found?.[1] ?? found?.[2];
  if (part === undefined) return null;
  for (let i = absent.length - 1; i >= 0; i--) {
    const { feature, parts } = absent[i]!;
    if (apply(includes, parts, [part])) return problem("browserGlobal", feature, "this part of the browser does not exist here. The code asked for it, and then for " + part + " of something that is undefined" + whoUses(throwerOf(error)), "Look first whether it is there, as in if (" + feature + "), or remove the code that needs it.");
  }
  return null;
}

/** If the error comes from a global that only a browser has. Null for every other error, also for a misspelled variable. */
export function missingBrowserPart(error: unknown): Diagnostic | null {
  if (error instanceof OwnTypeError) return usesAbsentPart(error);
  if (!(error instanceof OwnReferenceError)) return null;
  // V8 writes: x is not defined. QuickJS: 'x' is not defined.
  const name = apply(exec, /^'?([\w$]+)'? is not defined$/, [error.message])?.[1];
  if (name === undefined || !isMissingPart(name)) return null;
  const by = throwerOf(error);
  const scrolls = notScrolled(name);
  if (scrolls !== null) return problem("browserGlobal", name, scrolls.why + whoUses(by), scrolls.fix);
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
