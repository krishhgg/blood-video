// Listeners for `resize` that read what another one, or their own component, wrote after the last event. A component in memo() that comes in
// frame 1 or 2 shows it. Plain React in a browser, without Remotion. The rows with "child from" in ../../observed-memo.json are what this gave
// once in Chromium 161.0.8219.4 on Linux arm64. What we expected was written down before, and all of it was right. Run it like page.mjs.
import { createElement as h, memo, useEffect, useRef, useState, createContext, useContext } from "react"; import { createRoot } from "react-dom/client"; import { flushSync } from "react-dom";
const F = createContext(0); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const on = (run, deps = []) => useEffect(() => { addEventListener("resize", run); return () => removeEventListener("resize", run); }, deps);
const make = (from, put) => { let page = 0, scale = 0, gap = 0, size = 0;
  const Scale = memo(() => h("i", null, scale)), Gap = memo(() => h("i", null, gap)), Size = memo(() => h("i", null, size));
  const one = put(() => { scale = page / 2; }), two = put(() => { page = 6; });
  const Hook = () => { on(one); return null; };
  return {
    Chain: () => { const f = useContext(F); on(two); return h("p", null, f, h(Hook), f < from ? "-" : h(Scale)); },
    OwnState: () => { const f = useContext(F); const [w, setW] = useState(0); on(put(() => { setW(6); gap = w > 0 ? 24 : 8; }), [w]); return h("p", null, f, f < from ? "-" : h(Gap)); },
    Reads: () => { const f = useContext(F); const [w, setW] = useState(0); const ref = useRef(null); on(put(() => { size = ref.current.textContent.length; setW(600); })); return h("p", null, f, h("b", { ref, hidden: true }, w), f < from ? "-" : h(Size)); } }; };
const later = (work) => { let id; return () => { clearTimeout(id); id = setTimeout(work, 10); }; };
const text = (box) => { const p = box.firstChild.cloneNode(true); p.querySelector("b")?.remove(); return p.textContent; };
const out = [];
for (const [how, put] of [["at once", (run) => run], ["put off", later]]) for (const from of [1, 2]) for (const name of ["Chain", "OwnState", "Reads"]) {
  const box = document.createElement("div"), root = createRoot(box), scene = h(make(from, put)[name]), row = [];
  for (let f = 0; f <= 3; f++) { flushSync(() => root.render(h(F.Provider, { value: f }, scene))); await wait(0); dispatchEvent(new Event("resize")); await wait(33); row.push(text(box)); }
  root.unmount(); out.push(`${name} ${how}, child from ${from}: ${row.join(" ")}`); }
document.body.innerHTML = "<pre>" + out.join("\n") + "\nreact ok</pre>";
