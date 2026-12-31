// Events of the page that do come in Remotion. 4.0.550 sends `resize` in every frame although the size stays the same. It does so after the
// effects and before the picture: recorded in 60 frames on Linux x64 and macOS, with one and four tabs, also for listeners from the top of a
// module. What the listener set was in the picture in every frame that was checked.
import { whileNotAborted } from "./abort.ts";
import { callingPackage } from "./caller.ts";
import { startNextFrameFresh, undoAfterFrame } from "./environment.ts";

interface Listener {
  /** What it was added to. The same function counts once for each target, type and phase, as in a browser. */
  target: object;
  type: string;
  run: unknown;
  capture: boolean;
  once: boolean;
  /** Whether Remotion was seen to send this event in every frame. */
  isCertain: boolean;
  event: () => object;
  /** For messages: `onResize()`, or `onResize() of a-package`. */
  name: string;
  wasCalled: boolean;
}
/** Who listens, for whoever has to call the same one again. */
export type Heard = Pick<Listener, "type" | "name">;
let listeners: readonly Listener[] = [];
/** One from the top of a module stays for all frames. */
function change(next: readonly Listener[]): void {
  const before = listeners;
  listeners = next;
  undoAfterFrame(() => void (listeners = before));
}
const captures = (options: unknown): boolean => Boolean(Object(options) === options ? (options as { capture?: unknown }).capture : options);
const { getOwnPropertyDescriptor } = Object;
function nameOf(run: unknown): string {
  let name: unknown;
  try {
    if (typeof run === "function") name = getOwnPropertyDescriptor(run, "name")?.value;
  } catch {
    // A Proxy that does not want to be looked at.
  }
  const by = callingPackage();
  return (typeof name === "string" && name !== "" ? `${name}()` : "a function without a name") + (by === null ? "" : ` of ${by}`);
}
const findListener = (target: object, type: string, run: unknown, options: unknown) => listeners.find((one) => one.target === target && one.type === type && one.run === run && one.capture === captures(options));

export function addPageListener(target: object, type: string, run: unknown, options: unknown, isCertain: boolean, event: () => object): void {
  if (run === null || run === undefined || findListener(target, type, run, options)) return;
  if (Object(run) !== run) throw new TypeError("addEventListener() needs a function or an object");
  const once = Boolean((Object(options) as { once?: unknown }).once);
  const added = { target, type, run, capture: captures(options), once, isCertain, event, name: nameOf(run), wasCalled: false };
  whileNotAborted(
    options,
    () => change([...listeners, added]),
    () => change(listeners.filter((one) => one !== added)),
  );
}
export function removePageListener(target: object, type: string, run: unknown, options: unknown): void {
  const found = findListener(target, type, run, options);
  if (found) change(listeners.filter((one) => one !== found));
}

function call({ run, target, event }: Listener): void {
  if (typeof run === "function") Reflect.apply(run, target, [event()]);
  else (run as { handleEvent?: (event: object) => void }).handleEvent?.(event());
}
/** Whether the last event was the first one for a listener, and so nothing was checked. */
let wasFirst = false;
/**
 * For a video in order, once in each frame before the event. The first event of a listener may change something, so there is nothing to check,
 * and the next one is the check. Never twice in a row: a listener that is added again in each render would always be a new one.
 */
export function isFirstEvent(): boolean {
  return (wasFirst = !wasFirst && listeners.every(({ isCertain }) => isCertain) && listeners.some(({ wasCalled }) => !wasCalled));
}
/** Those whose event comes in every frame, those for which nobody has recorded whether it comes, or both. */
export type Which = "certain" | "uncertain" | "all";
const isOneOf = (which: Which) => ({ isCertain }: Listener): boolean => which === "all" || isCertain === (which === "certain");
export const hasPageListeners = (which: Which): boolean => listeners.some(isOneOf(which));

/** False if it is gone. */
export function callPageListener(one: Heard): boolean {
  const isThere = listeners.includes(one as Listener);
  if (isThere) call(one as Listener);
  return isThere;
}

/** Calls them once, and returns the names of the events that somebody heard. The next frame starts from a fresh tree, because it would be called there again. */
export function callPageListeners(which: Which, around: (one: Heard, run: () => void) => void = (_, run) => run()): string[] {
  startNextFrameFresh();
  const heard = new Set<string>();
  for (const one of listeners.filter(isOneOf(which))) {
    if (!listeners.includes(one)) continue; // Taken away by one before it.
    if (one.once) change(listeners.filter((other) => other !== one));
    heard.add(one.type);
    one.wasCalled = true;
    around(one, () => call(one));
  }
  return [...heard];
}
