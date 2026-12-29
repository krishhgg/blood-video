// What `import … from "@remotion/transitions"` gives a project. "Docs" is a page of https://www.remotion.dev/docs/transitions, and
// "recorded" is a page or value in test/observed-looks.json, -order.json, -scenes.json, -whole.json, -overlays.json, -timings.json, -halves.json or -drawn.json.
import { type ComponentType, createContext, createElement, type ReactElement, type ReactNode, useContext, useMemo } from "react";
import { container, type SequenceProps } from "./components.ts";
import type { EasingFunction } from "./easing.ts";
import { interpolate } from "./interpolate.ts";
import { problem, refuse } from "./problem.ts";
import { partsIn, textOf } from "./scenes.ts";
import { sourceOf } from "./sources.ts";
import { measureSpring, spring, type SpringConfig } from "./spring.ts";
import { report, useCurrentFrame, useVideoConfig } from "./timeline.ts";

/** Docs, timings/custom. */
export interface TransitionTiming {
  getDurationInFrames(options: { fps: number }): number;
  getProgress(options: { frame: number; fps: number }): number;
}
export type PresentationDirection = "entering" | "exiting";
/** Docs, presentations/custom. */
export interface TransitionPresentationComponentProps<Props extends Record<string, unknown> = Record<string, unknown>> {
  presentationProgress: number;
  presentationDirection: PresentationDirection;
  presentationDurationInFrames: number;
  passedProps: Props;
  children: ReactNode;
}
export interface TransitionPresentation<Props extends Record<string, unknown> = Record<string, unknown>> {
  component: ComponentType<TransitionPresentationComponentProps<Props>>;
  props: Props;
}

// ---- Timings.

