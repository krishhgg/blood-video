import type { ReactNode } from "react";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "./transitions.ts";
import { cut, type CutStyles } from "./transitions-wipe.ts";

export type IrisProps = CutStyles & { width: number; height: number };

/**
 * Recorded in pictures, with version 4.0.552: only the entering scene is cut, by a circle in pixels around the middle of `width` and `height`, however
 * large the scene is. At the progress 1 it goes through the four corners, and below 0 it grows again.
 */
function Iris(props: TransitionPresentationComponentProps<IrisProps>): ReactNode {
  const { presentationDirection, presentationProgress, passedProps } = props;
  const { width, height } = passedProps;
  const radius = (Math.abs(presentationProgress) * Math.hypot(width, height)) / 2;
  return cut(props, presentationDirection === "entering" ? { clipPath: `circle(${radius}px at ${width / 2}px ${height / 2}px)` } : {});
}
/** Docs, transitions/presentations/iris. */
export function iris(props: IrisProps): TransitionPresentation<IrisProps> {
  for (const name of ["width", "height"] as const) {
    if (!Number.isFinite(props?.[name])) throw new Error(`iris() needs the ${name} of the video as a number, but got ${String(props?.[name])}`);
  }
  return { component: Iris, props };
}
