// Runs the scenes in a browser. After each frame it waits for a few of the browser's own, so that everything has been said.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { INTERSECTION } from "./intersection.mjs";
import { RESIZE } from "./resize.mjs";

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));
const out = [];
for (const [name, { scene, expected }] of Object.entries({ ...RESIZE, ...INTERSECTION })) {
  const place = document.body.appendChild(document.createElement("div"));
  const root = createRoot(place);
  const said = [];
  for (const frame of expected.keys()) {
    const now = [];
    said.push(now);
    flushSync(() => root.render(createElement(scene, { frame, say: (text) => void said.at(-1).push(text) })));
    for (let i = 0; i < 5; i++) await nextFrame();
  }
  root.unmount();
  place.remove();
  out.push([name, said]);
}
const pre = document.body.appendChild(document.createElement("pre"));
pre.id = "out";
pre.textContent = btoa(JSON.stringify({ browser: navigator.userAgent.match(/\w*Chrome\/[\d.]+/)[0], size: [innerWidth, innerHeight], out }));
