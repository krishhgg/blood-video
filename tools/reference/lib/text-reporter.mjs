// Goes into the bundle of a project that capture-project.mjs renders. It uses Remotion's documented API only.
import { Children, cloneElement, createElement, Fragment, isValidElement, useLayoutEffect } from "react";
import { Composition, continueRender, delayRender, useCurrentFrame } from "remotion";
import { CLEAR_TEXT, noteShadowRoots, readCharacters, uncleared } from "./text-lines.mjs";

noteShadowRoots(window);

/** Holds each frame until its text stands still, and logs what `ask` says about it. It draws nothing. */
function Reporter({ ask }) {
  const frame = useCurrentFrame();
  useLayoutEffect(() => {
    let handle = delayRender(`Reading the text of frame ${frame}`);
    let last;
    let sent;
    // Logs every change at once. The last report of a frame counts, and the picture comes after it.
    const read = () => {
      const now = JSON.stringify(ask(document));
      if (now !== sent) console.log(`TEXT ${frame} ${(sent = now)}`);
      return now;
    };
    // The frame may go on when everything is loaded and two readings in a row agree.
    const look = () => {
      const isReady = document.fonts.status === "loaded" && [...document.images].every((image) => image.complete);
      const now = read();
      if (isReady && now === last && handle !== null) {
        continueRender(handle);
        handle = null;
      }
      last = now;
    };
    // Something else can hold the frame for longer and change it just before the picture. The observer reads
    // right after the change, before the browser can draw it.
    const observer = new MutationObserver(read);
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    document.addEventListener("load", read, true);
    document.fonts.addEventListener("loadingdone", read);
    const timer = setInterval(look, 10);
    return () => {
      clearInterval(timer);
      observer.disconnect();
      document.removeEventListener("load", read, true);
      document.fonts.removeEventListener("loadingdone", read);
      if (handle !== null) continueRender(handle);
    };
  }, [frame, ask]);
  return null;
}

const wrapped = new Map();
function wrap(component, ask) {
  if (typeof component !== "function") throw new Error("Only compositions with a plain component can be measured");
  if (!wrapped.has(component)) wrapped.set(component, (props) => createElement(Fragment, null, createElement(component, props), createElement(Reporter, { ask })));
  return wrapped.get(component);
}
function wrapAll(node, ask) {
  if (!isValidElement(node)) return node;
  if (node.type === Composition) return cloneElement(node, { component: wrap(node.props.component, ask) });
  return node.props.children ? cloneElement(node, undefined, ...Children.toArray(node.props.children).map((child) => wrapAll(child, ask))) : node;
}

/** The same `Root` with a reporter in every composition. It must return its compositions directly. */
export const measured = (Root) => () => wrapAll(Root(), readCharacters);

/** The same `Root` with transparent text, and a reporter that says whether all of it is. */
export function cleared(Root) {
  const style = document.createElement("style");
  style.textContent = CLEAR_TEXT;
  document.head.append(style);
  return () => wrapAll(Root(), uncleared);
}
