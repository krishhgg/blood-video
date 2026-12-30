// What a host such as pkg/js offers in its global bloodVideo. It is taken before any module of the project runs, and then the
// global goes away. Otherwise a project could connect something else or change the writer, and frames would change without a word.
import type { ScriptWriter } from "./wire.ts";

interface Offered {
  connect?: (project: object) => void;
  loaded?: () => void;
  onFailedLoad?: (explain: (error: unknown) => object) => void;
  SceneWriter?: typeof ScriptWriter;
  soundLength?: (asset: string) => unknown;
}
const globals = globalThis as { bloodVideo?: Offered };
const offered = globals.bloodVideo;
/** Null for a host that uses the global that index.ts sets. */
export const connect = typeof offered?.connect === "function" ? offered.connect.bind(offered) : null;
/** To be called once, when nothing of the project's loading is left. From then on, the host reports changed built-in objects. */
export const tellLoaded = typeof offered?.loaded === "function" ? offered.loaded.bind(offered) : null;
/** Takes a function that the host calls if the bundle throws while it loads. */
export const onFailedLoad = typeof offered?.onFailedLoad === "function" ? offered.onFailedLoad.bind(offered) : null;
/** Gives the samples of a sound file, of one channel, and how many it has a second. Throws an Error if it cannot. Null for a host without it. */
export const soundLength = typeof offered?.soundLength === "function" ? offered.soundLength.bind(offered) : null;
/** Must write the same bytes as the one in wire.ts. It is faster in an interpreter. */
export const NativeWriter = offered?.SceneWriter;
delete globals.bloodVideo;
