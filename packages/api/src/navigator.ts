// What `navigator` answers if the time follows the video: https://html.spec.whatwg.org/multipage/system-state.html#the-navigator-object
// It is that of our reference Chromium on Linux x86-64, in a page that is no secure context. There a browser has no clipboard, no service
// worker, no GPU and so on, and packages take the way that they have for this. A render with Remotion has them, so asking is reported.
// Nothing here comes from the computer.
import { noteAbsent } from "./browser.ts";
import { only, tellAsked } from "./environment.ts";
import { classNamed, classString, madeAs } from "./kinds.ts";
import { missingFunction } from "./missing-function.ts";
import { NAVIGATOR_FUNCTIONS, NAVIGATOR_OBJECTS, NAVIGATOR_SECURE, NAVIGATOR_VALUES } from "./navigator-parts.ts";

/** Our own choice, because a browser takes it from the computer. */
const HARDWARE_CONCURRENCY = 4;
const NOT_HERE = "this part of the browser does not exist here";
const PASS_IN = "Pass the value in as a prop, or look for an option of the package that works without a browser.";

/**
 * What is known of an object: nobody touches the page, so no input waits, and this browser has no plugins.
 * https://wicg.github.io/is-input-pending/#dom-scheduling-isinputpending
 * The network is always the same fast one, as our reference Chromium said in three starts. How many megabits it has differs from start to
 * start, so that stays an error. https://wicg.github.io/netinfo/#networkinformation-interface
 */
const KNOWN: Record<string, object> = { userActivation: { isActive: false, hasBeenActive: false }, plugins: { length: 0 }, mimeTypes: { length: 0 }, scheduling: { isInputPending: () => false }, connection: { effectiveType: "4g", saveData: false } };
const names = (list: string) => list.trim().split(/\s+/);

function parts(): Map<string, unknown> {
  const all = new Map(Object.entries(NAVIGATOR_VALUES));
  all.set("hardwareConcurrency", HARDWARE_CONCURRENCY);
  all.set("languages", Object.freeze([...(NAVIGATOR_VALUES["languages"] as string[])]));
  for (const name of names(NAVIGATOR_OBJECTS)) all.set(name, only(`navigator.${name}`, KNOWN[name] ?? {}, NOT_HERE, PASS_IN));
  for (const name of names(NAVIGATOR_FUNCTIONS)) all.set(name, missingFunction(`navigator.${name}`, NOT_HERE, PASS_IN));
  // It always says so: https://html.spec.whatwg.org/multipage/system-state.html#dom-navigator-javaenabled
  all.set("javaEnabled", () => false);
  return all;
}

const asked = new Set<string>();
function noteSecureOnly(name: string | symbol): void {
  if (typeof name !== "string" || asked.has(name) || !Object.hasOwn(NAVIGATOR_SECURE, name)) return;
  asked.add(name);
  noteAbsent(`navigator.${name}`, NAVIGATOR_SECURE[name]!.split(" "));
  tellAsked(name);
}
/** Hears of every name that `navigator` does not have, and gives the answer of a browser without it. */
const REST = new Proxy(Object.create(Object.prototype) as object, {
  get: (target, name, receiver) => (noteSecureOnly(name), Reflect.get(target, name, receiver) as unknown),
  has: (target, name) => (noteSecureOnly(name), Reflect.has(target, name)),
});

export function openNavigator(): object {
  const prototype = Object.create(REST) as object;
  for (const [name, value] of parts()) {
    const isFunction = typeof value === "function";
    Object.defineProperty(prototype, name, isFunction ? { value, writable: true, enumerable: true, configurable: true } : { get: () => value, enumerable: true, configurable: true });
  }
  Object.defineProperties(prototype, { ...classString("Navigator"), constructor: { get: () => classNamed("Navigator"), configurable: true } });
  return madeAs(Object.create(prototype) as object, "Navigator");
}
