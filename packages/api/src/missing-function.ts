// What stands in for a function or class of the browser that does not exist here. Packages look for one while they load, as in
// `typeof window.fetch` or `!!document.createElement`, to find out where they are, and most never use it. A look gives what it gives in a
// browser, and every use is reported with the name.
import { isPagePart, onlyOf } from "./environment.ts";
import { isMadeAs } from "./kinds.ts";
import { refuse } from "./problem.ts";
import { WINDOW_STATICS } from "./window-names.ts";

const statics = new Set(WINDOW_STATICS.replaceAll(".", "").trim().split(/\s+/));
/**
 * No function or class of a browser has this name itself, so there it is undefined. core-js marks its own classes with one, and looks for the
 * mark while it loads. Asked by a promise that resolves with the function, and by JSON.stringify(): `then` and `toJSON`.
 */
const isNowhere = (key: string | symbol): boolean => typeof key === "string" && /^[a-z]\w*$/.test(key) && !statics.has(key) && !(key in Function.prototype);

const known = new Map<string, object>();
const standIns = new WeakSet<object>();
export const isStandIn = (value: unknown): boolean => standIns.has(value as object);

let isElement: (value: unknown) => boolean = () => false;
let isTarget = isElement;
let isWindow = isElement;
let prototypeOf: (name: string) => object | null = () => null;
/** Elements, everything that is certainly an EventTarget, and what `X.prototype` gives for the few classes where packages look at it. Their files cannot be imported here, because they need environment.ts, which needs this. */
export function knowKinds(elements: typeof isElement, targets: typeof isElement, windows: typeof isElement, prototypes: typeof prototypeOf): void {
  prototypeOf = prototypes;
  isElement = elements;
  isTarget = targets;
  isWindow = windows;
}

const paths = new WeakSet<object>();
/** The few that can be made. */
const MAKES: Record<string, () => object> = {
  // Only a canvas can show what is in a path, and there is none. Packages try addPath() while they load.
  Path2D: () => {
    const path = onlyOf("Path2D", "Path2D", {
      addPath(other: unknown): void {
        if (!paths.has(other as object)) throw new TypeError("addPath() needs a Path2D");
      },
    }, "there is no canvas that could draw it", "Use an <svg> with a <path>.");
    paths.add(path);
    return path;
  },
};

/**
 * Whether it is certainly one of a class, or certainly not. Null if we do not know. The window is the only Window, and an EventTarget:
 * https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-window-object
 */
function isCertainlyOne(value: unknown, name: string): boolean | null {
  const known = isMadeAs(value, name);
  if (known !== null) return known;
  if (isWindow(value)) return name === "Window" || name === "EventTarget";
  if (name === "EventTarget" && isTarget(value)) return true;
  return name === "Window" ? false : name === "Path2D" ? paths.has(value as object) : null;
}

/** The same one each time, because `window.fetch === fetch`. */
export function missingFunction(name: string, why: string, fix: string): object {
  const before = known.get(name);
  if (before !== undefined) return before;
  const report = (use: string) => refuse("browserGlobal", use, why, fix);
  const part = (key: string | symbol) => `${name}${typeof key === "symbol" ? `[${key.description}]` : `.${key}`}`;
  // https://webidl.spec.whatwg.org/#es-interfaces: an object is one of a class only if the browser made it. What we made may be one.
  // An element behind a ref knows whether it is of HTML or SVG, but not the class of its tag. https://dom.spec.whatwg.org/#interface-element
  const isOne = (value: unknown): boolean =>
    isCertainlyOne(value, name) ??
    (isPagePart(value as object) || isStandIn(value) || (isElement(value) && name.endsWith("Element")) ? report(`instanceof ${name}`) : false);
  const made: object = new Proxy(function () {}, {
    get(target, key) {
      if (key === "name") return name.slice(name.lastIndexOf(".") + 1);
      if (isNowhere(key)) return undefined;
      if (key === "bind") return () => made;
      if (key === "call" || key === "apply") return target[key];
      if (key === Symbol.hasInstance) return isOne;
      if (key === "prototype") return prototypeOf(name) ?? report(part(key));
      return report(part(key));
    },
    apply: () => report(`${name}()`),
    construct: () => (Object.hasOwn(MAKES, name) ? MAKES[name]!() : report(`new ${name}()`)),
    has: (_, key) => (isNowhere(key) ? false : report(part(key))),
    set: (_, key) => report(`${part(key)} =`),
    defineProperty: (_, key) => report(`${part(key)} =`),
    deleteProperty: (_, key) => report(`delete ${part(key)}`),
    getOwnPropertyDescriptor: (_, key) => (isNowhere(key) ? undefined : report(part(key))),
    ownKeys: () => report(`the list of what is in ${name}`),
    getPrototypeOf: () => report(`Object.getPrototypeOf(${name})`),
    setPrototypeOf: () => report(`Object.setPrototypeOf() on ${name}`),
    isExtensible: () => report(`Object.isExtensible(${name})`),
    preventExtensions: () => report(`Object.freeze(), Object.seal() or Object.preventExtensions() on ${name}`),
  });
  standIns.add(made);
  known.set(name, made);
  return made;
}
