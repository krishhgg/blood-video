// AbortController and AbortSignal, if the time follows the video: https://dom.spec.whatwg.org/#aborting-ongoing-activities.
// They need no page. AbortSignal.timeout() and AbortSignal.any() are errors.
import { only } from "./environment.ts";
import { timeFollowsVideo } from "./host.ts";
import { Listeners } from "./object-listeners.ts";
import { refuse } from "./problem.ts";

let mayMake = false;
/** What has to happen when a signal aborts, before anybody hears of it. */
let onAbort: (signal: object, run: () => void) => void;
let abort: (signal: object, reason: unknown) => void;
/** Taken before window.ts puts something in its place, because not every engine has it. */
const OwnException = (globalThis as { DOMException?: new (message: string, name: string) => Error }).DOMException;
/** https://webidl.spec.whatwg.org/#idl-DOMException */
export const exception = (text: string, name: string, code: number): Error => (OwnException !== undefined ? new OwnException(text, name) : Object.assign(new Error(text), { name, code }));
const defaultReason = (): unknown => exception("signal is aborted without reason", "AbortError", 20);

export class AbortSignal {
  #aborted = false;
  #reason: unknown = undefined;
  #algorithms: (() => void)[] = [];
  readonly #listeners = new Listeners(this, "abort");
  constructor() {
    if (!mayMake) throw new TypeError("Illegal constructor");
  }
  static {
    onAbort = (signal, run) => void (signal as AbortSignal).#algorithms.push(run);
    abort = (signal, reason) => (signal as AbortSignal).#abort(reason);
  }
  static isSignal(value: unknown): value is AbortSignal {
    return Object(value) === value && #aborted in (value as object);
  }
  static abort(reason?: unknown): AbortSignal {
    const signal = makeSignal();
    signal.#abort(reason);
    return signal;
  }
  static timeout(): never {
    return refuse("browserGlobal", "AbortSignal.timeout()", "it is not supported yet", "Use an AbortController and setTimeout().");
  }
  static any(): never {
    return refuse("browserGlobal", "AbortSignal.any()", "it is not supported yet", "Use one AbortController.");
  }
  get aborted(): boolean {
    return this.#aborted;
  }
  get reason(): unknown {
    return this.#reason;
  }
  throwIfAborted(): void {
    if (this.#aborted) throw this.#reason;
  }
  get onabort(): unknown {
    return this.#listeners.handler;
  }
  set onabort(run: unknown) {
    this.#listeners.handler = run;
  }
  addEventListener(type: unknown, run: unknown, options?: unknown): void {
    addWithSignal(this.#listeners, type, run, options);
  }
  removeEventListener(type: unknown, run: unknown, options?: unknown): void {
    this.#listeners.remove(type, run, options);
  }
  dispatchEvent(): never {
    return refuse("browserGlobal", "AbortSignal.dispatchEvent()", "it is not supported", "Call abort() of the AbortController.");
  }
  #abort(reason: unknown): void {
    if (this.#aborted) return;
    this.#aborted = true;
    this.#reason = reason === undefined ? defaultReason() : reason;
    const algorithms = this.#algorithms;
    this.#algorithms = [];
    for (const run of algorithms) run();
    const event = only('the "abort" event', { type: "abort", target: this, currentTarget: this, isTrusted: true }, "this part of the event is not supported", "Use the signal itself.");
    for (const call of this.#listeners.calls(event)) call();
  }
  get [Symbol.toStringTag](): string {
    return "AbortSignal";
  }
}
function makeSignal(): AbortSignal {
  mayMake = true;
  try {
    return new AbortSignal();
  } finally {
    mayMake = false;
  }
}
/** The option `signal` of addEventListener(). https://webidl.spec.whatwg.org/#js-interface */
export function signalOf(given: unknown): AbortSignal | null {
  if (given === undefined) return null;
  if (!AbortSignal.isSignal(given)) throw new TypeError("The option signal has to be an AbortSignal");
  return given;
}
/** addEventListener() of an object that is no element. */
export function addWithSignal(listeners: Listeners, type: unknown, run: unknown, options: unknown): void {
  const signal = signalOf(Object(options) === options ? (options as { signal?: unknown }).signal : undefined);
  if (signal?.aborted) return;
  const remove = listeners.add(type, run, options);
  if (signal !== null && remove !== null) onAbort(signal, remove);
}
/** For a listener that is taken away with a signal: calls `add` unless the signal has aborted, and `remove` when it does. */
export function whileNotAborted(options: unknown, add: () => void, remove: () => void): void {
  const signal = timeFollowsVideo && Object(options) === options ? signalOf((options as { signal?: unknown }).signal) : null;
  if (signal?.aborted) return;
  add();
  if (signal !== null) onAbort(signal, remove);
}

export class AbortController {
  readonly #signal = makeSignal();
  get signal(): AbortSignal {
    return this.#signal;
  }
  abort(reason?: unknown): void {
    abort(this.#signal, reason);
  }
  get [Symbol.toStringTag](): string {
    return "AbortController";
  }
}
