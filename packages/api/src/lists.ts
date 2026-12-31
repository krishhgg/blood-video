// The lists of a browser, if the time follows the video: https://webidl.spec.whatwg.org/#js-iterator and #js-iterable. All of them have the
// iterator of an array, and it is the same function. Some packages look for it while they load, and put one in where there is none.
import { exception } from "./exception.ts";
import { only } from "./environment.ts";
import { hasName, isMadeAs, madeAs } from "./kinds.ts";
import { WINDOW_ITERABLE, WINDOW_LISTS } from "./window-names.ts";

const NOT_SUPPORTED = "this part of the list is not supported";
const COPY = "Make an array of it with [...list].";
const all = Array.prototype;
const own = (value: unknown) => ({ value, writable: true, enumerable: true, configurable: true });
const tagged = (name: string) => ({ [Symbol.toStringTag]: { value: name, configurable: true } });
const names = new Set(WINDOW_LISTS.trim().split(/\s+/));
const iterable = new Set(WINDOW_ITERABLE.trim().split(/\s+/));
/** Two elements are lists too, a form and a <select>. */
export const isListClass = (name: string): boolean => names.has(name);
/** https://webidl.spec.whatwg.org/#js-iterable: only a class that is declared as iterable has them. core-js looks for each while it loads. */
const OF_ITERABLE = ["keys", "values", "entries", "forEach"];

const looked = new Map<string, object>();
/** What `X.prototype` gives for a list that does not exist here, or null if X is no list. */
export function prototypeOfList(name: string): object | null {
  if (!names.has(name)) return null;
  if (!looked.has(name)) {
    const isIterable = iterable.has(name);
    const four = isIterable ? { keys: own(all.keys), values: own(all.values), entries: own(all.entries), forEach: own(all.forEach) } : {};
    const parts = Object.create(Object.prototype, { [Symbol.iterator]: { ...own(all.values), enumerable: false }, ...four, ...tagged(name) }) as object;
    // A package that finds none of the four may put its own in. No such list exists here, so nothing else changes with it.
    const isMissing = (part: string | symbol) => !isIterable && OF_ITERABLE.includes(part as string);
    looked.set(name, only(`${name}.prototype`, parts, "this part of the browser does not exist here", COPY, (part) => (isMissing(part) ? false : undefined), isMissing));
  }
  return looked.get(name)!;
}

type ListClass = { readonly prototype: object; readonly name: string };
function listClass(name: string): ListClass {
  const made = {
    [name]: function () {
      throw new TypeError("Illegal constructor");
    },
  }[name]!;
  // https://webidl.spec.whatwg.org/#js-interface-object
  const isOrdinaryOne = made[Symbol.hasInstance];
  Object.defineProperty(made, Symbol.hasInstance, { value: (value: unknown) => isMadeAs(value, name) ?? Reflect.apply(isOrdinaryOne, made, [value]) });
  const parts = Object.create(Object.prototype, {
    constructor: { ...own(made), enumerable: false },
    [Symbol.iterator]: { ...own(all.values), enumerable: false },
    keys: own(all.keys),
    values: own(all.values),
    entries: own(all.entries),
    forEach: own(all.forEach),
    ...tagged(name),
  }) as object;
  Object.defineProperty(made, "prototype", { value: only(`${name}.prototype`, parts, NOT_SUPPORTED, COPY, (part) => hasName(name, part)), writable: false });
  return made as unknown as ListClass;
}
export const NodeList = listClass("NodeList");
export const DOMTokenList = listClass("DOMTokenList");

