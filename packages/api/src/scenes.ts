// Components that place others in time. "Docs" is a page of https://www.remotion.dev/docs, and "recorded" is a page in test/observed-freeze.json, -series.json or -loop.json.
import { Children, createElement, Fragment, isValidElement, type ReactElement, type ReactNode, useContext, useMemo } from "react";
import { container, type SequenceProps } from "./components.ts";
import { Clock, frozenAt, Iteration, type LoopInfo, report, type TimingProps, uncertainFrame, useCurrentFrame } from "./timeline.ts";
import { problem } from "./problem.ts";
import { sourceOf } from "./sources.ts";

export interface FreezeProps {
  frame: number;
  /** Docs, freeze: false switches it off. A function gets the current frame. */
  active?: boolean | ((frame: number) => boolean);
  children?: ReactNode;
}

export function Freeze(props: FreezeProps): ReactNode {
  const { frame, active = true, children } = props;
  if (typeof frame !== "number" || !Number.isFinite(frame)) throw new TypeError(`<Freeze> needs a finite number as its "frame", but got ${String(frame)}`);
  const now = useCurrentFrame();
  const clock = useContext(Clock)!; // useCurrentFrame() has already refused a place outside a composition.
  // Recorded: a function may return anything, but a value that is neither true nor a function does not freeze.
  const stops = typeof active === "function" ? Boolean(active(now)) : active === true;
  const time = useMemo(() => (stops ? frozenAt(clock, frame) : clock), [stops, clock, frame]);
  const inLoop = useContext(Iteration) !== null;
  return createElement(Clock.Provider, { value: time }, children, uncertainFrame("Freeze", clock, inLoop, time, inLoop, sourceOf(props)));
}

/** Docs, loop: these props, and those that a Sequence has for loading ahead in a player. */
export interface LoopProps extends Omit<SequenceProps, "from" | "loop" | "ref" | "durationInFrames"> {
  durationInFrames: number;
  times?: number;
}

export function Loop(props: LoopProps): ReactNode {
  const { durationInFrames, times = Infinity } = props;
  if (!(typeof durationInFrames === "number" && durationInFrames > 0 && Number.isFinite(durationInFrames))) throw new RangeError(`A <Loop> needs a finite "durationInFrames" above 0, but got ${String(durationInFrames)}`);
  // Recorded: 0 shows nothing, and these are errors.
  if (!(typeof times === "number" && times >= 0 && (Number.isInteger(times) || times === Infinity))) throw new RangeError(`"times" of a <Loop> must be a whole number, but got ${String(times)}`);
  if ("from" in props && props.from !== undefined) return report(problem("componentProp", "<Loop from>", "a <Loop> has no such prop", 'Put the <Loop> into a <Sequence> with this "from".', sourceOf(props)));
  return container("Loop", props, { loop: true }, "absolute-fill", times);
}
/** Docs, loop: the nearest loop around the component, or null. */
Loop.useLoop = (): LoopInfo | null => useContext(Iteration);

export interface TrackProps extends TimingProps {
  children?: ReactNode;
  width?: number;
  height?: number;
}

/** Docs, track: a row in the Studio, with the timing of a Sequence and no element of its own. */
export function Track(props: TrackProps): ReactNode {
  for (const name of ["layout", "style", "className"]) if (props[name as keyof TrackProps] !== undefined) throw new Error(`A <Track> has no element of its own, so it cannot have "${name}".`);
  return container("Track", props, {}, "none");
}

export interface SeriesProps extends SequenceProps {}
export interface SeriesSequenceProps extends Omit<SequenceProps, "from" | "loop"> {
  durationInFrames: number;
  offset?: number;
}

function SeriesSequence(_props: SeriesSequenceProps): ReactNode {
  throw new Error("A <Series.Sequence> must be directly inside a <Series>, or in a fragment or a list there.");
}
SeriesSequence.displayName = "Series.Sequence";

type SceneElement = ReactElement<SeriesSequenceProps>;

export const textOf = ({ type }: ReactElement): string => `<${typeof type === "string" ? type : ((type as { displayName?: string; name?: string }).displayName ?? (type as { name?: string }).name ?? "component")}>`;

/** Recorded: fragments and lists are looked into, but no component is. Our own choice: the keys stay the same when a part before is left out, so a scene keeps its state. */
export function partsIn(children: ReactNode, owner: string, allowed: readonly unknown[], prefix = ""): [key: string, part: ReactElement][] {
  return Children.toArray(children).flatMap((child) => {
    if (typeof child === "string" && child.trim() === "") return [];
    if (isValidElement<{ children?: ReactNode }>(child)) {
      const key = `${prefix}${child.key}`;
      if (child.type === Fragment) return partsIn(child.props.children, owner, allowed, `${key}/`);
      if (allowed.includes(child.type)) return [[key, child]];
    }
    const names = allowed.map((type) => `<${(type as { displayName: string }).displayName}>`).join(", ");
    throw new Error(`A <${owner}> may only contain ${names}, but has ${isValidElement(child) ? textOf(child) : "text"}`);
  });
}

const Placed = ({ scene, from }: { scene: SeriesSequenceProps; from: number }): ReactNode => container("Series.Sequence", scene, { from });

export function Series(props: SeriesProps): ReactNode {
  const scenes = partsIn(props.children, "Series", [SeriesSequence]) as [string, SceneElement][];
  let next = 0;
  const placed = scenes.map(([key, { props: scene }], index) => {
    const { durationInFrames, offset } = scene;
    const which = `The <Series.Sequence> number ${index + 1}`;
    if (!(typeof durationInFrames === "number" && durationInFrames > 0)) throw new RangeError(`${which} needs a "durationInFrames" above 0, but got ${String(durationInFrames)}`);
    // Docs, series: only the last one may go on for ever.
    if (durationInFrames === Infinity && index < scenes.length - 1) throw new RangeError(`${which} has no end, so nothing can come after it.`);
    if (offset != null && !Number.isInteger(offset)) throw new RangeError(`${which} needs a whole number as its "offset", but got ${String(offset)}`);
    if ("loop" in scene && (scene as SequenceProps).loop) throw new Error(`${which} cannot loop. Put a <Sequence loop> inside it.`); // Docs, series.
    const from = next + (offset ?? 0);
    next += (offset ?? 0) + durationInFrames; // Learned from the mixed2 set: in this order, which decides the last digit of a fraction.
    return createElement(Placed, { key, scene, from });
  });
  return container("Series", props, {}, "none", undefined, placed);
}
Series.Sequence = SeriesSequence;
