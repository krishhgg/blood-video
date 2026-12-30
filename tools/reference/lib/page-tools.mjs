// What a project gets from its writing API in a reference page, where it differs from packages/api: the composition is put into the page
// by React DOM, and a frame waits through our clock. It is loaded before the project gets the clock, so React keeps out of it.
import { createContext, createElement, useContext, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { Clock, Video } from "blood-video-api/timeline";

const { reference } = window;
const Shown = createContext(null);
const NONE = {};
let root = null;
let lastHold = 0;

// A browser usually paints new elements before a useEffect() that React runs later, but it is a race. Here their styles are always computed
// when the commit that adds them is over, with all that React does at once: useLayoutEffect() and the states that it sets. An observer is
// called just then. So a transition that useEffect() starts plays, and one from useLayoutEffect() does not.
new MutationObserver((changes) => {
  if (changes.some(({ addedNodes }) => addedNodes.length > 0)) void document.body?.offsetWidth; // Computes the styles of the whole page.
}).observe(document, { childList: true, subtree: true });

reference.hold(0, "registerRoot()"); // The project may call it late.
export function registerRoot(component) {
  if (root !== null) throw new Error("registerRoot() was called more than once.");
  root = component;
  reference.release(0);
}
export function delayRender(label = "delayRender() without a label") {
  reference.hold(++lastHold, String(label));
  return lastHold;
}
export const continueRender = (handle) => reference.release(handle);
export function cancelRender(reason) {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  reference.fail(`cancelRender(): ${error.message}`);
  throw error;
}

export function Composition({ id, component, width, height, fps, durationInFrames, defaultProps = NONE, ...more }) {
  const unknown = Object.keys(more).filter((name) => name !== "schema");
  if (unknown.length > 0 || component === undefined) throw new Error(`<Composition id="${id}">: only a component is supported, not ${unknown.join(", ") || "one without it"}`);
  const { wanted, frame, found } = useContext(Shown);
  const video = useMemo(
    () => ({ id, width, height, fps, durationInFrames, defaultProps, props: defaultProps, defaultCodec: null, defaultOutName: null, defaultVideoImageFormat: null, defaultPixelFormat: null, defaultProResProfile: null, defaultSampleRate: null }),
    [id, width, height, fps, durationInFrames, defaultProps],
  );
  // The same element every time, so only what reads the frame is rendered again, as in our renderer.
  const content = useMemo(() => createElement(component, defaultProps), [component, defaultProps]);
  found.set(id, { width, height, fps, durationInFrames });
  if (id !== wanted) return null;
  // The elements around a composition and their styles, as seen in the page of a render with Remotion 4.0.550.
  const outer = { position: "absolute", inset: 0, width: "100%", height: "100%", display: "flex", flexDirection: "column" };
  return createElement(
    "div",
    { style: { width, height, display: "flex" } },
    createElement("div", { style: outer }, createElement(Video.Provider, { value: video }, createElement(Clock.Provider, { value: { at: frame, start: 0 } }, content))),
  );
}

/** Puts frame after frame of one composition into the page. */
export function show(wanted) {
  const place = createRoot(document.getElementById("video-container"));
  const found = new Map();
  let element = null; // The same one every time, for the same reason.
  reference.compositions = () => Object.fromEntries(found);
  reference.show = (frame) => {
    element ??= createElement(root);
    place.render(createElement(Shown.Provider, { value: { wanted, frame, found } }, element));
  };
}
