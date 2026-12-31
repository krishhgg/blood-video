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
  /** The text of all style sheets of the project, or "" if it has none. Without it, getComputedStyle() is an error. */
  styles?: string;
  /**
   * Asks the layout how large an element is, and waits. `changes` is a message with everything since the last one, or null. The numbers are
   * those of Size in sizes.ts. Throws an error with the reason if they are not certain. Only there if the host has a layout at hand.
   */
  sizes?: (changes: Uint8Array | null, node: number, fonts: string) => readonly number[];
  /**
   * The same for what is left of an element after everything around it has cut off its part: x, y, width and height of its border box after
   * all transforms, from the corner of the video. The page itself does not cut. A width of -1 means that nothing is left. 0 is an edge.
   */
  visiblePart?: (changes: Uint8Array | null, node: number, fonts: string) => readonly number[];
  /**
   * The same for `scrollWidth` and `scrollHeight` of the root element of the page: https://drafts.csswg.org/cssom-view/#dom-element-scrollwidth.
   * Whole pixels, at least the size of the composition. -1 for one that the host cannot say.
   */
  pageScroll?: (changes: Uint8Array | null, fonts: string) => readonly number[];
  /** The same for the text that a browser gives for a property of the computed style. So far only asked for "background-color" and "animation-name". */
  computed?: (changes: Uint8Array | null, node: number, fonts: string, name: string) => string;
  /** Whether a browser takes a text as one CSS rule: "taken", "refused" or "unknown". The answer depends on nothing else, so it is asked once for each text. */
  rule?: (text: string) => string;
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
export const ruleAnswer = typeof offered?.rule === "function" ? offered.rule.bind(offered) : null;
export const computed = typeof offered?.computed === "function" ? offered.computed.bind(offered) : null;
export const pageScroll = typeof offered?.pageScroll === "function" ? offered.pageScroll.bind(offered) : null;
export const sizes = typeof offered?.sizes === "function" ? offered.sizes.bind(offered) : null;
export const visiblePart = typeof offered?.visiblePart === "function" ? offered.visiblePart.bind(offered) : null;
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
const offeredStyles: unknown = offered?.styles;
export const sheetText = typeof offeredStyles === "string" ? offeredStyles : null;
delete globals.bloodVideo;
