// What stands in for a function or class of the browser that does not exist here. Packages look for one while they load, as in
// `typeof window.fetch` or `!!document.createElement`, to find out where they are, and most never use it. A look gives what it gives in a
// browser, and every use is reported with the name.
import { isPagePart } from "./environment.ts";
import { refuse } from "./problem.ts";

const known = new Map<string, object>();
const standIns = new WeakSet<object>();
export const isStandIn = (value: unknown): boolean => standIns.has(value as object);

/** The same one each time, because `window.fetch === fetch`. */
export function missingFunction(name: string, why: string, fix: string): object {
  const before = known.get(name);
  if (before !== undefined) return before;
  const report = (use: string) => refuse("browserGlobal", use, why, fix);
  const part = (key: string | symbol) => `${name}${typeof key === "symbol" ? `[${key.description}]` : `.${key}`}`;
  // https://webidl.spec.whatwg.org/#es-interfaces: an object is one of a class only if the browser made it. What we made may be one.
  const isOne = (value: unknown): boolean => (isPagePart(value as object) || isStandIn(value) ? report(`instanceof ${name}`) : false);
  const made: object = new Proxy(function () {}, {
    get(target, key) {
      if (key === "name") return name.slice(name.lastIndexOf(".") + 1);
      // Asked by a promise that resolves with the function, and by JSON.stringify(). No function of a browser has them.
      if (key === "then" || key === "toJSON") return undefined;
      if (key === "bind") return () => made;
      if (key === "call" || key === "apply") return target[key];
      if (key === Symbol.hasInstance) return isOne;
      return report(part(key));
    },
    apply: () => report(`${name}()`),
    construct: () => report(`new ${name}()`),
    has: (_, key) => report(part(key)),
    set: (_, key) => report(`${part(key)} =`),
    defineProperty: (_, key) => report(`${part(key)} =`),
    deleteProperty: (_, key) => report(`delete ${part(key)}`),
    getOwnPropertyDescriptor: (_, key) => report(part(key)),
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
