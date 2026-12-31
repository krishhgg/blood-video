// What `window` answers. The bundler sends window.X, globalThis.X and self.X here, for each name X that "bloodVideo" in package.json lists.
// If frames can come in any order, there is still no window: typeof window is "undefined", and any other part of it is BV3007. If the time
// follows the video, there is one, for the project and for packages, because a browser has one for both. See the end of this file.
// The values were recorded with Remotion 4.0.550 on Linux x64 and macOS.
import { openBody } from "./body.ts";
import { addToDocument, isEvaluating, only, onlyOf, pageSize, videoTime } from "./environment.ts";
import { AbortController, AbortSignal } from "./abort.ts";
import { prototypeOfElements } from "./element-kinds.ts";
import { DOMException } from "./exception.ts";
import { madeAs } from "./kinds.ts";
import { MessageChannel, MessagePort } from "./message-channel.ts";
import { TextTrackCue, VTTCue } from "./cue.ts";
import { OffscreenCanvas } from "./offscreen-canvas.ts";
import { getComputedStyle } from "./computed-style.ts";
import { elementById, elementOf, MAKE, makeElement, makeElementNS, searchesOf } from "./element.ts";
import { IntersectionObserver } from "./intersection-observer.ts";
import { DOMTokenList, NodeList, prototypeOfList } from "./lists.ts";
import { readyState } from "./load-events.ts";
import { LISTENER_FIX, quietListeners } from "./listeners.ts";
import { readQuery } from "./media.ts";
import { isStandIn, knowKinds, missingFunction } from "./missing-function.ts";
import { openNavigator } from "./navigator.ts";
import { addPageListener, removePageListener } from "./page-events.ts";
import { refuse } from "./problem.ts";
import { ResizeObserver } from "./resize-observer.ts";
import { URL, URLSearchParams } from "./url.ts";
import { WINDOW_ATTRIBUTES, WINDOW_FUNCTIONS, WINDOW_INHERITED, WINDOW_READ_ONLY, WINDOW_VALUES } from "./window-names.ts";

const quiet = quietListeners((part, why) => refuse("browserGlobal", `window.${part}`, why, LISTENER_FIX), isEvaluating, false, videoTime === null ? null : "window");
const eventOf = (type: string, target: object, more: object = {}) => only(`the "${type}" event`, { type, target, currentTarget: target, ...more }, "this part of the event is not supported", "Read the size from useVideoConfig().");
function addEventListener(type: unknown, run: unknown, options?: unknown): void {
  if (String(type) !== "resize") return quiet.addEventListener(type, run, options);
  addPageListener(pageWindow, "resize", run, options, true, () => eventOf("resize", pageWindow));
}
const removeEventListener = (type: unknown, run: unknown, options?: unknown): void => {
  quiet.removeEventListener(type, run, options);
  removePageListener(pageWindow, String(type), run, options);
};

const QUERY_FIX = "Compare width and height from useVideoConfig().";
function matchMedia(text: unknown): object {
  const name = `window.matchMedia(${JSON.stringify(String(text))})`;
  const query = readQuery(String(text)) ?? refuse("browserGlobal", name, "this media query is not supported", QUERY_FIX);
  const matches = () => query.matches(() => pageSize(name));
  const checked = (type: unknown) => (String(type) === "change" ? "change" : refuse("browserGlobal", `${name}.addEventListener(${JSON.stringify(String(type))})`, "only the event change is supported", QUERY_FIX));
  const add = (type: unknown, run: unknown, options?: unknown): void => {
    if (checked(type) && query.mayChange) addPageListener(list, "change", run, options, false, () => eventOf("change", list, { matches: matches() }));
  };
  const remove = (type: unknown, run: unknown, options?: unknown): void => removePageListener(list, String(type), run, options);
  const parts = {
    get matches() {
      return matches();
    },
    addEventListener: add,
    removeEventListener: remove,
    addListener: (run: unknown) => add("change", run),
    removeListener: (run: unknown) => remove("change", run),
  };
  const list: object = onlyOf("MediaQueryList", name, parts, "this part of a media query is not supported", QUERY_FIX);
  return list;
}

