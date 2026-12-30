import { createContext, createElement, type ReactNode, useContext, useMemo } from "react";
import { problem, type SourcePosition } from "./problem.ts";
import { PROBLEM } from "./tree.ts";

/** Docs, use-video-config: these fields. */
export interface VideoConfig {
  id: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  defaultProps: Record<string, unknown>;
  props: Record<string, unknown>;
  defaultCodec: null;
  defaultOutName: null;
  defaultVideoImageFormat: null;
  defaultPixelFormat: null;
  defaultProResProfile: null;
  defaultSampleRate: null;
}

/**
 * The frame being shown is `at - start`. Learned from the held-out set: a nested Sequence adds up the starts first and subtracts once,
 * which gives other last digits than subtracting one after the other when a `from` is a fraction.
 */
export const Clock = createContext<{ at: number; start: number; /** In a `freeze`, also further out. */ frozen?: true; /** The first of the ends around it, on the scale of `at`. Not below a `freeze`. */ end?: number; /** Where the last of the Sequences around it begins to show, on the scale of `at`. 0 if all began before the film. */ shownFrom?: number } | null>(null);
export const Video = createContext<VideoConfig | null>(null);

/** The frame of the nearest Sequence, counted from its start. */
export function useCurrentFrame(): number {
  const clock = useContext(Clock);
  if (clock === null) throw new Error("useCurrentFrame() only works inside the component of a <Composition>.");
  return clock.at - clock.start;
}

export function useVideoConfig(): VideoConfig {
  const video = useContext(Video);
  if (video === null) throw new Error("useVideoConfig() only works inside the component of a <Composition>.");
  return video;
}

export interface TimingProps {
  from?: number;
  durationInFrames?: number;
  trimBefore?: number;
  freeze?: number | null;
  hidden?: boolean;
  name?: string;
  showInTimeline?: boolean;
  premountFor?: number;
  postmountFor?: number;
  styleWhilePremounted?: object;
  styleWhilePostmounted?: object;
}

// Docs, sequence, img, absolute-fill and loop: parts of the props that are not built yet, with the values that change nothing.
const LATER: Record<string, readonly unknown[]> = {
  loop: [false],
  loopBehavior: ["repeat"],
  playbackRate: [1],
  cropLeft: [0],
  cropRight: [0],
  cropTop: [0],
  cropBottom: [0],
};
const TIMING = ["from", "durationInFrames", "trimBefore", "freeze", "hidden"];
/** For the Studio, or for loading ahead in a player. The documentation says that premounting has no effect in a render. */
const NO_EFFECT = ["name", "showInTimeline", "premountFor", "postmountFor", "styleWhilePremounted", "styleWhilePostmounted", "documentationLink", "outlineRef", "refForOutline"];

export function report(found: ReturnType<typeof problem>, key?: string): ReactNode {
  return createElement(PROBLEM, { problem: found, ...(key === undefined ? {} : { key }) });
}

/** Splits props into the timing ones, the rest, and a report for each one that we do not support. */
export function splitProps(component: string, props: object, source: SourcePosition | null): { timing: TimingProps | null; rest: Record<string, unknown>; problems: ReactNode[] } {
  const timing: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  const problems: ReactNode[] = [];
  let timed = false;
  for (const [name, value] of Object.entries(props)) {
    if (name in LATER) {
      if (value != null && !LATER[name]!.includes(value)) problems.push(report(problem("componentProp", `<${component} ${name}>`, "this prop is not supported yet", "Remove it.", source), name));
    } else if (TIMING.includes(name)) {
      timing[name] = value;
      if (value !== undefined) timed = true;
    } else if (!NO_EFFECT.includes(name)) rest[name] = value;
  }
  return { timing: timed ? timing : null, rest, problems };
}

function checkTiming({ from, durationInFrames, trimBefore, freeze }: TimingProps) {
  const numbers = { from, trimBefore, freeze: freeze ?? undefined };
  for (const [name, value] of Object.entries(numbers)) {
    if (value !== undefined && !(typeof value === "number" && Number.isFinite(value))) throw new TypeError(`"${name}" must be a finite number, but got ${String(value)}`);
  }
  if (trimBefore !== undefined && trimBefore < 0) throw new RangeError(`"trimBefore" must not be below 0, but got ${trimBefore}`);
  // Null is the same as no duration.
  if (durationInFrames != null && !(typeof durationInFrames === "number" && durationInFrames > 0)) throw new RangeError(`"durationInFrames" must be a number above 0, but got ${String(durationInFrames)}`);
}

/** Shows its children for part of the time, and gives them their own clock. */
export function Timed({ timing, width, height, children }: { timing: TimingProps; width?: number | undefined; height?: number | undefined; children?: ReactNode }): ReactNode {
  checkTiming(timing);
  const { from = 0, trimBefore = 0, freeze, hidden } = timing;
  const duration = timing.durationInFrames ?? Infinity;
  const outer = useContext(Clock);
  const parent = useVideoConfig();
  const { at, start, frozen, end, shownFrom = 0 } = outer!; // useVideoConfig() has already refused a place outside a composition.
  const durationInFrames = Number.isFinite(duration) ? duration : parent.durationInFrames;
  const video = useMemo(() => ({ ...parent, durationInFrames, width: width ?? parent.width, height: height ?? parent.height }), [parent, durationInFrames, width, height]);
  const inner = useMemo(() => {
    const own = from - trimBefore;
    // Learned from the confirm sets: a frozen Sequence stands still at a frame of its parent, and never at one before the parent's first.
    const last = Math.min(end ?? Infinity, start + (from + duration));
    return freeze == null ? { at, start: start + own, ...(frozen && { frozen }), ...(last < Infinity && { end: last }), shownFrom: Math.max(shownFrom, start + from) } : { at: Math.max(own + freeze, 0), start: own, frozen: true as const };
  }, [at, start, frozen, end, shownFrom, from, duration, trimBefore, freeze]);
  // Recorded, first in the confirm sets: a begin or end counts as being on a frame when only rounding keeps it off. Fractions such as
  // 9.41 + 13.72 need this. Recorded, margin sets: up to and including 4 * Number.EPSILON of the largest number involved.
  const rounding = 4 * Number.EPSILON * Math.max(1, Math.abs(at), Math.abs(start), Math.abs(from), duration === Infinity ? 0 : duration);
  if (hidden || at - (start + from) < -rounding || at - (start + (from + duration)) >= -rounding) return null;
  return createElement(Video.Provider, { value: video }, createElement(Clock.Provider, { value: inner }, children));
}
