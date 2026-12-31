// What we get wrong without a message, see "A wrong number without a message" in ../../../README.md: a listener for `resize` that counts and
// shows only some of the steps, here every second or third, one that counts and writes something else in each frame, and an effect that counts beside a listener. Plain React in a browser, without Remotion. The rows
// "EverySecond", "EveryThird", "Moves" and "EffectCounts" in ../../observed-memo.json are what this gave once in Chromium 161.0.8219.4 on Linux arm64.
// What we expected was written down before, and all of it was right. Run it like page.mjs.
import { createElement as h, memo, useEffect, useRef, useState, createContext, useContext } from "react"; import { createRoot } from "react-dom/client"; import { flushSync } from "react-dom";
const F = createContext(0); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const on = (run) => useEffect(() => { addEventListener("resize", run); return () => removeEventListener("resize", run); }, []);
let c = 0, d = 0, e = 0, k = 0; const Effects = memo(() => h("i", null, e)), Calls = memo(() => h("i", null, k));
const scenes = {
  EverySecond: () => { const f = useContext(F); const [n, set] = useState(0); on(() => { c++; set(Math.floor(c / 2)); }); return h("p", null, f + " " + n); },
  EveryThird: () => { const f = useContext(F); const [n, set] = useState(0); on(() => { if (++d % 3 === 0) set((n) => n + 1); }); return h("p", null, f + " " + n); },
  /** Writes something else in each frame, and counts beside that. */
  Moves: () => { const f = useContext(F); const now = useRef(0); now.current = f; const [n, set] = useState(0); on(() => { k++; set(now.current * 6); }); return h("p", null, f + " " + n + " ", f < 3 ? "-" : h(Calls)); },
  EffectCounts: () => { const f = useContext(F); on(() => {}); useEffect(() => { e++; }); return h("p", null, f + " ", f < 3 ? "-" : h(Effects)); },
};
const out = [];
for (const name of Object.keys(scenes)) {
  const box = document.createElement("div"), root = createRoot(box), scene = h(scenes[name]), row = [];
  for (let f = 0; f <= 6; f++) { flushSync(() => root.render(h(F.Provider, { value: f }, scene))); await wait(0); dispatchEvent(new Event("resize")); await wait(33); row.push(box.textContent); }
  root.unmount(); out.push(name + ": " + row.join(" , ")); }
document.body.innerHTML = "<pre>" + out.join("\n") + "\nreact ok</pre>";
