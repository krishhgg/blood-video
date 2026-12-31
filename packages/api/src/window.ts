// What `window` answers. The bundler sends window.X, globalThis.X and self.X here, for each name X that "bloodVideo" in package.json lists.
// There is still no window: typeof window is "undefined", and any other part of it is BV3007.
import { isEvaluating } from "./environment.ts";
import { LISTENER_FIX, quietListeners } from "./listeners.ts";
import { refuse } from "./problem.ts";

const PARTS = quietListeners((part, why) => refuse("browserGlobal", `window.${part}`, why, LISTENER_FIX), isEvaluating);
const readOnly = ([name, value]: [string, unknown]): [string, PropertyDescriptor] => [
  name,
  { get: () => value, set: () => refuse("browserGlobal", `window.${name} =`, "a project cannot change the window here", "Keep the value in the project."), enumerable: true },
];
/** Has getters, because the bundler also sends writing here, and all frames share it. */
export const pageWindow = Object.freeze(Object.defineProperties({}, Object.fromEntries(Object.entries(PARTS).map(readOnly))));
