// AbortController and AbortSignal, if the time follows the video: https://dom.spec.whatwg.org/#aborting-ongoing-activities.
// They need no page. AbortSignal.timeout() and AbortSignal.any() are errors.
import { only } from "./environment.ts";
import { timeFollowsVideo } from "./host.ts";
import { refuse } from "./problem.ts";

interface Listener {
  type: string;
  run: unknown;
  capture: boolean;
  once: boolean;
  removed: boolean;
}
let mayMake = false;
/** What has to happen when a signal aborts, before anybody hears of it. */
let onAbort: (signal: object, run: () => void) => void;
let abort: (signal: object, reason: unknown) => void;
/** Taken before window.ts puts something in its place, because not every engine has it. */
const OwnException = (globalThis as { DOMException?: new (message: string, name: string) => Error }).DOMException;
/** https://webidl.spec.whatwg.org/#idl-DOMException */
export const exception = (text: string, name: string, code: number): Error => (OwnException !== undefined ? new OwnException(text, name) : Object.assign(new Error(text), { name, code }));
const defaultReason = (): unknown => exception("signal is aborted without reason", "AbortError", 20);
const setOf = (options: unknown): Record<string, unknown> => (Object(options) === options ? (options as Record<string, unknown>) : { capture: options });

/** Reports an error of a listener, and goes on. https://dom.spec.whatwg.org/#concept-event-listener-inner-invoke */
const report = (error: unknown): void => (globalThis as unknown as { reportError: (error: unknown) => void }).reportError(error);

export class AbortSignal {
  #aborted = false;
  #reason: unknown = undefined;
  #algorithms: (() => void)[] = [];
  #listeners: Listener[] = [];
  #handler: { run: unknown; listener: Listener } | null = null;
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
    return this.#handler?.run ?? null;
  }
  /** It keeps the place where it was set first: https://html.spec.whatwg.org/multipage/webappapis.html#event-handler-attributes */
  set onabort(run: unknown) {
    if (Object(run) !== run) {
      if (this.#handler !== null) this.#remove(this.#handler.listener);
      this.#handler = null;
    } else if (this.#handler !== null) this.#handler.run = run;
    else {
      const listener: Listener = { type: "abort", run: (event: object) => (typeof this.#handler?.run === "function" ? Reflect.apply(this.#handler.run, this, [event]) : undefined), capture: false, once: false, removed: false };
      this.#handler = { run, listener };
      this.#listeners.push(listener);
    }
  }
  addEventListener(type: unknown, run: unknown, options?: unknown): void {
    const { capture, once, signal } = setOf(options);
    const given = signalOf(signal);
    if (given?.aborted || run === null || run === undefined) return;
    if (Object(run) !== run) throw new TypeError("addEventListener() needs a function or an object");
    if (this.#find(type, run, capture) !== undefined) return;
    const added: Listener = { type: String(type), run, capture: Boolean(capture), once: Boolean(once), removed: false };
    this.#listeners.push(added);
    if (given !== null) onAbort(given, () => this.#remove(added));
  }
  removeEventListener(type: unknown, run: unknown, options?: unknown): void {
    const found = this.#find(type, run, setOf(options)["capture"]);
    if (found !== undefined) this.#remove(found);
  }
  dispatchEvent(): never {
    return refuse("browserGlobal", "AbortSignal.dispatchEvent()", "it is not supported", "Call abort() of the AbortController.");
  }
  #find(type: unknown, run: unknown, capture: unknown): Listener | undefined {
    return this.#listeners.find((one) => one.type === String(type) && one.run === run && one.capture === Boolean(capture));
  }
  #remove(listener: Listener): void {
    listener.removed = true;
    this.#listeners = this.#listeners.filter((one) => one !== listener);
  }
  #abort(reason: unknown): void {
    if (this.#aborted) return;
    this.#aborted = true;
    this.#reason = reason === undefined ? defaultReason() : reason;
    const algorithms = this.#algorithms;
    this.#algorithms = [];
    for (const run of algorithms) run();
    const heard = this.#listeners.filter(({ type }) => type === "abort");
    const event = only('the "abort" event', { type: "abort", target: this, currentTarget: this, isTrusted: true }, "this part of the event is not supported", "Use the signal itself.");
    // At the target, those with capture come first: https://dom.spec.whatwg.org/#concept-event-dispatch
    for (const listener of [...heard.filter(({ capture }) => capture), ...heard.filter(({ capture }) => !capture)]) {
      if (listener.removed) continue;
      if (listener.once) this.#remove(listener);
      try {
        if (typeof listener.run === "function") Reflect.apply(listener.run, this, [event]);
        else (listener.run as { handleEvent?: (event: object) => void }).handleEvent?.(event);
      } catch (error) {
        report(error);
      }
    }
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
