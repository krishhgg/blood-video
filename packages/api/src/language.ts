// Functions that every browser has, but a plain JavaScript engine does not. They do the simple cases exactly, and refuse the others.
import { copyOfException, exception } from "./exception.ts";
import { refuse } from "./problem.ts";

/**
 * https://html.spec.whatwg.org/multipage/structured-data.html#dom-structuredclone, for what JSON could hold, undefined, bigints and
 * loops, and for sets, maps, errors, and objects such as `new Number(1)`.
 */
export function structuredClone(value?: unknown, options?: unknown): unknown {
  if (arguments.length === 0) throw new TypeError("structuredClone() needs a value");
  // A browser takes the listed objects away from the caller, and throws if there is something else in the list.
  const transfer = Object(options) === options ? (options as { transfer?: unknown }).transfer : (options ?? undefined);
  // #structuredserializewithtransfer, step 2: before anything is copied.
  if (Array.isArray(transfer) && transfer.length > 0 && transfer.every(isPlain)) throw exception("Failed to execute 'structuredClone' on 'Window': Value at index 0 does not have a transferable type.", "DataCloneError", 25);
  if (transfer !== undefined && !(Array.isArray(transfer) && transfer.length === 0)) refuse("browserGlobal", "structuredClone() with options", "nothing can be transferred here", "Leave the options out.");
  return copyOf(value, "structuredClone()");
}
const readSize = { set: Object.getOwnPropertyDescriptor(Set.prototype, "size")!.get!, map: Object.getOwnPropertyDescriptor(Map.prototype, "size")!.get! };
const eachOf = { set: Set.prototype.values, map: Map.prototype.entries };
const addTo = { set: Set.prototype.add, map: Map.prototype.set };
/** Of `new Number(1)` and the like. */
const VALUES_OF: (() => unknown)[] = [Number.prototype.valueOf, String.prototype.valueOf, Boolean.prototype.valueOf, BigInt.prototype.valueOf];
/** Whether the engine made it as an object of this kind, whatever its prototype is. */
function has(read: () => unknown, one: object): boolean {
  try {
    Reflect.apply(read, one, []);
    return true;
  } catch {
    return false;
  }
}
const isPlain = (one: unknown): boolean => Object(one) === one && [Object.prototype, Array.prototype].includes(Object.getPrototypeOf(one) as never);
const ERRORS: Readonly<Record<string, new () => Error>> = { __proto__: null as never, Error, EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError };
/** #structuredserializeinternal, for an object with [[ErrorData]]. */
function copyOfError(one: Error): Error {
  const name: unknown = one.name;
  const made = new (ERRORS[name === undefined ? "Error" : String(name)] ?? Error)();
  const message = Object.getOwnPropertyDescriptor(one, "message");
  const put = (name: string, value: unknown) => Object.defineProperty(made, name, { value, writable: true, enumerable: false, configurable: true });
  if (message !== undefined && "value" in message) put("message", String(message.value));
  if (typeof one.stack === "string") put("stack", one.stack);
  return made;
}
/** `name` is the function that copies, for the report. */
export function copyOf(value: unknown, name: string): unknown {
  const refuseClone = (what: string) => refuse("browserGlobal", `${name} of ${what}`, "only plain objects, lists and simple values can be copied here", "Copy it yourself.");
  const copies = new Map<object, object>();
  const copy = (one: unknown): unknown => {
    if (typeof one === "function" || typeof one === "symbol") return refuseClone(`a ${typeof one}`);
    if (typeof one !== "object" || one === null) return one;
    const known = copies.get(one);
    if (known) return known;
    // Those of a class that extends Set or Map too. What else is written on them is left out.
    if (has(readSize.set, one)) {
      const made = new Set<unknown>();
      copies.set(one, made);
      for (const part of [...eachOf.set.call(one as Set<unknown>)]) addTo.set.call(made, copy(part));
      return made;
    }
    if (has(readSize.map, one)) {
      const made = new Map<unknown, unknown>();
      copies.set(one, made);
      for (const [name, part] of [...eachOf.map.call(one as Map<unknown, unknown>)].map((pair) => [copy(pair[0]), copy(pair[1])])) addTo.map.call(made, name, part);
      return made;
    }
    const boxed = VALUES_OF.find((read) => has(read, one));
    if (boxed !== undefined) {
      const made = Object(Reflect.apply(boxed, one, [])) as object;
      copies.set(one, made);
      return made;
    }
    const exceptional = copyOfException(one);
    if (exceptional !== null) {
      copies.set(one, exceptional);
      return exceptional;
    }
    if (Object.prototype.toString.call(one) === "[object Error]" && !(Symbol.toStringTag in one)) {
      if (Object.hasOwn(one, "cause")) return refuseClone("an error with a cause");
      const made = copyOfError(one as Error);
      copies.set(one, made);
      return made;
    }
    const prototype: unknown = Object.getPrototypeOf(one);
    const isList = Array.isArray(one);
    if (prototype !== (isList ? Array.prototype : Object.prototype) && (isList || prototype !== null)) return refuseClone("an object of a class");
    const made: object = isList ? new Array(one.length) : {};
    copies.set(one, made);
    for (const name of Object.keys(one)) {
      if (!Object.hasOwn(one, name)) continue; // A getter before it has deleted it.
      Object.defineProperty(made, name, { value: copy((one as Record<string, unknown>)[name]), writable: true, enumerable: true, configurable: true });
    }
    return made;
  };
  return copy(value);
}

/** Codes that have a newer form, from Unicode's CLDR 48 as Node 26.15.1 has it. Which form is right can depend on the rest of the code. */
const RENAMED = {
  language: "bh in iw ji jw mo sh tl tw".split(" "),
  region: "AN BU CS CT DD DY FQ FX HV JT MI NH NQ NT PC PU PZ QU RH SU TP UK VD WK YD YU ZR".split(" "),
};
/** https://tc39.es/ecma402/#sec-intl.getcanonicallocales, for codes such as "en", "zh-Hant" and "pt-BR". */
export function getCanonicalLocales(locales?: unknown): string[] {
  if (locales === undefined) return [];
  const found = new Set<string>();
  for (const code of Array.isArray(locales) ? (locales as unknown[]) : [locales]) {
    const [, language, script, region] = (typeof code === "string" && /^([a-z]{2})(?:-(Latn|Cyrl|Hans|Hant|Arab))?(?:-([a-z]{2}))?$/i.exec(code)) || [];
    if (!language || RENAMED.language.includes(language.toLowerCase()) || (region && RENAMED.region.includes(region.toUpperCase()))) {
      refuse("browserGlobal", `Intl.getCanonicalLocales(${typeof code === "string" ? `"${code}"` : typeof code})`, "only simple language codes are supported", 'Use a code such as "en" or "pt-BR".');
    }
    found.add([language.toLowerCase(), ...(script ? [script[0]!.toUpperCase() + script.slice(1).toLowerCase()] : []), ...(region ? [region.toUpperCase()] : [])].join("-"));
  }
  return [...found];
}
