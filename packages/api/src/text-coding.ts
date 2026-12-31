// TextEncoder and TextDecoder: https://encoding.spec.whatwg.org/. UTF-8 is whole. "ascii" and "latin1" are other names of windows-1252
// there, and that one is whole too. Every other encoding is an error with its name.
import { refuse } from "./problem.ts";

/** https://encoding.spec.whatwg.org/#names-and-labels, for these two. */
const LABELS: Record<string, readonly string[]> = {
  "utf-8": "unicode-1-1-utf-8 unicode11utf8 unicode20utf8 utf-8 utf8 x-unicode20utf8".split(" "),
  "windows-1252": "ansi_x3.4-1968 ascii cp1252 cp819 csisolatin1 ibm819 iso-8859-1 iso-ir-100 iso8859-1 iso88591 iso_8859-1 iso_8859-1:1987 l1 latin1 us-ascii windows-1252 x-cp1252".split(" "),
};
/** What the bytes 0x80 to 0x9F are in windows-1252. Each other byte is the character with its number. Recorded in Chrome: test/fixtures/window/questions.ts. */
const UPPER = "\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178";
const LOST = 0xfffd;
const MARK = 0xfeff;
// From before the project loads, because it can replace them.
const { fromCodePoint, fromCharCode } = String;

/** The next code point of a text and how many units it has. Half of a pair is U+FFFD: https://webidl.spec.whatwg.org/#es-USVString */
function pointAt(text: string, at: number): [point: number, units: number] {
  const point = text.codePointAt(at)!;
  return point >= 0xd800 && point <= 0xdfff ? [LOST, 1] : [point, point > 0xffff ? 2 : 1];
}
const sizeOf = (point: number): number => (point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4);
/** https://encoding.spec.whatwg.org/#utf-8-encoder */
function put(point: number, size: number, bytes: Uint8Array, at: number): void {
  if (size === 1) {
    bytes[at] = point;
    return;
  }
  bytes[at] = (0xf00 >> size) | (point >> (6 * (size - 1)));
  for (let i = 1; i < size; i++) bytes[at + i] = 0x80 | ((point >> (6 * (size - 1 - i))) & 0x3f);
}
const wrongKind = (what: string): never => {
  throw new TypeError(what);
};

export class TextEncoder {
  get encoding(): string {
    return "utf-8";
  }
  encode(input: unknown = ""): Uint8Array {
    const text = `${input as string}`;
    let length = 0;
    for (let at = 0; at < text.length; ) {
      const [point, units] = pointAt(text, at);
      length += sizeOf(point);
      at += units;
    }
    const bytes = new Uint8Array(length);
    this.encodeInto(text, bytes);
    return bytes;
  }
  /** Writes only whole characters. */
  encodeInto(source: unknown, destination: Uint8Array): { read: number; written: number } {
    if (arguments.length < 2 || !(destination instanceof Uint8Array)) wrongKind("encodeInto() needs a text and a Uint8Array");
    const text = `${source as string}`;
    let [read, written] = [0, 0];
    while (read < text.length) {
      const [point, units] = pointAt(text, read);
      const size = sizeOf(point);
      if (written + size > destination.length) break;
      put(point, size, destination, written);
      written += size;
      read += units;
    }
    return { read, written };
  }
  get [Symbol.toStringTag](): string {
    return "TextEncoder";
  }
}

function bytesOf(input: unknown): Uint8Array {
  if (input === undefined) return new Uint8Array(0);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  const kind = Object.prototype.toString.call(input);
  return kind === "[object ArrayBuffer]" || kind === "[object SharedArrayBuffer]" ? new Uint8Array(input as ArrayBuffer) : wrongKind("decode() needs an ArrayBuffer or a view of one");
}