/** A list whose entries are read each time. `parts` are its other names. What nobody knows is reported by the prototype. */
function listOf(kind: ListClass, read: () => readonly unknown[], parts: Record<string, PropertyDescriptor>): object {
  const known = Object.create(kind.prototype, { length: { get: () => read().length }, item: { value: (at: unknown) => read()[Number(at) >>> 0] ?? null }, ...parts }) as object;
  const report = (part: string) => Reflect.get(kind.prototype, part) as unknown;
  const isPlace = (name: string | symbol): name is string => typeof name === "string" && /^(?:0|[1-9]\d*)$/.test(name);
  const list = new Proxy(known, {
    get: (target, name) => (isPlace(name) ? read()[Number(name)] : (Reflect.get(target, name) as unknown)),
    has: (target, name) => (isPlace(name) ? Number(name) < read().length : Reflect.has(target, name)),
    set: (target, name, value) => (isPlace(name) ? false : typeof name === "string" && parts[name]?.set !== undefined ? Reflect.set(target, name, value) : (report(`${String(name)} =`), false)),
    getOwnPropertyDescriptor: (_, name) => (isPlace(name) && Number(name) < read().length ? { value: read()[Number(name)], writable: false, enumerable: true, configurable: true } : undefined),
    defineProperty: (_, name) => (report(`${String(name)} =`), false),
    deleteProperty: (_, name) => (report(`delete ${String(name)}`), false),
    ownKeys: () => (report("the list of what is in it"), []),
  });
  return madeAs(list, kind.name);
}
/** It stays as it is: https://dom.spec.whatwg.org/#dom-parentnode-queryselectorall */
export const listOfNodes = (nodes: readonly object[]): object => listOf(NodeList, () => nodes, {});

const SPACE = /[\t\n\f\r ]/;
/** https://dom.spec.whatwg.org/#concept-ordered-set-parser */
const tokensOf = (text: string): string[] => [...new Set(text.split(/[\t\n\f\r ]+/).filter((one) => one !== ""))];
function token(given: unknown): string {
  const one = String(given);
  if (one === "") throw exception("The token provided must not be empty.", "SyntaxError", 12);
  if (SPACE.test(one)) throw exception(`The token provided ('${one}') contains HTML space characters, which are not valid in tokens.`, "InvalidCharacterError", 5);
  return one;
}
/** https://dom.spec.whatwg.org/#interface-domtokenlist, for the attribute `class`. */
export function classListOf(read: () => string, write: (text: string) => void): object {
  const tokens = () => tokensOf(read());
  /** An attribute that is not there stays away as long as there is nothing to write. */
  const update = (now: readonly string[]) => (now.length === 0 && read() === "" ? undefined : write(now.join(" ")));
  const need = (count: number, given: readonly unknown[], method: string) => {
    if (given.length < count) throw new TypeError(`${method}() needs ${count === 1 ? "a value" : `${count} values`}`);
  };
  const methods = {
    contains: (...given: unknown[]): boolean => (need(1, given, "contains"), tokens().includes(String(given[0]))),
    add: (...given: unknown[]): void => {
      const more = given.map(token);
      update([...new Set([...tokens(), ...more])]);
    },
    remove: (...given: unknown[]): void => {
      const gone = given.map(token);
      update(tokens().filter((one) => !gone.includes(one)));
    },
    toggle: (...given: unknown[]): boolean => {
      need(1, given, "toggle");
      const [one, force] = [token(given[0]), given[1]];
      const now = tokens();
      if (now.includes(one)) {
        if (force !== undefined && force) return true;
        update(now.filter((other) => other !== one));
        return false;
      }
      if (force !== undefined && !force) return false;
      update([...now, one]);
      return true;
    },
    replace: (...given: unknown[]): boolean => {
      need(2, given, "replace");
      // An empty one of the two is reported before one with a space.
      if (String(given[0]) === "" || String(given[1]) === "") token("");
      const [before, after] = [token(given[0]), token(given[1])];
      const now = tokens();
      if (!now.includes(before)) return false;
      // https://infra.spec.whatwg.org/#set-replace: at the first place of the two.
      update([...new Set(now.map((one) => (one === before ? after : one)))]);
      return true;
    },
    toString: read,
  };
  return listOf(DOMTokenList, tokens, { ...Object.fromEntries(Object.entries(methods).map(([name, value]) => [name, { value }])), value: { get: read, set: write } });
}
