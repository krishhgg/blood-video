import { refuse } from "./problem.ts";

/** Docs, transitions/presentations/clock-wipe. */
export const clockWipe = (_props: { width: number; height: number }): never =>
  refuse("apiPart", "clockWipe()", "this presentation is not supported yet", "Use another one, such as wipe() from one of the four sides, iris(), slide() or fade().");
