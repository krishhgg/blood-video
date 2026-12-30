// What `window` answers. The bundler sends window.X, globalThis.X and self.X here, for each name X that "bloodVideo" in package.json lists.
// There is still no window: typeof window is "undefined", and any other part of it is BV3007.
// The values were recorded with Remotion 4.0.550 on Linux x64 and macOS.
import { isEvaluating, only, pageSize } from "./environment.ts";
import { LISTENER_FIX, quietListeners } from "./listeners.ts";
import { readQuery } from "./media.ts";
import { addPageListener, removePageListener } from "./page-events.ts";
import { refuse } from "./problem.ts";

const quiet = quietListeners((part, why) => refuse("browserGlobal", `window.${part}`, why, LISTENER_FIX), isEvaluating);
const eventOf = (type: string, target: object, more: object = {}) => only(`the "${type}" event`, { type, target, currentTarget: target, ...more }, "this part of the event is not supported", "Read the size from useVideoConfig().");
function addEventListener(type: unknown, run: unknown, options?: unknown): void {
  if (String(type) !== "resize") return quiet.addEventListener(type);
  addPageListener(pageWindow, "resize", run, options, true, () => eventOf("resize", pageWindow));
}
const removeEventListener = (type: unknown, run: unknown, options?: unknown): void => removePageListener(pageWindow, String(type), run, options);

const QUERY_FIX = "Compare width and height from useVideoConfig().";
function matchMedia(text: unknown): object {
  const name = `window.matchMedia(${JSON.stringify(String(text))})`;
  const query = readQuery(String(text)) ?? refuse("browserGlobal", name, "this media query is not supported", QUERY_FIX);
  const matches = () => query.matches(() => pageSize(name));
  const checked = (type: unknown) => (String(type) === "change" ? "change" : refuse("browserGlobal", `${name}.addEventListener(${JSON.stringify(String(type))})`, "only the event change is supported", QUERY_FIX));
  const add = (type: unknown, run: unknown, options?: unknown): void => {
    if (checked(type) && query.mayChange) addPageListener(list, "change", run, options, false, () => eventOf("change", list, { matches: matches() }));
  };
  const remove = (type: unknown, run: unknown, options?: unknown): void => removePageListener(list, String(type), run, options);
  const parts = {
    get matches() {
      return matches();
    },
    addEventListener: add,
    removeEventListener: remove,
    addListener: (run: unknown) => add("change", run),
    removeListener: (run: unknown) => remove("change", run),
  };
  const list: object = only(name, parts, "this part of a media query is not supported", QUERY_FIX);
  return list;
}

const methods = { addEventListener, removeEventListener, matchMedia };
// All frames share them.
for (const method of Object.values(methods)) Object.freeze(method);
const PARTS: Record<string, () => unknown> = {
  innerWidth: () => pageSize("window.innerWidth").width,
  innerHeight: () => pageSize("window.innerHeight").height,
  // Recorded: the scale of the render. There is no such option here.
  devicePixelRatio: () => 1,
  addEventListener: () => methods.addEventListener,
  removeEventListener: () => methods.removeEventListener,
  matchMedia: () => methods.matchMedia,
  fetch: () => loader("fetch"),
  Headers: () => loader("Headers"),
  Response: () => loader("Response"),
};
const loader = (name: string) => (globalThis as Record<string, unknown>)[name] ?? refuse("browserGlobal", `window.${name}`, "this renderer cannot load files for a project", "Load the data before the render, and pass it in as a prop.");
const readOnly = ([name, get]: [string, () => unknown]): [string, PropertyDescriptor] => [
  name,
  { get, set: () => refuse("browserGlobal", `window.${name} =`, "a project cannot change the window here", "Keep the value in the project."), enumerable: true },
];
/** Has getters, because the bundler also sends writing here, and all frames share it. */
export const pageWindow: object = Object.freeze(Object.defineProperties({}, Object.fromEntries(Object.entries(PARTS).map(readOnly))));
