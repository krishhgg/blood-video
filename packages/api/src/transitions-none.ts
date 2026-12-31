import { type CSSProperties, createElement, type ReactNode } from "react";
import { AbsoluteFill } from "./components.ts";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "./transitions.ts";

/** Docs, transitions/presentations/none, fade and slide: the style of the element around the scene that comes or goes. */
export type ContainerStyles = { enterStyle?: CSSProperties; exitStyle?: CSSProperties };

/** Recorded, looks: the project's style wins against that of the presentation. */
export const around = ({ presentationDirection, passedProps, children }: TransitionPresentationComponentProps<ContainerStyles>, style: CSSProperties = {}): ReactNode =>
  createElement(AbsoluteFill, { style: { ...style, ...(presentationDirection === "entering" ? passedProps.enterStyle : passedProps.exitStyle) } }, children);

export type NoneProps = ContainerStyles;
const None = (props: TransitionPresentationComponentProps<NoneProps>): ReactNode => around(props);
/** Docs, transitions/presentations/none. */
export const none = (props: NoneProps = {}): TransitionPresentation<NoneProps> => ({ component: None, props });
