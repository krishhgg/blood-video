// Splits the scene's cost. PART is set by build.mjs.
//   animation: only computes every card's values and strings, without React.
//   react: the full scene, but the host discards every change instead of writing it.
import { changes } from "./change-buffer.js";
import { createRoot } from "./host-config.js";
import { CARD_LAYOUTS, Scene, cardAt } from "./scene.jsx";

let frameOf;
if (PART === "animation") {
  frameOf = (frame) => CARD_LAYOUTS.forEach((layout, index) => cardAt(index, layout, frame));
} else {
  for (const name of ["create", "insert", "remove", "root", "text", "property"]) changes[name] = () => {};
  const root = createRoot();
  frameOf = (frame) => root.render(<Scene frame={frame} />);
}

bloodVideo.onFrame((frame) => {
  changes.start();
  frameOf(frame);
  return changes.finish(frame);
});