/** Docs, timings/lineartiming. Recorded: it stays at 0 before and at 1 after. */
export function linearTiming({ durationInFrames, easing }: { durationInFrames: number; easing?: EasingFunction }): TransitionTiming {
  return {
    getDurationInFrames: () => durationInFrames,
    getProgress: ({ frame }) => interpolate(frame, [0, durationInFrames], [0, 1], { ...(easing ? { easing } : {}), extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
  };
}

export interface SpringTimingConfig {
  config?: SpringConfig;
  durationInFrames?: number;
  durationRestThreshold?: number;
  reverse?: boolean;
}
/** Docs, timings/springtiming. All of it is our own spring(), so what that refuses is refused here. */
export function springTiming({ config = {}, durationInFrames, durationRestThreshold, reverse = false }: SpringTimingConfig = {}): TransitionTiming {
  const threshold = durationRestThreshold === undefined ? {} : { durationRestThreshold };
  /** A transition always needs the length of its spring, and there is none for one that swings. See spring.ts. */
  const check = () => {
    const { damping = 10, mass = 1, stiffness = 100 } = config;
    if (damping > 0 && damping < 2 * Math.sqrt(mass * stiffness)) {
      const what = config.damping === undefined ? 'springTiming() without a "damping"' : `springTiming() with a damping of ${damping}`;
      refuse("apiPart", what, "this spring swings past its end, and how long such a spring takes has not been worked out yet", "Set a higher damping, for example springTiming({ config: { damping: 200 } }), or use linearTiming().");
    }
  };
  return {
    getDurationInFrames({ fps }) {
      check();
      // Recorded, timings: 0 is the same as no duration here.
      return durationInFrames || measureSpring({ fps, config, ...(durationRestThreshold === undefined ? {} : { threshold: durationRestThreshold }) });
    },
    getProgress({ frame, fps }) {
      check();
      const at = spring({ frame, fps, config, ...threshold, ...(durationInFrames === undefined ? {} : { durationInFrames }), reverse });
      // Recorded, timings: a reversed timing also goes from 0 to 1, along the reversed curve. A reversed spring() goes from 1 to 0.
      return reverse ? 1 - at : at;
    },
  };
}

// ---- The progress, for a scene that draws its transition itself.

export interface TransitionState {
  entering: number;
  exiting: number;
  isInTransitionSeries: boolean;
}
/** Docs, use-transition-progress. */
const OUTSIDE: TransitionState = Object.freeze({ entering: 1, exiting: 0, isInTransitionSeries: false });
const Progress = createContext(OUTSIDE);
export const useTransitionProgress = (): TransitionState => useContext(Progress);

// ---- The series.

export interface TransitionSeriesProps extends SequenceProps {}
export interface TransitionSeriesSequenceProps extends Omit<SequenceProps, "from" | "loop"> {
  durationInFrames: number;
  offset?: number;
}
export interface TransitionSeriesTransitionProps {
  timing: TransitionTiming;
  presentation?: TransitionPresentation<any>;
  motionBlur?: object;
}
export interface TransitionSeriesOverlayProps extends Pick<SequenceProps, "hidden" | "premountFor" | "postmountFor" | "styleWhilePremounted" | "styleWhilePostmounted" | "children"> {
  durationInFrames: number;
  offset?: number;
}

/** Recorded, order: alone, a scene shows what is in it, and the others show nothing. */
const Scene = ({ children }: TransitionSeriesSequenceProps): ReactNode => children;
const Transition = (_props: TransitionSeriesTransitionProps): ReactNode => null;
const Overlay = (_props: TransitionSeriesOverlayProps): ReactNode => null;
Scene.displayName = "TransitionSeries.Sequence";
Transition.displayName = "TransitionSeries.Transition";
Overlay.displayName = "TransitionSeries.Overlay";

interface PlacedProps {
  scene: TransitionSeriesSequenceProps;
  from: number;
  /** The transitions beside it. */
  before: TransitionSeriesTransitionProps | null;
  after: TransitionSeriesTransitionProps | null;
}

const lengthOf = ({ timing }: TransitionSeriesTransitionProps, fps: number): number => {
  if (typeof timing?.getDurationInFrames !== "function") throw new TypeError('A <TransitionSeries.Transition> needs a "timing", such as linearTiming({ durationInFrames: 30 })');
  const length = timing.getDurationInFrames({ fps });
  if (typeof length !== "number" || Number.isNaN(length)) throw new TypeError(`The timing of a <TransitionSeries.Transition> must have a length in frames, but it is ${String(length)}`);
  return length;
};

function present({ timing, presentation }: TransitionSeriesTransitionProps, direction: PresentationDirection, progress: number, fps: number, children: ReactNode): ReactNode {
  if (presentation === undefined) return children; // Reported in place().
  return createElement(presentation.component as ComponentType<TransitionPresentationComponentProps>, { presentationProgress: progress, presentationDirection: direction, presentationDurationInFrames: timing.getDurationInFrames({ fps }), passedProps: presentation.props, children });
}

/**
 * Recorded, looks and scenes: a presentation is around its scene in every frame, also outside of the transition. Its progress counts from
 * the start or the end of the scene, whatever `trimBefore` and `freeze` do to the scene's own clock, and nothing limits it to 0 to 1.
 * Recorded, order: a timing that cannot give a progress is an error also while the scene is not there.
 */
function Placed({ scene, from, before, after }: PlacedProps): ReactNode {
  const frame = useCurrentFrame() - from;
  const { fps } = useVideoConfig();
  // Recorded, whole: what the scene has no transition for comes from the series around this one.
  const outer = useTransitionProgress();
  const entering = before === null ? outer.entering : before.timing.getProgress({ frame, fps });
  const exiting = after === null ? outer.exiting : after.timing.getProgress({ frame: frame - scene.durationInFrames + after.timing.getDurationInFrames({ fps }), fps });
  // Recorded, order: a scene without a transition is not in a series.
  const alone = before === null && after === null;
  const state = useMemo(() => (alone ? outer : { entering, exiting, isInTransitionSeries: true }), [alone, outer, entering, exiting]);
  let content = scene.children;
  // Recorded, order: the one for the scene that leaves is outside.
  if (before !== null) content = present(before, "entering", entering, fps, content);
  if (after !== null) content = present(after, "exiting", exiting, fps, content);
  return container("TransitionSeries.Sequence", scene, { from }, "absolute-fill", undefined, createElement(Progress.Provider, { value: state }, content));
}

/** Recorded, scenes and overlays: whole, or left out. */
function offsetOf(which: string, offset: number | null | undefined): number {
  if (offset != null && !Number.isInteger(offset)) throw new RangeError(`${which} needs a whole number as its "offset", but got ${String(offset)}`);
  return offset ?? 0;
}

type Part = [key: string, part: ReactElement];
const isScene = (part: Part | undefined): part is [string, ReactElement<TransitionSeriesSequenceProps>] => part?.[1].type === Scene;
const isTransition = (part: Part | undefined): part is [string, ReactElement<TransitionSeriesTransitionProps>] => part?.[1].type === Transition;

/** The scenes in their places, and then the overlays, which are above all scenes. */
function place(children: ReactNode, fps: number): ReactNode[] {
  const parts: Part[] = partsIn(children, "TransitionSeries", [Scene, Transition, Overlay]);
  const scenes: ReactNode[] = [];
  const overlays: ReactNode[] = [];
  const problems: ReactNode[] = [];
  let next = 0; // Where a scene would begin that follows without a transition.
  parts.forEach((part, index) => {
    const [before, after] = [parts[index - 1], parts[index + 1]];
    const [key, element] = part;
    if (isScene(part)) {
      const { props: scene } = part[1];
      const { durationInFrames, offset } = scene;
      const which = `The <TransitionSeries.Sequence> number ${scenes.length + 1}`;
      if (!(typeof durationInFrames === "number" && durationInFrames > 0 && Number.isFinite(durationInFrames))) throw new RangeError(`${which} needs a finite "durationInFrames" above 0, but got ${String(durationInFrames)}`);
      if ((scene as SequenceProps).loop) throw new Error(`${which} cannot loop. Put a <Sequence loop> inside it.`);
      const [enters, leaves] = [isTransition(before) ? before[1].props : null, isTransition(after) ? after[1].props : null];
      for (const transition of [enters, leaves]) {
        // Docs, "Rules".
        const length = transition ? lengthOf(transition, fps) : 0;
        if (length > durationInFrames) throw new RangeError(`${which} has ${durationInFrames} frames, but the transition beside it has ${length}. A transition must not be longer than its scenes.`);
      }
      // Recorded, scenes: no scene begins before the series does.
      const from = Math.max(0, next - (enters ? lengthOf(enters, fps) : 0) + offsetOf(which, offset));
      scenes.push(createElement(Placed, { key, scene, from, before: enters, after: leaves }));
      next = from + durationInFrames;
      return;
    }
    // Docs, "Rules": there is one place between two scenes, for either of the two.
    if (after !== undefined && !isScene(after)) throw new Error(`Between two scenes of a <TransitionSeries> there can be one transition or one overlay, but not a ${textOf(element)} and a ${textOf(after[1])}.`);
    if (isTransition(part)) {
      const { motionBlur, presentation } = part[1].props;
      // Docs, transitionseries: it would be slide().
      if (presentation === undefined) problems.push(report(problem("componentProp", '<TransitionSeries.Transition> without a "presentation"', "that is a slide(), which is not supported yet", "Give it a presentation, for example none() or fade().", sourceOf(element.props as object)), `${key} presentation`));
      if (motionBlur != null) problems.push(report(problem("componentProp", "<TransitionSeries.Transition motionBlur>", "it needs drawing with WebGL, which is not supported", "Remove it.", sourceOf(element.props as object)), key));
      return;
    }
    const overlay = element.props as TransitionSeriesOverlayProps;
    const { durationInFrames, offset } = overlay;
    if (!(Number.isInteger(durationInFrames) && durationInFrames > 0)) throw new RangeError(`A <TransitionSeries.Overlay> needs a whole "durationInFrames" above 0, but got ${String(durationInFrames)}`);
    const moved = offsetOf("A <TransitionSeries.Overlay>", offset);
    const half = durationInFrames / 2;
    const [previous, following] = [isScene(before) ? before[1].props.durationInFrames : 0, isScene(after) ? after[1].props.durationInFrames : Infinity];
    // Docs: "must not extend before frame 0 or beyond the duration of the adjacent sequences".
    // Recorded, drawn and halves: of an odd length, the exact half must fit.
    if (half - moved > previous || half + moved > following) throw new RangeError(`A <TransitionSeries.Overlay> of ${durationInFrames} frames does not fit between the scenes beside it.`);
    // Docs: half of it is before the cut. Recorded, overlays: of an odd length, the smaller half.
    overlays.push(createElement(PlacedOverlay, { key, overlay, from: next - Math.floor(half) + moved }));
  });
  return [...scenes, ...overlays, ...problems];
}

/** Recorded, overlays: only these props have an effect. */
const PlacedOverlay = ({ overlay, from }: { overlay: TransitionSeriesOverlayProps; from: number }): ReactNode =>
  container("TransitionSeries.Overlay", { children: overlay.children, durationInFrames: overlay.durationInFrames, ...(overlay.hidden === undefined ? {} : { hidden: overlay.hidden }) }, { from });

/** Recorded, drawn: a mistake in a series is an error only while the series is visible, so this is inside of it. */
const Places = ({ children }: { children?: ReactNode }): ReactNode => place(children, useVideoConfig().fps);

/** Docs, transitionseries. A transition lets the two scenes beside it overlap, so everything after it comes earlier. */
export function TransitionSeries(props: TransitionSeriesProps): ReactNode {
  return container("TransitionSeries", props, {}, "absolute-fill", undefined, createElement(Places, null, props.children));
}
TransitionSeries.Sequence = Scene;
TransitionSeries.Transition = Transition;
TransitionSeries.Overlay = Overlay;

