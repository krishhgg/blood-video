// What a host such as pkg/js offers in its global bloodVideo. It is taken before any module of the project runs, and then the
// global goes away. Otherwise a project could connect something else or change the writer, and frames would change without a word.
import type { ScriptWriter } from "./wire.ts";

interface Offered {
  connect?: (project: object) => void;
  loaded?: () => void;
  onFailedLoad?: (explain: (error: unknown) => object) => void;
  /** `more` is true if there were too many names for the list. */
  takeUndefinedNames?: () => string[] & { more?: boolean };
  SceneWriter?: typeof ScriptWriter;
  /** The JSON text of an object: the props that the user gave to the render. They stay the same as long as this bundle runs. */
  inputProps?: string;
}
const globals = globalThis as { bloodVideo?: Offered };
const offered = globals.bloodVideo;
/** Null for a host that uses the global that index.ts sets. */
export const connect = typeof offered?.connect === "function" ? offered.connect.bind(offered) : null;
/** To be called once, when nothing of the project's loading is left. From then on, the host reports changed built-in objects. */
export const tellLoaded = typeof offered?.loaded === "function" ? offered.loaded.bind(offered) : null;
/** Takes a function that the host calls if the bundle throws while it loads. */
export const onFailedLoad = typeof offered?.onFailedLoad === "function" ? offered.onFailedLoad.bind(offered) : null;
/** The names for which "x is not defined" was thrown since the last call, caught or not. Null for a host that does not know them. */
export const takeUndefinedNames = typeof offered?.takeUndefinedNames === "function" ? offered.takeUndefinedNames.bind(offered) : null;
/** Must write the same bytes as the one in wire.ts. It is faster in an interpreter. */
export const NativeWriter = offered?.SceneWriter;
/** Null for a host that gives the props only with a request. */
export const inputProps = offered?.inputProps === undefined ? null : objectText(offered.inputProps);
delete globals.bloodVideo;

/** The text in the form that JSON.stringify gives, so that two can be compared. */
function objectText(text: unknown): string {
  const value: unknown = typeof text === "string" ? JSON.parse(text) : null;
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new TypeError("bloodVideo.inputProps must be the JSON text of an object");
  return JSON.stringify(value);
}
