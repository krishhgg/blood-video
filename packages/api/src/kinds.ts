// Which class of a browser an object of the page is of. Our objects are not made by such a class, so each one is noted here with the name of
// its class. Then `instanceof` and `in` can give what a browser gives. The names were recorded: test/fixtures/kinds/record-page.mjs.
import { KIND_NAMES } from "./kind-names.ts";

const kinds = new WeakMap<object, string>();
/** Notes the class of an object, and gives the object back. Also for the prototype of a class, which is one of the class above. */
export function madeAs<T extends object>(object: T, kind: string): T {
  kinds.set(object, kind);
  return object;
}

export const isRecorded = (kind: string): boolean => Object.hasOwn(KIND_NAMES, kind);
/** The class itself, and all that it comes from. */
function* chain(kind: string): Iterable<string> {
  for (let name: string | null = kind; name !== null; name = KIND_NAMES[name]?.[0] ?? null) yield name;
}
/** Whether an object is one of a class. Null if that is not known: nobody has noted what it is, or what its class comes from. https://webidl.spec.whatwg.org/#js-interface-object */
export function isMadeAs(value: unknown, name: string): boolean | null {
  const kind = kinds.get(value as object);
  if (kind === undefined) return null;
  for (const one of chain(kind)) if (one === name) return true;
  return isRecorded(kind) ? false : null;
}

const lists = new Map<string, ReadonlySet<string>>();
/** Whether an object of this class has a name in a browser. Every object has `constructor` and those of Object.prototype. */
export function hasName(kind: string, name: string): boolean {
  let names = lists.get(kind);
  if (names === undefined) lists.set(kind, (names = new Set([...chain(kind)].flatMap((one) => KIND_NAMES[one]![1].replaceAll(".", "").trim().split(/\s+/)))));
  return names.has(name) || name in Object.prototype;
}
