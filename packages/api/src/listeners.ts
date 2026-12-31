// Events that never come while a video is made, and MutationObserver for an element that never changes. The functions are taken and never called.
// What Remotion does was recorded with version 4.0.550 on Linux x64 and macOS, in 60 frames with one and four tabs, for listeners that were
// added at the top of a module and in an effect.
import { refuse } from "./problem.ts";

const words = (text: string) => text.trim().split(/\s+/);
const NEVER = new Set(
  words(`
    keydown keyup keypress beforeinput input change compositionstart compositionupdate compositionend copy cut paste
    pointerdown pointerup pointermove pointercancel gotpointercapture lostpointercapture mousedown mouseup mousemove click dblclick auxclick contextmenu
    wheel touchstart touchend touchmove touchcancel dragstart drag dragend dragenter dragleave dragover drop
    scroll scrollend focus blur visibilitychange online offline storage popstate hashchange message pagehide fullscreenchange selectionchange
    mouseenter mouseleave mouseover mouseout pointerenter pointerleave pointerover pointerout
  `),
);
// The first three lines need a person, and of each kind one was recorded. Those of the fourth were recorded, except scrollend, which only
// comes after a scroll. Of the last line, Remotion sends some once for each tab on Linux, to an element that covers the corner at 0,0: a mouse
// stands there. On macOS they never come. That depends on the machine and not on the video, so here they never come.

/** They come once for each tab, before the first effect. So a listener that a component adds is never called. */
const BEFORE_COMPONENTS = new Set(words("load pageshow DOMContentLoaded readystatechange"));

/** Only for window. */
const WHY_RESIZE = "in Remotion this event comes in every frame, also if the size stays the same";
/** Only for window and document, while the modules load. */
const WHY_BEFORE = "in Remotion this event comes once for each browser tab, after the modules have loaded";
const WHY_IMAGES = "with `capture` it also hears every image that loads";
/** For an element, also <html>. A browser sends `load` to an image, and the others to window or document. */
const WHY_LOAD = "a browser sends this event to what has loaded, such as an image, and it never comes here";
const WHY_ELSEWHERE = "a browser sends this event to the window or the document, and it never comes here";
const WHY_OTHER = "this event may come in a browser, and it never does here";

export interface Listeners {
  readonly addEventListener: (type: unknown, listener?: unknown, options?: unknown) => void;
  readonly removeEventListener: () => void;
}
/** https://dom.spec.whatwg.org/#concept-flatten-options */
const captures = (options: unknown): boolean => Boolean(Object(options) === options ? (options as { capture?: unknown }).capture : options);

/**
 * The two methods of a page or an element. `report` stops the frame. `isRunning` says for window and document whether the modules
 * have loaded, and is null for an element. `hasImages` is true for document: the `load` of an image passes through it, but not through window (https://dom.spec.whatwg.org/#interface-document, "get the parent").
 */
export function quietListeners(report: (part: string, why: string) => never, isRunning: (() => boolean) | null, hasImages = false): Listeners {
  const isPage = isRunning !== null;
  const whyNot = (name: string): string => {
    if (name === "resize") return isPage && !hasImages ? WHY_RESIZE : WHY_ELSEWHERE;
    if (!BEFORE_COMPONENTS.has(name)) return WHY_OTHER;
    return isPage ? WHY_BEFORE : name === "load" ? WHY_LOAD : WHY_ELSEWHERE;
  };
  const addEventListener = (type: unknown, _listener?: unknown, options?: unknown): void => {
    const name = String(type);
    if (hasImages && name === "load" && captures(options)) report('addEventListener("load")', WHY_IMAGES);
    if (NEVER.has(name) || (BEFORE_COMPONENTS.has(name) && isRunning?.() === true)) return;
    report(`addEventListener(${JSON.stringify(name)})`, whyNot(name));
  };
  // Nothing that could be added is ever called, so nothing has to be taken away.
  const removeEventListener = (): void => {};
  // All frames share them.
  return Object.freeze({ addEventListener: Object.freeze(addEventListener), removeEventListener: Object.freeze(removeEventListener) });
}
export const LISTENER_FIX = "Remove the listener. Calculate what it does from useCurrentFrame() and useVideoConfig().";

/**
 * Only for <html>, and only for its attributes. Remotion never changes them (recorded), and a project cannot change them here. Any other
 * element may change with the frame.
 */
export function observerFor(html: object): new (changed: unknown) => object {
  const report = (feature: string, why: string) => refuse("browserGlobal", feature, why, "Remove the observer. Calculate what it does from useCurrentFrame().");
  class MutationObserver {
    constructor(changed: unknown) {
      if (typeof changed !== "function") throw new TypeError("MutationObserver needs a function");
    }
    observe(target: unknown, options: unknown): void {
      // https://dom.spec.whatwg.org/#dom-mutationobserver-observe, steps 1 to 6.
      // Only the options that the page names there are read, each one once. An option may be inherited, and `undefined` is the same as none.
      const given = Object(options) as Record<string, unknown>;
      const { attributeFilter, attributeOldValue, attributes = attributeOldValue !== undefined || attributeFilter !== undefined } = given;
      const { characterDataOldValue, characterData = characterDataOldValue !== undefined, childList, subtree } = given;
      if (!childList && !attributes && !characterData) throw new TypeError("MutationObserver.observe() needs at least one of childList, attributes and characterData");
      if (!attributes && (attributeOldValue || attributeFilter !== undefined)) throw new TypeError("MutationObserver.observe() has options for attributes, but attributes is false");
      if (!characterData && characterDataOldValue) throw new TypeError("MutationObserver.observe() has characterDataOldValue, but characterData is false");
      if (target !== html) report("MutationObserver.observe()", "only document.documentElement is certain never to change");
      if (childList || characterData || subtree) report("MutationObserver.observe()", "of document.documentElement, only its attributes are certain never to change");
    }
    disconnect(): void {}
    takeRecords(): unknown[] {
      return [];
    }
  }
  Object.freeze(MutationObserver.prototype);
  return Object.freeze(MutationObserver);
}
