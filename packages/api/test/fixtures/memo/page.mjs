// What a component in memo() shows of a variable of a module that a listener for `resize` writes. Plain React in a browser, without Remotion.
// In each frame: render, effects, `resize`, then 33 ms. ../../observed-memo.json is what this gave once in Chromium 161.0.8219.4 on Linux
// arm64. What we expected was written down before, and all of it was right. From packages/api:
//   npx esbuild test/fixtures/memo/page.mjs --bundle --format=esm '--define:process.env.NODE_ENV="production"' --outfile=page.js
//   Put page.js into a <script type="module"> of an empty page, and: chrome-headless-shell --virtual-time-budget=20000 --dump-dom file:///…/page.html
import { createElement as h, memo, useEffect, createContext, useContext } from "react"; import { createRoot } from "react-dom/client"; import { flushSync } from "react-dom";
const F = createContext(0); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const make = () => { let width = 0, count = 0, last = 0, size = { width: 0 }; const two = () => { last = width; width = 6; }, obj = () => { size = { width: 6 }; }; const Last = memo(() => h("i", null, last)), Size = memo(() => h("i", null, size.width));
  const listens = (run) => useEffect(() => { addEventListener("resize", run); return () => removeEventListener("resize", run); }, []);
  const later = (work) => { let id; return () => { clearTimeout(id); id = setTimeout(work, 10); }; };
  const Width = memo(() => h("i", null, width)), Count = memo(() => h("i", null, count)); const w = later(() => { width = 6; });
  return { Alone: () => { listens(w); return h(Width); }, InParent: () => { listens(w); return h("p", null, useContext(F), h(Width)); },
    FromLater: () => { listens(w); const f = useContext(F); return h("p", null, f, f < 3 ? "-" : h(Width)); },
    LastFromOne: () => { listens(two); const f = useContext(F); return h("p", null, f, f < 1 ? "-" : h(Last)); },
    SizeFromOne: () => { listens(obj); const f = useContext(F); return h("p", null, f, f < 1 ? "-" : h(Size)); },
    CountFromLater: () => { listens(later(() => { count++; })); const f = useContext(F); return h("p", null, f, f < 3 ? "-" : h(Count)); } }; };
const out = []; 
for (const [name, first] of [["Alone", 0], ["InParent", 0], ["FromLater", 0], ["CountFromLater", 0], ["FromLater", 3], ["LastFromOne", 0], ["SizeFromOne", 0]]) {
  const box = document.createElement("div"), root = createRoot(box), scene = h(make()[name]), row = [];
  for (let f = first; f <= 6; f++) { flushSync(() => root.render(h(F.Provider, { value: f }, scene))); await wait(0); dispatchEvent(new Event("resize")); await wait(33); row.push(box.textContent); }
  root.unmount(); out.push(name + " from " + first + ": " + row.join(" ")); }
document.body.innerHTML = "<pre>" + out.join("\n") + "\nreact ok</pre>";
