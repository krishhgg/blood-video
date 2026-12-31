// The props that the user gave to the render. The host sends them with each request.
import { refuse } from "./problem.ts";

const { parse } = JSON;
/** A JSON object. */
let given: string | null = null;
export const setInputProps = (props: string): void => void (given = props);

/** Docs, get-input-props. A new object each time, so that a frame cannot change what the next one gets. */
export function getInputProps(): Record<string, unknown> {
  if (given === null) refuse("apiPart", "getInputProps() while the project loads", "the input props come with the first frame, so they are not known yet", "Call it inside a component. The root component that registerRoot() gets is early enough for the size and length of a composition.");
  return parse(given) as Record<string, unknown>;
}
