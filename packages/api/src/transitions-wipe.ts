import { type CSSProperties, createElement, type ReactNode } from "react";
import { AbsoluteFill } from "./components.ts";
import { refuse } from "./problem.ts";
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
const CORNERS = ["from-top-left", "from-top-right", "from-bottom-right", "from-bottom-left"];
const percent = (part: number): string => `${part * 100}%`;

/**
 * Recorded in pictures: both scenes stay at their place and are cut along one edge. It is at the progress, counted from the side that the
 * entering scene comes from. That scene is between the side and the edge, and the leaving one between the edge and the other side. This
 * holds outside of 0 and 1 too, where a scene shows what sticks out of it there. What is in a scene is in its middle.
 */
function Wipe(props: TransitionPresentationComponentProps<WipeProps>): ReactNode {
  const { presentationDirection, presentationProgress, passedProps } = props;
  const from = SIDES.indexOf(passedProps.direction ?? "from-left");
  const other = presentationDirection === "entering" ? 0 : 1;
  const sides = [0, 0, 0, 0];
  sides[from] = Math.min(other, presentationProgress);
  sides[(from + 2) % 4] = 1 - Math.max(other, presentationProgress);
  return cut(props, { justifyContent: "center", alignItems: "center", clipPath: `inset(${sides.map(percent).join(" ")})` });
}
/** Docs, transitions/presentations/wipe. */
export function wipe(props: WipeProps = {}): TransitionPresentation<WipeProps> {
  const { direction = "from-left" } = props;
  if (CORNERS.includes(direction)) refuse("apiPart", `wipe({ direction: "${direction}" })`, "a wipe from a corner is not supported yet", `Use one of the four sides: ${SIDES.join(", ")}.`);
  if (!SIDES.includes(direction)) throw new Error(`wipe() goes ${[...SIDES, ...CORNERS].join(", ")}, but not ${JSON.stringify(direction)}`);
  return { component: Wipe, props };
}
