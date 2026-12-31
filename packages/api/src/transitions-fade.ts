import type { ReactNode } from "react";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "./transitions.ts";
import { around, type ContainerStyles } from "./transitions-none.ts";

export type FadeProps = ContainerStyles & { shouldFadeOutExitingScene?: boolean };
/** Docs, transitions/presentations/fade: the new scene fades in over the old one, which stays as it is unless the project asks for more. */
function Fade(props: TransitionPresentationComponentProps<FadeProps>): ReactNode {
  const { presentationDirection, presentationProgress, passedProps } = props;
  // Recorded, looks: 1 for a scene that does not fade.
  const opacity = presentationDirection === "entering" ? presentationProgress : passedProps.shouldFadeOutExitingScene ? 1 - presentationProgress : 1;
  return around(props, { opacity });
}
export const fade = (props: FadeProps = {}): TransitionPresentation<FadeProps> => ({ component: Fade, props });
