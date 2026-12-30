// The events that a page sends once, after its modules have loaded and before the first component: DOMContentLoaded, load and pageshow. Only
// for listeners from the top of a module, and only if the time follows the video. The order and the targets are in
// https://html.spec.whatwg.org/multipage/parsing.html#the-end, and were recorded: test/fixtures/window/questions.ts.
import { whileNotAborted } from "./abort.ts";

export type Place = "window" | "document";
interface Listener {
  place: Place;
  type: string;
  run: unknown;
  capture: boolean;
}
const EVENTS = ["DOMContentLoaded", "load", "pageshow"];
let listeners: readonly Listener[] = [];
/** The event that is being sent, or was sent last, as an index of EVENTS. */
let at = -1;
/**
 * What `document.readyState` says: https://html.spec.whatwg.org/multipage/parsing.html#the-end. It changes just before the first two events.
 * Recorded in Remotion 4.0.550: "loading" at the top of a module and in its promise jobs, and "complete" in a component.
 */
export const readyState = (): string => (at < 0 ? "loading" : at === 0 ? "interactive" : "complete");
/** Who still has to hear it. */
let waiting: Listener[] = [];

const listenerOf = (place: Place, type: string, run: unknown, options: unknown): Listener => ({
  place,
  type,
  run,
  capture: Boolean(Object(options) === options ? (options as { capture?: unknown }).capture : options),
});
const isSame = (one: Listener, other: Listener) => one.type === other.type && one.place === other.place && one.run === other.run && one.capture === other.capture;

/** False if it is another event, or if this one has been sent. */
export function addLoadListener(place: Place, type: string, run: unknown, options: unknown): boolean {
  // The other two are not sent at the document, but `load` of an image passes through it.
  if (EVENTS.indexOf(type) <= at || (place === "document" && type !== "DOMContentLoaded")) return false;
  if (run === null || run === undefined) return true;
  if (Object(run) !== run) throw new TypeError("addEventListener() needs a function or an object");
  const added = listenerOf(place, type, run, options);
  if (listeners.some((one) => isSame(one, added))) return true;
  whileNotAborted(
    options,
    () => void (listeners = [...listeners, added]),
    () => void (listeners = listeners.filter((one) => one !== added)),
  );
  return true;
}
export function removeLoadListener(place: Place, type: string, run: unknown, options: unknown): void {
  const removed = listenerOf(place, type, run, options);
  listeners = listeners.filter((one) => !isSame(one, removed));
}

/** Calls the next listener. False if there was none left. */
export function callLoadListener(eventOf: (type: string, place: Place) => { currentTarget: unknown }): boolean {
  for (;;) {
    const next = waiting.shift();
    if (next !== undefined) {
      if (!listeners.includes(next)) continue; // Taken away by one before it.
      const event = eventOf(next.type, next.place);
      if (typeof next.run === "function") Reflect.apply(next.run, event.currentTarget, [event]);
      else (next.run as { handleEvent?: (event: object) => void }).handleEvent?.(event);
      return true;
    }
    if (at >= EVENTS.length - 1) return false;
    at++;
    // Down to the document, and up again: https://dom.spec.whatwg.org/#concept-event-dispatch
    const heard = (place: Place, capture: boolean) => listeners.filter((one) => one.type === EVENTS[at] && one.place === place && one.capture === capture);
    waiting = [...heard("window", true), ...heard("document", true), ...heard("document", false), ...heard("window", false)];
  }
}