const methods = { addEventListener, removeEventListener, matchMedia };
// All frames share them.
for (const method of Object.values(methods)) Object.freeze(method);
const PARTS: Record<string, () => unknown> = {
  innerWidth: () => pageSize("window.innerWidth").width,
  innerHeight: () => pageSize("window.innerHeight").height,
  // Recorded: the scale of the render. There is no such option here.
  devicePixelRatio: () => 1,
  addEventListener: () => methods.addEventListener,
  removeEventListener: () => methods.removeEventListener,
  matchMedia: () => methods.matchMedia,
};
const readOnly = ([name, get]: [string, () => unknown]): [string, PropertyDescriptor] => [
  name,
  { get, set: () => refuse("browserGlobal", `window.${name} =`, "a project cannot change the window here", "Keep the value in the project."), enumerable: true },
];
const FIXED_PARTS: object = Object.freeze(Object.defineProperties({}, Object.fromEntries(Object.entries(PARTS).map(readOnly))));

// ---- The window, if the time follows the video. Every frame comes after the one before, so what a project writes to it can stay.

const NOT_HERE = "this part of the browser does not exist here";
const PASS_IN = "Pass the value in as a prop, or look for an option of the package that works without a browser.";
const FIRST_NAME = "Object";
function openWindow(): object {
  addToDocument({ getElementById: elementById, [MAKE]: makeElement, [`${MAKE}NS`]: makeElementNS, all: undefined, ...searchesOf(null, (part, why, fix) => refuse("browserGlobal", `document.${part}`, why, fix)) });
  addToDocument({
    get readyState() {
      return readyState();
    },
  });
  openBody();
  // https://dom.spec.whatwg.org/#interface-node, https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-window-object
  const isElement = (value: unknown) => elementOf(value) !== null;
  knowKinds(isElement, (value) => isElement(value) || AbortSignal.isSignal(value) || MessagePort.isPort(value) || TextTrackCue.isCue(value), (value) => value === page || value === globalThis, (name) => prototypeOfElements(name) ?? prototypeOfList(name));
  const names = (list: string) => new Set(list.trim().split(/\s+/));
  const [values, attributes, readOnly] = [names(WINDOW_VALUES), names(WINDOW_ATTRIBUTES), names(WINDOW_READ_ONLY)];
  /** A browser has it, and here it is neither ours nor the project's. */
  const isMissing = (name: string | symbol): name is string => typeof name === "string" && !Reflect.has(globalThis, name) && (values.has(name) || attributes.has(name) || readOnly.has(name));
  const report = (name: string, why = NOT_HERE, fix = PASS_IN) => refuse("browserGlobal", `window.${name}`, why, fix);

  // What the engine has and no browser. What comes later is from the project. A proxy may not leave out what cannot be deleted, which is
  // NaN, Infinity and undefined, and a browser lists them too.
  const recorded = new Set([...names(WINDOW_FUNCTIONS), ...values, ...attributes, ...readOnly]);
  const strange = new Set(Reflect.ownKeys(globalThis).filter((name) => typeof name === "string" && !recorded.has(name) && Reflect.getOwnPropertyDescriptor(globalThis, name)?.configurable === true));
  const inherited = names(WINDOW_INHERITED);
  let isListed = false;

  // As in a browser, the parts are also there without `window.`, and writing puts an ordinary property in their place:
  // https://webidl.spec.whatwg.org/#Replaceable for the sizes, and the methods are writable.
  const made: Record<string, object> = { getComputedStyle, AbortController, AbortSignal, OffscreenCanvas, TextTrackCue, VTTCue, NodeList, DOMTokenList, MessageChannel, MessagePort, ResizeObserver, IntersectionObserver, URL, URLSearchParams, ...(DOMException === undefined || Reflect.has(globalThis, "DOMException") ? {} : { DOMException }) };
  for (const one of [AbortSignal, MessagePort, TextTrackCue]) madeAs(one.prototype, "EventTarget");
  madeAs(VTTCue.prototype, "TextTrackCue");
  // The bundler gives some of them another name in the script, and a project can read the name.
  for (const [name, one] of Object.entries(made)) Object.defineProperty(one, "name", { value: name, configurable: true });
  const ours = new Map([...Object.entries(PARTS), ...Object.entries(made).map(([name, one]) => [name, () => one] as [string, () => unknown])]);
  ours.set("webkitURL", () => URL); // https://url.spec.whatwg.org/#url-class
  const { MutationObserver } = globalThis as unknown as { MutationObserver: object };
  ours.set("WebKitMutationObserver", () => MutationObserver); // https://dom.spec.whatwg.org/#interface-mutationobserver
  // Nobody scrolls the page.
  for (const name of ["scrollX", "scrollY", "pageXOffset", "pageYOffset"]) ours.set(name, () => 0);
  for (const name of names(WINDOW_FUNCTIONS)) if (!ours.has(name) && !Reflect.has(globalThis, name)) ours.set(name, () => missingFunction(name, NOT_HERE, PASS_IN));
  for (const [name, get] of ours) {
    const set = (value: unknown): void => void Object.defineProperty(globalThis, name, { value, writable: true, enumerable: true, configurable: true });
    Object.defineProperty(globalThis, name, { get, set, enumerable: true, configurable: true });
  }

  const navigator = openNavigator();
  // Only read, as in a browser.
  Object.defineProperty(globalThis, "navigator", { get: () => navigator, enumerable: true, configurable: true });
  // It fits what `navigator` has.
  Object.defineProperty(globalThis, "isSecureContext", { get: () => false, enumerable: true, configurable: true });

  const page: object = new Proxy(globalThis, {
    get(target, name) {
      // The page is in no frame. https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-parent
      if (name === "frames" || name === "parent" || name === "top") return page;
      if (name === Symbol.toStringTag) return "Window";
      if (name === "constructor" && !Object.hasOwn(target, name)) return missingFunction("Window", NOT_HERE, PASS_IN);
      return isMissing(name) ? report(name) : (Reflect.get(target, name) as unknown);
    },
    // Code that asks takes the way that it takes in a browser. If it then uses the part, that is reported.
    has: (target, name) => Reflect.has(target, name) || isMissing(name),
    set(target, name, value) {
      if (typeof name === "string" && readOnly.has(name)) return false; // As in a browser: a TypeError in strict code, and nothing in other code.
      if (isMissing(name) && attributes.has(name)) report(`${name} =`, "a browser would do something with this value, and nothing would happen here", "Remove it.");
      return Reflect.set(target, name, value);
    },
    // Our methods are behind getters, which a browser does not have there. A getter of the project is not called.
    getOwnPropertyDescriptor(target, name) {
      // Object.keys() and the like ask for the first name right after the list. What they would give is not known here.
      if (isListed && name === FIRST_NAME) refuse("browserGlobal", "the list of what is in window", "it would differ from that of a browser", PASS_IN);
      isListed = false;
      if (isMissing(name)) return report(name);
      const found = Reflect.getOwnPropertyDescriptor(target, name);
      if (typeof name !== "string") return found;
      const get = ours.get(name);
      if (get === undefined || found?.get !== get) return found;
      if (Object.hasOwn(PARTS, name) && !Object.hasOwn(methods, name)) return found; // The sizes have getters there too.
      const value = get();
      if (isStandIn(value)) return report(name);
      // Some come from EventTarget: https://dom.spec.whatwg.org/#interface-eventtarget
      // A class is not in Object.keys(): https://webidl.spec.whatwg.org/#define-the-global-property-references
      return inherited.has(name) ? undefined : { value, writable: true, enumerable: !/^[A-Z]/.test(name), configurable: true };
    },
    // For Object.getOwnPropertyNames(). Their order is not that of a browser.
    ownKeys(target) {
      isListed = true;
      const all = new Set<string | symbol>([FIRST_NAME, ...recorded, ...Reflect.ownKeys(target)]);
      return [...all].filter((name) => !strange.has(name as string) && !inherited.has(name as string));
    },
    setPrototypeOf: () => refuse("browserGlobal", "Object.setPrototypeOf() on window", "a project cannot change the window like this", "Remove it."),
    preventExtensions: () => refuse("browserGlobal", "Object.freeze(), Object.seal() or Object.preventExtensions() on window", "a project cannot change the window like this", "Remove it."),
  });
  // https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-document-defaultview
  addToDocument({ defaultView: page });
  Object.defineProperty(globalThis, "window", { value: page, enumerable: true, configurable: true });
  Object.defineProperty(globalThis, "self", { value: page, writable: true, enumerable: true, configurable: true });
  return page;
}
/** Has getters, because the bundler also sends writing here. If frames can come in any order, they all share it, so it does not change. */
export const pageWindow: object = videoTime === null ? FIXED_PARTS : openWindow();