export class TextDecoder {
  readonly #encoding: string;
  readonly #fatal: boolean;
  readonly #ignoreBOM: boolean;
  /** Whether the call before has said that more bytes follow. */
  #goesOn = false;
  #isPastMark = false;
  // The character that is not complete yet: https://encoding.spec.whatwg.org/#utf-8-decoder
  #point = 0;
  #seen = 0;
  #needed = 0;
  #lower = 0x80;
  #upper = 0xbf;

  constructor(label: unknown = "utf-8", options?: unknown) {
    const name = `${label as string}`.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "").toLowerCase();
    const found = Object.keys(LABELS).find((encoding) => LABELS[encoding]!.includes(name));
    if (options !== undefined && options !== null && typeof options !== "object" && typeof options !== "function") wrongKind("The options of TextDecoder are an object");
    const { fatal, ignoreBOM } = (options ?? {}) as { fatal?: unknown; ignoreBOM?: unknown };
    this.#encoding = found ?? refuse("browserGlobal", `new TextDecoder(${JSON.stringify(name)})`, "only UTF-8 and windows-1252, which is also called ascii and latin1, can be read here", "Save the text as UTF-8.");
    this.#fatal = Boolean(fatal);
    this.#ignoreBOM = Boolean(ignoreBOM);
  }
  get encoding(): string {
    return this.#encoding;
  }
  get fatal(): boolean {
    return this.#fatal;
  }
  get ignoreBOM(): boolean {
    return this.#ignoreBOM;
  }
  get [Symbol.toStringTag](): string {
    return "TextDecoder";
  }
  /** https://encoding.spec.whatwg.org/#dom-textdecoder-decode */
  decode(input?: unknown, options?: unknown): string {
    const bytes = bytesOf(input);
    if (options !== undefined && options !== null && typeof options !== "object" && typeof options !== "function") wrongKind("The options of decode() are an object");
    if (!this.#goesOn) {
      this.#isPastMark = false;
      this.#needed = 0;
    }
    this.#goesOn = Boolean(((options ?? {}) as { stream?: unknown }).stream);
    const parts: string[] = [];
    if (this.#encoding !== "utf-8") {
      for (const byte of bytes) parts.push(byte >= 0x80 && byte < 0xa0 ? UPPER[byte - 0x80]! : fromCharCode(byte));
      return parts.join("");
    }
    const add = (point: number): void => {
      if (point === MARK && !this.#isPastMark && !this.#ignoreBOM) this.#isPastMark = true;
      else {
        this.#isPastMark = true;
        parts.push(fromCodePoint(point));
      }
    };
    const lose = (): void => (this.#fatal ? wrongKind("The bytes are not UTF-8") : add(LOST));
    for (let at = 0; at < bytes.length; at++) {
      const byte = bytes[at]!;
      if (this.#needed === 0) {
        if (byte < 0x80) add(byte);
        else if (byte < 0xc2 || byte > 0xf4) lose();
        else {
          this.#needed = byte < 0xe0 ? 1 : byte < 0xf0 ? 2 : 3;
          this.#seen = 0;
          this.#point = byte & (0x3f >> this.#needed);
          // Neither a longer form than needed, nor half of a pair, nor more than U+10FFFF.
          this.#lower = byte === 0xe0 ? 0xa0 : byte === 0xf0 ? 0x90 : 0x80;
          this.#upper = byte === 0xed ? 0x9f : byte === 0xf4 ? 0x8f : 0xbf;
        }
        continue;
      }
      const fits = byte >= this.#lower && byte <= this.#upper;
      this.#lower = 0x80;
      this.#upper = 0xbf;
      if (!fits) {
        this.#needed = 0;
        lose();
        at--; // This byte is read again, as the start of a character.
        continue;
      }
      this.#point = (this.#point << 6) | (byte & 0x3f);
      if (++this.#seen === this.#needed) {
        this.#needed = 0;
        add(this.#point);
      }
    }
    if (!this.#goesOn && this.#needed !== 0) {
      this.#needed = 0;
      lose();
    }
    return parts.join("");
  }
}
