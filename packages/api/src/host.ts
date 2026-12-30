// What a host such as pkg/js offers in its global bloodVideo. It is taken before any module of the project runs, and then the
// global goes away. Otherwise a project could connect something else or change the writer, and frames would change without a word.
import type { ScriptWriter } from "./wire.ts";

interface Offered {
  connect?: (project: object) => void;
  loaded?: () => void;
  onFailedLoad?: (explain: (error: unknown) => object) => void;
  SceneWriter?: typeof ScriptWriter;
  soundLength?: (asset: string) => number[];
  soundRange?: (asset: string, channel: number) => number[];
  soundSamples?: (asset: string, channel: number, start: number, count: number) => ArrayBuffer;
}
const globals = globalThis as { bloodVideo?: Offered };
const offered = globals.bloodVideo;
/** Null for a host that uses the global that index.ts sets. */
export const connect = typeof offered?.connect === "function" ? offered.connect.bind(offered) : null;
/** To be called once, when nothing of the project's loading is left. From then on, the host reports changed built-in objects. */
export const tellLoaded = typeof offered?.loaded === "function" ? offered.loaded.bind(offered) : null;
/** Takes a function that the host calls if the bundle throws while it loads. */
export const onFailedLoad = typeof offered?.onFailedLoad === "function" ? offered.onFailedLoad.bind(offered) : null;
/** Must write the same bytes as the one in wire.ts. It is faster in an interpreter. */
export const NativeWriter = offered?.SceneWriter;
/** Questions about a sound file, answered at once. An answer that cannot be given is an Error with the reason. Null for a host without them. */
export const sounds =
  typeof offered?.soundLength === "function" && typeof offered.soundRange === "function" && typeof offered.soundSamples === "function"
    ? {
        /** Samples of each channel in the file, samples a second in the file, and channels. */
        length: offered.soundLength.bind(offered),
        /** The lowest and the highest sample of a channel, at 48,000 samples a second. */
        range: offered.soundRange.bind(offered),
        /** 32-bit floats at 48,000 samples a second, not cut at 1 and -1. At most 2^20 of them, all inside the sound. */
        samples: offered.soundSamples.bind(offered),
      }
    : null;
delete globals.bloodVideo;
