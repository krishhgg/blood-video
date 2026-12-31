// The listeners of an object that is no element: https://dom.spec.whatwg.org/#interface-eventtarget
interface Listener {
  type: string;
  run: unknown;
  capture: boolean;
  once: boolean;
  removed: boolean;
}
const setOf = (options: unknown): Record<string, unknown> => (Object(options) === options ? (options as Record<string, unknown>) : { capture: options });
/** Reports an error of a listener, and goes on. https://dom.spec.whatwg.org/#concept-event-listener-inner-invoke */
const report = (error: unknown): void => (globalThis as unknown as { reportError: (error: unknown) => void }).reportError(error);

export class Listeners {
  #all: Listener[] = [];
  #handler: { run: unknown; listener: Listener } | null = null;
  readonly #owner: object;
  readonly #type: string;
  /** `type` is that of the one attribute, such as `onmessage`. */
  constructor(owner: object, type: string) {
    this.#owner = owner;
    this.#type = type;
  }
  get handler(): unknown {
    return this.#handler?.run ?? null;
  }
  /** It keeps the place where it was set first: https://html.spec.whatwg.org/multipage/webappapis.html#event-handler-attributes */
  set handler(run: unknown) {
    if (Object(run) !== run) {
      if (this.#handler !== null) this.#remove(this.#handler.listener);
      this.#handler = null;
    } else if (this.#handler !== null) this.#handler.run = run;
    else {
      const listener: Listener = { type: this.#type, run: (event: object) => (typeof this.#handler?.run === "function" ? Reflect.apply(this.#handler.run, this.#owner, [event]) : undefined), capture: false, once: false, removed: false };
      this.#handler = { run, listener };
      this.#all.push(listener);
    }
  }
  /** Gives what takes it away again, or null if there is nothing new. */
  add(type: unknown, run: unknown, options: unknown): (() => void) | null {
    if (run === null || run === undefined) return null;
    if (Object(run) !== run) throw new TypeError("addEventListener() needs a function or an object");
    const { capture, once } = setOf(options);
    if (this.#find(type, run, capture) !== undefined) return null;
    const added: Listener = { type: String(type), run, capture: Boolean(capture), once: Boolean(once), removed: false };
    this.#all.push(added);
    return () => this.#remove(added);
  }
  remove(type: unknown, run: unknown, options: unknown): void {
    const found = this.#find(type, run, setOf(options)["capture"]);
    if (found !== undefined) this.#remove(found);
  }
  #find(type: unknown, run: unknown, capture: unknown): Listener | undefined {
    return this.#all.find((one) => one.type === String(type) && one.run === run && one.capture === Boolean(capture));
  }
  #remove(listener: Listener): void {
    listener.removed = true;
    this.#all = this.#all.filter((one) => one !== listener);
  }
  /** One call for each listener that hears this event now. */
  calls(event: object): (() => void)[] {
    const heard = this.#all.filter(({ type }) => type === this.#type);
    // At the target, those with capture come first: https://dom.spec.whatwg.org/#concept-event-dispatch
    return [...heard.filter(({ capture }) => capture), ...heard.filter(({ capture }) => !capture)].map((listener) => () => {
      if (listener.removed) return;
      if (listener.once) this.#remove(listener);
      try {
        if (typeof listener.run === "function") Reflect.apply(listener.run, this.#owner, [event]);
        else (listener.run as { handleEvent?: (event: object) => void }).handleEvent?.(event);
      } catch (error) {
        report(error);
      }
    });
  }
}
