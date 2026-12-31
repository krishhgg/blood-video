// Events that never come while a video is made. The functions are taken and never called.
// What Remotion does was recorded with version 4.0.550 on Linux x64 and macOS, in 60 frames with one and four tabs, for listeners that were
// added at the top of a module and in an effect.
import { addAnimationListener, removeAnimationListener } from "./animation-events.ts";
import { addLoadListener, type Place, removeLoadListener } from "./load-events.ts";
import type { HostElement } from "./tree.ts";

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

const WHY_BEFORE = "in Remotion this event comes once for each browser tab, after the modules have loaded";
const WHY_IMAGES = "with `capture` it also hears every image that loads";
const WHY_OTHER = "this event may come in a browser, and it never does here";

export interface Listeners {
  readonly addEventListener: (type: unknown, listener?: unknown, options?: unknown) => void;
  readonly removeEventListener: (type?: unknown, listener?: unknown, options?: unknown) => void;
}
/** https://dom.spec.whatwg.org/#concept-flatten-options */
const captures = (options: unknown): boolean => Boolean(Object(options) === options ? (options as { capture?: unknown }).capture : options);

/**
 * The two methods of a page or an element. window.ts takes `resize` before this. `report` stops the frame. `isPage` is true for window and
 * document. `hasImages` is true for document: the `load` of an image passes through it, but not through window
 * (https://dom.spec.whatwg.org/#interface-document, "get the parent"). With `page`, load-events.ts takes the listeners that
 * it can call. With `node`, animation-events.ts takes those that it can check.
 */
export function quietListeners(report: (part: string, why: string) => never, isPage: () => boolean, hasImages = false, page: Place | null = null, node: HostElement | null = null): Listeners {
  const addEventListener = (type: unknown, listener?: unknown, options?: unknown): void => {
    const name = String(type);
    if (hasImages && name === "load" && captures(options)) report('addEventListener("load")', WHY_IMAGES);
    if (NEVER.has(name) || (BEFORE_COMPONENTS.has(name) && isPage())) return;
    if (page !== null && addLoadListener(page, name, listener, options)) return;
    if (node !== null && addAnimationListener(node, name, listener, options)) return;
    report(`addEventListener(${JSON.stringify(name)})`, BEFORE_COMPONENTS.has(name) ? WHY_BEFORE : WHY_OTHER);
  };
  // Nothing else that could be added is ever called, so nothing has to be taken away.
  const removeEventListener = (type?: unknown, listener?: unknown, options?: unknown): void => {
    if (page !== null) removeLoadListener(page, String(type), listener, options);
    if (node !== null) removeAnimationListener(node, String(type), listener, options);
  };
  // All frames share them.
  return Object.freeze({ addEventListener: Object.freeze(addEventListener), removeEventListener: Object.freeze(removeEventListener) });
}
export const LISTENER_FIX = "Remove the listener. Calculate what it does from useCurrentFrame() and useVideoConfig().";
