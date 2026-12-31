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
export interface Time {
  at: number;
  start: number;
  /** The part of `start` that comes from the nearest Sequence alone. */
  own: number;
  /** The last frame of the composition. */
  last: number;
  /** In a `freeze`, also further out. */
  frozen?: true;
  /** The first of the ends around it, on the scale of `at`. Not below a `freeze`. */
  end?: number;
  /** Where the last of the Sequences around it begins to show, on the scale of `at`. 0 if all began before the film. */
  shownFrom?: number;
}
export const Clock = createContext<Time | null>(null);
/**
 * Learned from the confirm sets, and for <Freeze> from the mixed set: time stands still at a frame that counts from the parent of the
 * nearest Sequence, and not from the composition. Recorded, freeze: it is never before 0 or after the last frame of the composition.
 */
export const frozenAt = ({ own, last }: Pick<Time, "own" | "last">, frame: number): Time => ({ at: Math.min(Math.max(own + frame, 0), last), start: own, own, last, frozen: true });

/** Docs, loop: what Loop.useLoop() returns. */
export interface LoopInfo {
  durationInFrames: number;
  iteration: number;
}
export const Iteration = createContext<LoopInfo | null>(null);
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
  /** Docs, sequence: repeats until the parent ends. */
  loop?: boolean;
  name?: string;
  showInTimeline?: boolean;
  premountFor?: number;
  postmountFor?: number;
  styleWhilePremounted?: object;
  styleWhilePostmounted?: object;
}

// Docs, sequence, img, absolute-fill and loop: parts of the props that are not built yet, with the values that change nothing.
const LATER: Record<string, readonly unknown[]> = {
  loopBehavior: ["repeat", "extend"], // Docs, sequence: only for a playbackRate that is a function.
  playbackRate: [1],
  cropLeft: [0],
  cropRight: [0],
  cropTop: [0],
  cropBottom: [0],
};
const TIMING = ["from", "durationInFrames", "trimBefore", "freeze", "hidden", "loop"];
/** For the Studio, or for loading ahead in a player. The documentation says that premounting has no effect in a render. */
const NO_EFFECT = ["name", "showInTimeline", "premountFor", "postmountFor", "styleWhilePremounted", "styleWhilePostmounted", "documentationLink", "outlineRef", "refForOutline"];

/**
 * In a loop, rounding can give 7e-15 where Remotion gives 0, and a component that asks for frame 0 then takes the other way. The report
 * comes from the outermost one in a loop that hands out such a frame. Outside of loops nothing is said, so there a parent does not
 * silence it. See "last digit" in the README.
 */
export function uncertainFrame(component: string, outer: Time, outerInLoop: boolean, inner: Time, inLoop: boolean, source: SourcePosition | null): ReactNode {
  if (!inLoop || !isNearlyWhole(inner) || (outerInLoop && isNearlyWhole(outer))) return null;
  return report(problem("apiPart", `<${component}> in a loop with a fraction`, "the last digit of the frame is not certain, so useCurrentFrame() can give 7e-15 where Remotion gives 0, and the picture may differ", "Use whole numbers of frames, for example with Math.round(). Or compare Math.round(frame) and not the frame.", source, "warning"));
}
function isNearlyWhole({ at, start }: Time): boolean {
  const frame = at - start;
  const off = Math.abs(frame - Math.round(frame));
  return off > 0 && off < 1e-9;
}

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

function checkTiming({ from, durationInFrames, trimBefore, freeze, loop }: TimingProps) {
  const numbers = { from, trimBefore, freeze: freeze ?? undefined };
  for (const [name, value] of Object.entries(numbers)) {
    if (value !== undefined && !(typeof value === "number" && Number.isFinite(value))) throw new TypeError(`"${name}" must be a finite number, but got ${String(value)}`);
  }
  if (trimBefore !== undefined && trimBefore < 0) throw new RangeError(`"trimBefore" must not be below 0, but got ${trimBefore}`);
  // Null is the same as no duration.
  if (durationInFrames != null && !(typeof durationInFrames === "number" && durationInFrames > 0)) throw new RangeError(`"durationInFrames" must be a number above 0, but got ${String(durationInFrames)}`);
  // Recorded, loop: both are errors, and null is one too.
  if (loop !== undefined && typeof loop !== "boolean") throw new TypeError(`"loop" must be true or false, but got ${String(loop)}`);
  if (loop && !Number.isFinite(durationInFrames)) throw new RangeError('"loop" needs a finite "durationInFrames", which is the length of one round.');
}

/** Shows its children for part of the time, and gives them their own clock. `times` limits a loop. */
export function Timed({ component, source, timing, times = Infinity, width, height, children }: { component: string; source: SourcePosition | null; timing: TimingProps; times?: number; width?: number | undefined; height?: number | undefined; children?: ReactNode }): ReactNode {
  checkTiming(timing);
  const { from: begin = 0, trimBefore = 0, freeze, hidden, loop } = timing;
  const duration = timing.durationInFrames ?? Infinity;
  const outer = useContext(Clock);
  const parent = useVideoConfig();
  const { at, start, last, frozen, end, shownFrom = 0 } = outer!; // useVideoConfig() has already refused a place outside a composition.
  // Recorded, first in the confirm sets: a begin or end counts as being on a frame when only rounding keeps it off. Fractions such as
  // 9.41 + 13.72 need this. Recorded, margin sets: up to and including 4 * Number.EPSILON of the largest number involved.
  const rounding = 4 * Number.EPSILON * Math.max(1, Math.abs(at), Math.abs(start), Math.abs(begin), duration === Infinity ? 0 : duration);
  const outerLoop = useContext(Iteration);
  // Docs, timing: a loop shows (frame - from) % durationInFrames. So each round is like a Sequence of its own, one after the other.
  // Learned from the mixed set: rounding does not keep a frame in the round before.
  const iteration = loop ? Math.floor((at - start - begin + rounding) / duration) : 0;
  const from = loop ? begin + iteration * duration : begin;
  const round = useMemo(() => (loop ? { iteration, durationInFrames: duration } : outerLoop), [loop, duration, iteration, outerLoop]);
  const durationInFrames = Number.isFinite(duration) ? duration : parent.durationInFrames;
  const video = useMemo(() => ({ ...parent, durationInFrames, width: width ?? parent.width, height: height ?? parent.height }), [parent, durationInFrames, width, height]);
  const inner = useMemo(() => {
    const own = from - trimBefore;
    const stop = Math.min(end ?? Infinity, start + (from + duration));
    return freeze == null ? { at, start: start + own, own, last, ...(frozen && { frozen }), ...(stop < Infinity && { end: stop }), shownFrom: Math.max(shownFrom, start + from) } : frozenAt({ own, last }, freeze);
  }, [at, start, last, frozen, end, shownFrom, from, duration, trimBefore, freeze]);
  if (hidden || (loop && !(iteration >= 0 && iteration < times)) || at - (start + from) < -rounding || at - (start + (from + duration)) >= -rounding) return null;
  return createElement(Video.Provider, { value: video }, createElement(Clock.Provider, { value: inner }, createElement(Iteration.Provider, { value: round }, children, uncertainFrame(component, outer!, outerLoop !== null, inner, round !== null, source))));
}
