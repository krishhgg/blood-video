// Components that place others in time. "Docs" is a page of https://www.remotion.dev/docs, and "recorded" is a page in test/observed-freeze.json.
import { createElement, type ReactNode, useContext, useMemo } from "react";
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
