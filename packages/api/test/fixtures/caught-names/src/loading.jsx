import { ask } from "./ask.js";
import "./index.jsx";

try {
  ask("devicePixelRatio", () => devicePixelRatio);
} catch {}
try {
  ask("navigator", () => navigator.userAgent);
} catch {}
setTimeout(() => {
  try {
    ask("screen", () => screen.width);
  } catch {}
}, 0);
