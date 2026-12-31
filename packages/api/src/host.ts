// What a host such as pkg/js offers in its global bloodVideo. It is taken before any module of the project runs, and then the
// global goes away. Otherwise a project could connect something else or change the writer, and frames would change without a word.
import { objectText } from "./text.ts";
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
  /**
   * "video": clocks and timers follow the video, and random numbers repeat. Without it they are errors. "asks": also errors, and
   * usesTime() is also called if the project only looks whether there are animation frames.
   */
  time?: string;
  usesTime?: () => void;
  /** What calculateMetadata() gave for this render: the `metadata` of a composition in the list. */
  metadata?: string;
  /**
   * Loads files. Takes the JSON text of a list of { url, headers } and returns that of a list of Answer in the same order. An address that
   * begins with "/public/" is a file of the project, and every other one is on the web. What is left after "/public/" is a place in that
   * folder, and never a path from the root, also in "/public//etc/passwd". The writing API
   * refuses a path that leads out of public/, also written with "%2e", "%2F", "\\" or "%5C", and resolves "." and ".." in all others. A host
   * must refuse such a path too, and must decode the address only once. It also has to look where a link in the folder leads.
   */
  fetch?: (requests: string) => string;
  /** The body with this number, as a text by the rules of browsers or as bytes. */
  body?: (body: number, asText: boolean) => string | ArrayBuffer;
}
export type Answer =
  | { status: number; statusText?: string; url: string; redirected?: boolean; headers: [name: string, value: string][]; body: number }
  /** There is no answer. The text is for people. */
  | { failed: string };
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
// Read once, because a getter could give another value the second time.
const offeredProps: unknown = offered?.inputProps;
/** Null for a host that gives the props only with a request. */
export const inputProps = offeredProps === undefined ? null : objectText(offeredProps, "bloodVideo.inputProps");
/** The one switch for it. Nothing else has a default of its own. */
export const timeFollowsVideo = offered?.time === "video";
export const looksForTime = offered?.time === "asks";
const report = typeof offered?.usesTime === "function" ? offered.usesTime.bind(offered) : null;
let reported = false;
/** Tells the host that a frame of this project can depend on the frames before it, because it asks for the time or a random number. */
export function usesTime(): void {
  if (reported) return;
  reported = true;
  report?.();
}
const offeredMetadata: unknown = offered?.metadata;
if (offeredMetadata !== undefined && typeof offeredMetadata !== "string") throw new TypeError("bloodVideo.metadata must be a text from the list of compositions");
/** Null if the host has none, because the composition has no calculateMetadata(). */
export const metadataText = offeredMetadata ?? null;
/** Null for a host that cannot load anything. */
export const fetching = typeof offered?.fetch === "function" && typeof offered.body === "function" ? { ask: offered.fetch.bind(offered), body: offered.body.bind(offered) } : null;
delete globals.bloodVideo;
