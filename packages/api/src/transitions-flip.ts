import { refuse } from "./problem.ts";

/** Docs, transitions/presentations/flip. */
export const flip = (_props?: object): never =>
  refuse("apiPart", "flip()", "this presentation is not supported, because it turns the scenes in three dimensions", "Use another one, such as wipe() from a side or a corner, iris(), slide() or fade().");
