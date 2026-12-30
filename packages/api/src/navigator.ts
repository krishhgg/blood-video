// What `navigator` answers if the time follows the video: https://html.spec.whatwg.org/multipage/system-state.html#the-navigator-object
// It is that of our reference Chromium on Linux x86-64, in a page that is no secure context. There a browser has no clipboard, no service
// worker, no GPU and so on, and packages take the way that they have for this. A render with Remotion has them, so asking is reported.
// Nothing here comes from the computer.
import { noteAbsent } from "./browser.ts";
import { only, tellOnce } from "./environment.ts";
import { missingFunction } from "./missing-function.ts";
import { NAVIGATOR_FUNCTIONS, NAVIGATOR_OBJECTS, NAVIGATOR_SECURE, NAVIGATOR_VALUES } from "./navigator-parts.ts";

/** Our own choice, because a browser takes it from the computer. */
const HARDWARE_CONCURRENCY = 4;
const NOT_HERE = "this part of the browser does not exist here";
const PASS_IN = "Pass the value in as a prop, or look for an option of the package that works without a browser.";

/** What is known of an object: nobody touches the page, and this browser has no plugins. */
const KNOWN: Record<string, object> = { userActivation: { isActive: false, hasBeenActive: false }, plugins: { length: 0 }, mimeTypes: { length: 0 } };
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

function isSecureOnly(name: string | symbol): void {
  if (typeof name !== "string" || !Object.hasOwn(NAVIGATOR_SECURE, name)) return;
  const feature = `navigator.${name}`;
  noteAbsent(feature, NAVIGATOR_SECURE[name]!.split(" "));
  tellOnce(feature, "caughtBrowserGlobal", feature, "the code asked for this part of the browser and was told that there is none, because it does not exist here. So it may take another path than in Remotion, and the picture may differ", "Compare the picture. If it is wrong, remove the code that asks, or pass the value in as a prop.");
}
/** Hears of every name that `navigator` does not have, and gives the answer of a browser without it. */
const REST = new Proxy(Object.prototype, {
  get: (target, name, receiver) => (isSecureOnly(name), Reflect.get(target, name, receiver) as unknown),
  has: (target, name) => (isSecureOnly(name), Reflect.has(target, name)),
});

export function openNavigator(): object {
  const prototype = Object.create(REST) as object;
  for (const [name, value] of parts()) {
    const isFunction = typeof value === "function";
    Object.defineProperty(prototype, name, isFunction ? { value, writable: true, enumerable: true, configurable: true } : { get: () => value, enumerable: true, configurable: true });
  }
  Object.defineProperty(prototype, Symbol.toStringTag, { value: "Navigator", configurable: true });
  return Object.create(prototype) as object;
}
