// Which class of a browser an object of the page is of. Our objects are not made by such a class, so each one is noted here with the name of
// its class. Then `instanceof` and `in` can give what a browser gives. The names were recorded: test/fixtures/kinds/record-page.mjs.
import { KIND_NAMES } from "./kind-names.ts";
import { parentOfClass } from "./tag-classes.ts";

const kinds = new WeakMap<object, string>();
/** Notes the class of an object, and gives the object back. Also for the prototype of a class, which is one of the class above. */
export function madeAs<T extends object>(object: T, kind: string): T {
  kinds.set(object, kind);
  return object;
}

/** The name of its class, or null if nobody has noted it. */
export const kindNameOf = (object: object): string | null => kinds.get(object) ?? null;

/** What `constructor` of an object of this class gives: https://webidl.spec.whatwg.org/#interface-prototype-object. Undefined if there is no window. */
export const classNamed = (kind: string): unknown => (globalThis as Record<string, unknown>)[kind];
/** For Object.prototype.toString(): https://webidl.spec.whatwg.org/#dfn-class-string */
export const classString = (kind: string): PropertyDescriptorMap => ({ [Symbol.toStringTag]: { value: kind, configurable: true } });

/** Whether its names were recorded. */
export const isRecorded = (kind: string): boolean => Object.hasOwn(KIND_NAMES, kind);
/** The class that a class comes from, or null if there is none or it is not known. */
export const parentOf = (kind: string): string | null => KIND_NAMES[kind]?.[0] ?? parentOfClass(kind);
/** The class itself, and all that it comes from. */
function* chain(kind: string): Iterable<string> {
  for (let name: string | null = kind; name !== null; name = parentOf(name)) yield name;
}
/** Whether an object is one of a class. Null if that is not known: nobody has noted what it is, or what its class comes from. https://webidl.spec.whatwg.org/#js-interface-object */
export function isMadeAs(value: unknown, name: string): boolean | null {
  const kind = kinds.get(value as object);
  if (kind === undefined) return null;
  for (const one of chain(kind)) if (one === name) return true;
  return isRecorded(kind) || parentOfClass(kind) !== null ? false : null;
}

/** `()` is a method, `=` can be written, `#` is a constant, and the empty text is only read. */
type Mark = "()" | "=" | "#" | "";
const lists = new Map<string, ReadonlyMap<string, Mark>>();
/** The names that a class adds to those of the class that it comes from. */
function ownNames(kind: string): ReadonlyMap<string, Mark> {
  let names = lists.get(kind);
  if (names === undefined) {
    const marked = KIND_NAMES[kind]![1].replaceAll(".", "").trim().split(/\s+/).map((one): [string, Mark] => {
      const [, name, mark] = /^(.*?)(\(\)|=|#|)$/.exec(one) as unknown as [string, string, Mark];
      return [name, mark];
    });
    lists.set(kind, (names = new Map(marked)));
  }
  return names;
}
/** The class in which a browser declares a name that an object of this class has, and what it is there. Null if it has none. */
export function declared(kind: string, name: string): { readonly by: string; readonly mark: Mark } | null {
  for (const one of chain(kind)) {
    const mark = ownNames(one).get(name);
    if (mark !== undefined) return { by: one, mark };
  }
  return null;
}
/** Whether an object of this class has a name in a browser. Every object has `constructor` and those of Object.prototype. */
export const hasName = (kind: string, name: string): boolean => declared(kind, name) !== null || name in Object.prototype;
