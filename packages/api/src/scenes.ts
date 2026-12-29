// Components that place others in time. "Docs" is a page of https://www.remotion.dev/docs, and "recorded" is a page in test/observed-freeze.json or -series.json.
import { Children, createElement, Fragment, isValidElement, type ReactElement, type ReactNode, useContext, useMemo } from "react";
import { container, type SequenceProps } from "./components.ts";
import { Clock, frozenAt, useCurrentFrame } from "./timeline.ts";

export interface FreezeProps {
  frame: number;
  /** Docs, freeze: false switches it off. A function gets the current frame. */
  active?: boolean | ((frame: number) => boolean);
  children?: ReactNode;
}

export function Freeze({ frame, active = true, children }: FreezeProps): ReactNode {
  if (typeof frame !== "number" || !Number.isFinite(frame)) throw new TypeError(`<Freeze> needs a finite number as its "frame", but got ${String(frame)}`);
  const now = useCurrentFrame();
  const clock = useContext(Clock)!; // useCurrentFrame() has already refused a place outside a composition.
  // Recorded: a function may return anything, but a value that is neither true nor a function does not freeze.
  const stops = typeof active === "function" ? Boolean(active(now)) : active === true;
  const time = useMemo(() => (stops ? frozenAt(clock, frame) : clock), [stops, clock, frame]);
  return createElement(Clock.Provider, { value: time }, children);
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

/** Recorded: fragments and lists are looked into, but no component is. The keys stay the same when a scene before is left out. */
function scenesIn(children: ReactNode, prefix = ""): [key: string, scene: SceneElement][] {
  return Children.toArray(children).flatMap((child) => {
    if (typeof child === "string" && child.trim() === "") return [];
    if (isValidElement<{ children?: ReactNode }>(child)) {
      const key = `${prefix}${child.key}`;
      if (child.type === Fragment) return scenesIn(child.props.children, `${key}/`);
      if (child.type === SeriesSequence) return [[key, child as SceneElement]];
    }
    const { type } = isValidElement(child) ? child : { type: null };
    const what = type === null ? "text" : `<${typeof type === "string" ? type : ((type as { displayName?: string; name?: string }).displayName ?? (type as { name?: string }).name ?? "component")}>`;
    throw new Error(`A <Series> may only contain <Series.Sequence>, but has ${what}`);
  });
}

const Placed = ({ scene, from }: { scene: SeriesSequenceProps; from: number }): ReactNode => container("Series.Sequence", scene, { from });

export function Series(props: SeriesProps): ReactNode {
  const scenes = scenesIn(props.children);
  let next = 0;
  const placed = scenes.map(([key, { props: scene }], index) => {
    const { durationInFrames, offset } = scene;
    const which = `The <Series.Sequence> number ${index + 1}`;
    if (!(typeof durationInFrames === "number" && durationInFrames > 0)) throw new RangeError(`${which} needs a "durationInFrames" above 0, but got ${String(durationInFrames)}`);
    // Docs, series: only the last one may go on for ever.
    if (durationInFrames === Infinity && index < scenes.length - 1) throw new RangeError(`${which} has no end, so nothing can come after it.`);
    if (offset != null && !Number.isInteger(offset)) throw new RangeError(`${which} needs a whole number as its "offset", but got ${String(offset)}`);
    const from = next + (offset ?? 0);
    next += (offset ?? 0) + durationInFrames; // Learned from the mixed2 set: in this order, which decides the last digit of a fraction.
    return createElement(Placed, { key, scene, from });
  });
  return container("Series", props, {}, "none", placed);
}
Series.Sequence = SeriesSequence;
