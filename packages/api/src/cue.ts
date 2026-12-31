// VTTCue, if the time follows the video: https://w3c.github.io/webvtt/#the-vttcue-interface. A cue is only data. There is no <video> that has
// a list of them, so nothing here ever shows one. Which parts there are was recorded in Chrome.
import { exception } from "./exception.ts";
import { refuse } from "./problem.ts";

let mayMake = false;
const asked = (part: string) => refuse("browserGlobal", `VTTCue.${part}`, "there is no track that could show a cue", "Show the text in a component.");
const numberOf = (given: unknown, name: string): number => {
  const number = Number(given);
  if (!Number.isFinite(number)) throw new TypeError(`${name} has to be a finite number`);
  return number;
};
/** https://html.spec.whatwg.org/multipage/media.html#dom-texttrackcue-endtime: it may be Infinity. */
const endOf = (given: unknown): number => (Number(given) === Infinity ? Infinity : numberOf(given, "endTime"));
function percentOf(given: unknown, name: string): number {
  const number = numberOf(given, name);
  if (number < 0 || number > 100) throw exception(`${name} has to be between 0 and 100`, "IndexSizeError", 1);
  return number;
}

type Cue = Record<string, unknown>;
/** What each part becomes when it is written. A word that is not in the list changes nothing. */
const oneOf = (words: readonly string[]) => (given: unknown, before: unknown) => (words.includes(String(given)) ? String(given) : before);
const PARTS: Record<string, [first: unknown, read: (given: unknown, before: unknown) => unknown]> = {
  startTime: [0, (given) => numberOf(given, "startTime")],
  endTime: [0, endOf],
  text: ["", String],
  id: ["", String],
  pauseOnExit: [false, Boolean],
  snapToLines: [true, Boolean],
  vertical: ["", oneOf(["", "rl", "lr"])],
  line: ["auto", (given) => (given === "auto" ? given : numberOf(given, "line"))],
  position: ["auto", (given) => (given === "auto" ? given : percentOf(given, "position"))],
  size: [100, (given) => percentOf(given, "size")],
  align: ["center", oneOf(["start", "center", "end", "left", "right"])],
};
const NONE = ["track", "region", "onenter", "onexit"];

export class TextTrackCue {
  readonly #values = new Map(Object.entries(PARTS).map(([name, [first]]) => [name, first]));
  constructor() {
    if (!mayMake) throw new TypeError("Illegal constructor");
  }
  static isCue(value: unknown): boolean {
    return Object(value) === value && #values in (value as object);
  }
  static {
    for (const [name, [, read]] of Object.entries(PARTS)) {
      const property = {
        get(this: TextTrackCue): unknown {
          return this.#values.get(name);
        },
        set(this: TextTrackCue, given: unknown): void {
          this.#values.set(name, read(given, this.#values.get(name)));
        },
      };
      Object.defineProperty(this.prototype, name, { get: property.get, set: property.set, enumerable: true, configurable: true });
    }
    // There is no track and nobody who could call the two functions, so null stays.
    for (const name of NONE) Object.defineProperty(this.prototype, name, { get: () => null, set: (given: unknown) => void (given === null || asked(name)), enumerable: true, configurable: true });
    Object.defineProperty(this.prototype, "when", { get: () => asked("when"), enumerable: true, configurable: true });
    for (const name of ["addEventListener", "removeEventListener", "dispatchEvent", "getCueAsHTML"]) Object.defineProperty(this.prototype, name, { value: () => asked(`${name}()`), writable: true, enumerable: true, configurable: true });
  }
  get [Symbol.toStringTag](): string {
    return "TextTrackCue";
  }
}
/** A subclass can be made, too. */
export class VTTCue extends TextTrackCue {
  constructor(...given: [start?: unknown, end?: unknown, text?: unknown]) {
    if (given.length < 3) throw new TypeError("new VTTCue() needs a start, an end and a text");
    mayMake = true;
    try {
      super();
    } finally {
      mayMake = false;
    }
    const cue = this as unknown as Cue;
    [cue["startTime"], cue["endTime"], cue["text"]] = given;
  }
  override get [Symbol.toStringTag](): string {
    return "VTTCue";
  }
}
