// What `performance` has besides its clock, if the time follows the video. A package may mark a point in time, because nobody can read the marks:
// every way to get at one is an error. So nothing in a picture can depend on them. https://w3c.github.io/user-timing/#extensions-performance-interface
import { onlyOf } from "./environment.ts";
import { missingFunction } from "./missing-function.ts";
import { refuse } from "./problem.ts";

const NOT_HERE = "this part of the browser does not exist here";
const FIX = "Remove it, or measure outside of the render.";
const FUNCTIONS = ["getEntries", "getEntriesByName", "getEntriesByType", "setResourceTimingBufferSize", "addEventListener", "removeEventListener", "dispatchEvent", "when"];

export function openPerformance(clock: { now: () => number; timeOrigin: number }): object {
  const marks = new Set<string>();
  const entry = (kind: string) => onlyOf(kind, `the ${kind} of performance`, {}, NOT_HERE, FIX);
  const need = (given: readonly unknown[], method: string) => {
    if (given.length === 0) throw new TypeError(`performance.${method}() needs a name`);
  };
  const parts = {
    ...clock,
    mark(...given: [name?: unknown, options?: unknown]): object {
      need(given, "mark");
      if (given[1] !== undefined && given[1] !== null) refuse("browserGlobal", "performance.mark() with options", NOT_HERE, FIX);
      marks.add(String(given[0]));
      return entry("PerformanceMark");
    },
    measure(...given: [name?: unknown, start?: unknown, end?: unknown]): object {
      need(given, "measure");
      for (const place of given.slice(1)) if (place !== undefined && !(typeof place === "string" && marks.has(place))) refuse("browserGlobal", "performance.measure()", "it only knows the names of marks that are there", FIX);
      return entry("PerformanceMeasure");
    },
    clearMarks: (name?: unknown): void => (name === undefined ? marks.clear() : void marks.delete(String(name))),
    clearMeasures(): void {},
    clearResourceTimings(): void {},
    ...Object.fromEntries(FUNCTIONS.map((name) => [name, missingFunction(`performance.${name}`, NOT_HERE, FIX)])),
  };
  return onlyOf("Performance", "performance", parts, NOT_HERE, FIX);
}
