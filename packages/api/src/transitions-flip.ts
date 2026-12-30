import { refuse } from "./problem.ts";

/** Docs, transitions/presentations/flip. */
export const flip = (_props?: object): never =>
  refuse("apiPart", "flip()", "this presentation is not supported, because it turns the scenes in three dimensions", "Use another one, such as wipe() from one of the four sides, iris(), slide() or fade().");
