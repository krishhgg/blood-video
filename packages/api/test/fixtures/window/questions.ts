// What we expect a browser to answer about `window`, written down before the first run of record.mjs.
// Rules: https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-window-object and https://webidl.spec.whatwg.org/#Replaceable
export const QUESTIONS: [code: string, answer: unknown][] = [
  ["typeof window", "object"],
  // A page that is in no frame: each of these is the window itself.
  ["window === globalThis && window.window === window && self === window && frames === window && parent === window && top === window", true],
  ["Object.prototype.toString.call(window)", "[object Window]"],
  // Names that no browser has. Packages look for some of them, such as those of motion.
  ["['MotionCheckAppearSync', 'MotionHandoffAnimation', 'MotionCancelOptimisedAnimation', 'process', 'global', 'setImmediate', 'importScripts', 'jQuery'].filter((name) => name in window || window[name] !== undefined)", []],
  // What packages ask before they decide that this is a browser. Nothing is called here.
  ["[typeof window.fetch, typeof IntersectionObserver, typeof window.requestIdleCallback, typeof window.document.createElement, !!window.Worker]", ["function", "function", "function", "function", true]],
  ["fetch === window.fetch && typeof window.requestIdleCallback.bind(window) === 'function'", true],
  // Nothing in this list is one of those.
  ["[[], {}, null, () => {}].some((value) => value instanceof NodeList || value instanceof Worker || value instanceof Event)", false],
  ["[typeof window.CSS, typeof window.localStorage]", ["object", "object"]],
  // The page is exactly as large as its window, and nothing in it is larger, as in a render. So it cannot be scrolled.
  // https://drafts.csswg.org/cssom-view/#dom-document-scrollingelement, #dom-element-scrollheight and #dom-element-clientheight, for the root.
  ["document.scrollingElement === document.documentElement", true],
  ["((page) => [page.scrollTop, page.scrollLeft, page.scrollWidth - innerWidth, page.scrollHeight - innerHeight, page.clientWidth - innerWidth, page.clientHeight - innerHeight])(document.scrollingElement)", [0, 0, 0, 0, 0, 0]],
  ["[scrollX, scrollY, pageXOffset, pageYOffset]", [0, 0, 0, 0]],
  ["((page) => { page.scrollTop = 50; scrollTo(0, 50); return [page.scrollTop, scrollY]; })(document.scrollingElement)", [0, 0]],
  // A variable of the page.
  ["(window.madeUp = 1, madeUp)", 1],
  ["(delete window.madeUp, typeof madeUp)", "undefined"],
  // Before the next two write to them.
  ["['matchMedia', 'innerWidth'].map((name) => Object.getOwnPropertyDescriptor(window, name)).map(({ value, get, set, ...more }) => [typeof value, typeof get, typeof set, more.writable ?? null, more.enumerable, more.configurable])", [["function", "undefined", "undefined", true, true, true], ["undefined", "function", "function", null, true, true]]],
  // [Replaceable]: writing makes it an ordinary property.
  ["(window.innerWidth = 5, innerWidth)", 5],
  ["(window.matchMedia = 'own', matchMedia)", "own"],
  // Read-only, in strict code. The page's script is strict.
  ["(() => { try { window.document = 1; } catch (error) { return error.name; } })()", "TypeError"],
  // Headless and without a touch screen.
  ["'ontouchstart' in window", false],
  ["'onresize' in window && window.onresize === null", true],
  // What the window is one of. https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-window-object
  ["[window instanceof Window, self instanceof Window, window instanceof EventTarget, window instanceof Object]", [true, true, true, true]],
  ["[document, {}, null, () => {}].some((value) => value instanceof Window)", false],
  ["[window.constructor === Window, window.constructor.name]", [true, "Window"]],
  // To describe a property is not to read it.
  ["(() => { let reads = 0; Object.defineProperty(window, 'lazy', { get: () => ++reads, configurable: true }); const { get, configurable } = Object.getOwnPropertyDescriptor(window, 'lazy'); return [reads, typeof get, configurable, window.lazy]; })()", [0, "function", true, 1]],
  ["['addEventListener', 'removeEventListener'].map((name) => [name in window, Object.hasOwn(window, name)])", [[true, false], [true, false]]],
  // https://html.spec.whatwg.org/multipage/canvas.html#dom-path2d-addpath takes a Path2D and nothing else.
  ["[document, {}, null, undefined, 'M0 0'].map((value) => { try { return typeof new Path2D().addPath(value); } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError", "TypeError", "TypeError"]],
  ["[typeof new Path2D().addPath(new Path2D()), new Path2D() instanceof Path2D, document instanceof Path2D]", ["undefined", true, false]],
];

/**
 * A script of the page adds a listener for each of these three events to the window and to the document. What they hear, in order, as
 * event, target, currentTarget. https://html.spec.whatwg.org/multipage/parsing.html#the-end: the last two are sent at the window only.
 */
export const LOADING = ["DOMContentLoaded", "load", "pageshow"];
export const HEARD = ["DOMContentLoaded document document", "DOMContentLoaded document window", "load document window", "pageshow document window"];
