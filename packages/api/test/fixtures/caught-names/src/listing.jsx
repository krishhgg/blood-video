import { Composition, registerRoot } from "remotion";
import { ask } from "./ask.js";

let known;
/** Asks once, which can be while the compositions are listed. */
registerRoot(() => {
  try {
    known ??= ask("history", () => history.length);
  } catch {
    known = "caught";
  }
  return <Composition id="Listed" component={() => known} width={6} height={4} fps={30} durationInFrames={24} />;
});
