// MessageChannel, if the time follows the video: https://html.spec.whatwg.org/multipage/web-messaging.html#message-channels.
// The scheduler of React and some packages use it to go on in a new task. A message takes no time of the video. It comes after the promise
// jobs, in its order among the timers that are due, and before the next animation frame. All of this was recorded in Chrome.
import { addWithSignal } from "./abort.ts";
import { only, videoTime } from "./environment.ts";
import { copyOf } from "./language.ts";
import { Listeners } from "./object-listeners.ts";
import { refuse } from "./problem.ts";

let mayMake = false;
let entangle: (one: MessagePort, other: MessagePort) => void;

export class MessagePort {
  #other: MessagePort | null = null;
  #isStarted = false;
  #isClosed = false;
  /** Sent before the port was started. */
  #held: unknown[] = [];
  readonly #listeners = new Listeners(this, "message");
  constructor() {
    if (!mayMake) throw new TypeError("Illegal constructor");
  }
  static {
    entangle = (one, other) => {
      one.#other = other;
      other.#other = one;
    };
  }
  static isPort(value: unknown): boolean {
    return Object(value) === value && #isStarted in (value as object);
  }
  postMessage(...[message, options]: [message?: unknown, options?: unknown]): void {
    if (arguments.length === 0) throw new TypeError("postMessage() needs a value");
    const transfer = Array.isArray(options) || Object(options) !== options ? options : (options as { transfer?: unknown }).transfer;
    if (transfer !== undefined && transfer !== null && !(Array.isArray(transfer) && transfer.length === 0)) refuse("browserGlobal", "MessagePort.postMessage() with a list", "nothing can be transferred here", "Send the value without the list.");
    const data = copyOf(message, "MessagePort.postMessage()");
    if (!this.#isClosed) this.#other!.#receive(data);
  }
  #receive(data: unknown): void {
    if (this.#isStarted) this.#deliver(data);
    else this.#held.push(data);
  }
  #deliver(data: unknown): void {
    let calls: (() => void)[] | null = null;
    videoTime!.startTask(() => {
      if (calls === null) {
        if (this.#isClosed) return false;
        const known = { type: "message", data, target: this, currentTarget: this, origin: "", lastEventId: "", source: null, ports: Object.freeze([]), isTrusted: true, [Symbol.toStringTag]: "MessageEvent" };
        calls = this.#listeners.calls(only('the "message" event', known, "this part of the event is not supported", "Use its data."));
      }
      // One at a time, because the promise jobs run after each.
      calls.shift()?.();
      return calls.length > 0;
    });
  }
  start(): void {
    if (this.#isStarted) return;
    this.#isStarted = true;
    for (const data of this.#held.splice(0)) this.#deliver(data);
  }
  /** What the other side has sent and what has not come yet is lost. What this side has sent still comes. */
  close(): void {
    this.#isClosed = true;
  }
  get onmessage(): unknown {
    return this.#listeners.handler;
  }
  set onmessage(run: unknown) {
    this.#listeners.handler = run;
    this.start();
  }
  /** Never called, because every value that can be sent here can be read. */
  #onmessageerror: unknown = null;
  get onmessageerror(): unknown {
    return this.#onmessageerror;
  }
  set onmessageerror(run: unknown) {
    this.#onmessageerror = Object(run) === run ? run : null;
  }
  addEventListener(type: unknown, run: unknown, options?: unknown): void {
    if (String(type) !== "message" && String(type) !== "messageerror") refuse("browserGlobal", `MessagePort.addEventListener(${JSON.stringify(String(type))})`, "only messages are supported", "Remove the listener.");
    addWithSignal(this.#listeners, type, run, options);
  }
  removeEventListener(type: unknown, run: unknown, options?: unknown): void {
    this.#listeners.remove(type, run, options);
  }
  /** Of observables, which nobody uses in a video. */
  get when(): never {
    return refuse("browserGlobal", "MessagePort.when", "it is not supported", "Use addEventListener().");
  }
  dispatchEvent(): never {
    return refuse("browserGlobal", "MessagePort.dispatchEvent()", "it is not supported", "Call postMessage() of the other port.");
  }
  get onclose(): null {
    return null;
  }
  set onclose(run: unknown) {
    if (run !== null) refuse("browserGlobal", "MessagePort.onclose", "only messages are supported", "Remove the listener.");
  }
  get [Symbol.toStringTag](): string {
    return "MessagePort";
  }
}
function makePort(): MessagePort {
  mayMake = true;
  try {
    return new MessagePort();
  } finally {
    mayMake = false;
  }
}

export class MessageChannel {
  readonly #ports: readonly [MessagePort, MessagePort] = [makePort(), makePort()];
  constructor() {
    entangle(...this.#ports);
  }
  get port1(): MessagePort {
    return this.#ports[0];
  }
  get port2(): MessagePort {
    return this.#ports[1];
  }
  get [Symbol.toStringTag](): string {
    return "MessageChannel";
  }
}
