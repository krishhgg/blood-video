// The props that the user gave to the render. The host sends them with each request, and may also give them before the bundle loads.
import { inputProps } from "./host.ts";
import { refuse } from "./problem.ts";
import { objectText } from "./text.ts";

const { parse } = JSON;
/** A JSON object. */
let given = inputProps;
export const setInputProps = (props: string): void => void (given = props);
/**
 * Before a request begins. A module may have kept the props from loading. Nobody can see that, so with others the picture could be wrong
 * without a word.
 */
export function checkInputProps(props: unknown): void {
  if (typeof props === "string" && props === given) return;
  const text = objectText(props, "The props of a request");
  if (inputProps !== null && text !== inputProps) throw new Error("This request has other props than bloodVideo.inputProps. Load the bundle again for them.");
}

/** Docs, get-input-props. A new object each time, so that a frame cannot change what the next one gets. */
export function getInputProps(): Record<string, unknown> {
  if (given === null) refuse("apiPart", "getInputProps() while the project loads", "this host gives the input props only with the first request, so they are not known yet", "Call it inside a component. The root component that registerRoot() gets is early enough for the size and length of a composition.");
  return parse(given) as Record<string, unknown>;
}
