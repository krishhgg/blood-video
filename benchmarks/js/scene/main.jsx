import { changes } from "./change-buffer.js";
import { createRoot } from "./host-config.js";
import { Scene } from "./scene.jsx";

const root = createRoot();

bloodVideo.onFrame((frame) => {
  changes.start();
  root.render(<Scene frame={frame} />);
  return changes.finish(frame);
});
