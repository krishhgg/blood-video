import { type CSSProperties, createElement, type ReactNode } from "react";
import { AbsoluteFill } from "./components.ts";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "./transitions.ts";

/** Docs, transitions/presentations/wipe and iris: the styles "of the outer element" and "of the inner element", by the direction of the scene. */
export type CutStyles = { outerEnterStyle?: CSSProperties; outerExitStyle?: CSSProperties; innerEnterStyle?: CSSProperties; innerExitStyle?: CSSProperties };

/**
 * Recorded in pictures, with version 4.0.552: the inner element is what is cut, and it is as large as the outer one. The project's styles win against
 * ours, so that a clipPath in the inner one takes the place of the cut.
 */
export function cut({ presentationDirection, passedProps, children }: TransitionPresentationComponentProps<CutStyles>, style: CSSProperties): ReactNode {
  const [outer, inner] = presentationDirection === "entering" ? [passedProps.outerEnterStyle, passedProps.innerEnterStyle] : [passedProps.outerExitStyle, passedProps.innerExitStyle];
  return createElement(AbsoluteFill, { style: { ...outer } }, createElement(AbsoluteFill, { style: { ...style, ...inner } }, children));
}

export type WipeDirection = "from-left" | "from-top-left" | "from-top" | "from-top-right" | "from-right" | "from-bottom-right" | "from-bottom" | "from-bottom-left";
export type WipeProps = CutStyles & { direction?: WipeDirection };

/** In the order of the values of inset(). */
const SIDES = ["from-top", "from-right", "from-bottom", "from-left"];
/** The corner, in parts of the width and the height. */
const CORNERS: Partial<Record<WipeDirection, [number, number]>> = { "from-top-left": [0, 0], "from-top-right": [1, 0], "from-bottom-right": [1, 1], "from-bottom-left": [0, 1] };
const percent = (part: number): string => `${part * 100}%`;

/**
 * Recorded in pictures: from a corner, a scene is cut to a triangle in a corner of its own. For the entering scene that is the corner it comes
 * from, and its two short sides are twice the progress of the width and of the height. The leaving scene has the rest, in the opposite corner.
 */
function triangle([left, top]: [number, number], entering: boolean, progress: number): string {
  const [x, y] = entering ? [left, top] : [1 - left, 1 - top];
  const size = 2 * (entering ? progress : 1 - progress);
  const points = [[x, y], [x + (x === 0 ? size : -size), y], [x, y + (y === 0 ? size : -size)]];
  return `polygon(${points.map((point) => point.map((part) => percent(part!)).join(" ")).join(", ")})`;
}

/**
 * Recorded in pictures: both scenes stay at their place and are cut along one edge. It is at the progress, counted from the side that the
 * entering scene comes from. That scene is between the side and the edge, and the leaving one between the edge and the other side. This
 * holds outside of 0 and 1 too, where a scene shows what sticks out of it there. What is in a scene is in its middle.
 */
function Wipe(props: TransitionPresentationComponentProps<WipeProps>): ReactNode {
  const { presentationDirection, presentationProgress, passedProps } = props;
  const { direction = "from-left" } = passedProps;
  const middle = { justifyContent: "center", alignItems: "center" };
  const corner = CORNERS[direction];
  if (corner) return cut(props, { ...middle, clipPath: triangle(corner, presentationDirection === "entering", presentationProgress) });
  const from = SIDES.indexOf(direction);
  const other = presentationDirection === "entering" ? 0 : 1;
  const sides = [0, 0, 0, 0];
  sides[from] = Math.min(other, presentationProgress);
  sides[(from + 2) % 4] = 1 - Math.max(other, presentationProgress);
  return cut(props, { ...middle, clipPath: `inset(${sides.map(percent).join(" ")})` });
}
/** Docs, transitions/presentations/wipe. */
export function wipe(props: WipeProps = {}): TransitionPresentation<WipeProps> {
  const { direction = "from-left" } = props;
  const directions = [...SIDES, ...Object.keys(CORNERS)];
  if (!directions.includes(direction)) throw new Error(`wipe() goes ${directions.join(", ")}, but not ${JSON.stringify(direction)}`);
  return { component: Wipe, props };
}
