// Writes SceneOps, version 0: docs/contracts/scene-ops.md. A plain engine has no TextEncoder, so UTF-8 is written here.
import { NativeWriter } from "./host.ts";
import type { SourcePosition } from "./problem.ts";

const MAX_BYTES = 64 * 1024 * 1024;
const MAX_ITEMS = 1_048_576;
const HEADER = 20;

function utf8Length(text: string): number {
  let length = text.length;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) continue;
    const low = text.charCodeAt(i + 1);
    // Four bytes for the two units of a pair.
    if (code >= 0xd800 && code < 0xdc00 && low >= 0xdc00 && low < 0xe000) i++;
    else if (code < 0x800) {
      length++;
      continue;
    }
    length += 2;
  }
  return length;
}

export class ScriptWriter {
  #bytes = new Uint8Array(4096);
  #at = HEADER;
  #ops = 0;
  #tooLarge = false;

  constructor(frame: number) {
    this.#bytes.set([0x42, 0x56, 0x53, 0x4f]); // "BVSO", then version 0 and the reserved field.
    this.#putU32(12, frame);
  }

  create(id: number, tag: string, source: SourcePosition | null) {
    this.#op(1, id);
    this.#text(tag);
    this.#source(source);
  }
  createText(id: number, text: string) {
    this.#op(2, id);
    this.#text(text);
  }
  insert(id: number, parent: number, before: number) {
    this.#op(3, id);
    this.#u32(parent);
    this.#u32(before);
  }
  remove(id: number) {
    this.#op(4, id);
  }
  setText(id: number, text: string) {
    this.#op(32, id);
    this.#text(text);
  }
  setClass(id: number, name: string) {
    this.#op(33, id);
    this.#text(name);
  }
  setStyle(id: number, name: string, value: string) {
    this.#op(34, id);
    this.#text(name);
    this.#text(value);
  }
  removeStyle(id: number, name: string) {
    this.#op(35, id);
    this.#text(name);
  }
  setAttribute(id: number, name: string, value: string) {
    this.#op(36, id);
    this.#text(name);
    this.#text(value);
  }
  removeAttribute(id: number, name: string) {
    this.#op(37, id);
    this.#text(name);
  }
  setSource(id: number, source: SourcePosition | null) {
    this.#op(38, id);
    this.#source(source);
  }

  /** docs/contracts/video.md, "SceneOps", describes the numbers. */
  setVideo(id: number, time: number, rule: number, loop: number, roundFrom: number, roundLength: number, fit: number, fps: number) {
    this.#op(64, id);
    this.#f64(time);
    this.#u8(rule);
    this.#u8(loop);
    this.#f64(roundFrom);
    this.#f64(roundLength);
    this.#u8(fit);
    this.#f64(fps);
  }

  /** The message, or null when it is larger than the contract allows. Its list of sounds is empty: see withSounds(). */
  finish(): Uint8Array | null {
    this.#u32(0);
    if (this.#tooLarge || this.#ops > MAX_ITEMS) return null;
    this.#putU32(8, this.#at);
    this.#putU32(16, this.#ops);
    return this.#bytes.slice(0, this.#at);
  }

  sound({ source, asset, localFrame, volume, monoVolume, playbackRate, looped, trimStart, trimEnd }: SoundRecord) {
    this.#source(source);
    this.#text(asset);
    this.#u32(localFrame);
    this.#f64(volume);
    this.#f64(monoVolume);
    this.#f64(playbackRate);
    this.#flag(looped);
    this.#f64(trimStart);
    this.#flag(trimEnd !== null);
    if (trimEnd !== null) this.#f64(trimEnd);
  }
  /** What sound() has written, without a header. */
  records(): Uint8Array | null {
    return this.#tooLarge ? null : this.#bytes.slice(HEADER, this.#at);
  }

  #u8(value: number) {
    this.#room(1);
    this.#bytes[this.#at++] = value;
  }
  #flag(value: boolean) {
    this.#u8(value ? 1 : 0);
  }
  #f64(value: number) {
    this.#room(8);
    // The contract has no negative zero.
    new DataView(this.#bytes.buffer).setFloat64(this.#at, value === 0 ? 0 : value, true);
    this.#at += 8;
  }
  #room(count: number) {
    const needed = this.#at + count;
    if (needed <= this.#bytes.length) return;
    if (needed > MAX_BYTES || this.#tooLarge) {
      // Nobody will read these bytes. What follows writes over them, and the array ignores what does not fit.
      this.#tooLarge = true;
      this.#at = HEADER;
      return;
    }
    const larger = new Uint8Array(Math.max(Math.min(this.#bytes.length * 2, MAX_BYTES), needed));
    larger.set(this.#bytes);
    this.#bytes = larger;
  }
  #putU32(at: number, value: number) {
    this.#bytes[at] = value;
    this.#bytes[at + 1] = value >>> 8;
    this.#bytes[at + 2] = value >>> 16;
    this.#bytes[at + 3] = value >>> 24;
  }
  #u32(value: number) {
    this.#room(4);
    this.#putU32(this.#at, value);
    this.#at += 4;
  }
  #op(code: number, id: number) {
    this.#ops++;
    this.#room(6);
    this.#bytes[this.#at++] = code;
    this.#bytes[this.#at++] = 0;
    this.#u32(id);
  }
  #source(source: SourcePosition | null) {
    this.#room(1);
    this.#bytes[this.#at++] = source ? 1 : 0;
    if (!source) return;
    this.#text(source.file);
    this.#u32(source.line);
    this.#u32(source.column);
  }
  #text(text: string) {
    // One UTF-16 unit takes at most three bytes. Counting them takes time, so only if they might not fit.
    if (this.#at + 4 + text.length * 3 > this.#bytes.length) this.#room(4 + utf8Length(text));
    const start = this.#at;
    const bytes = this.#bytes;
    let at = start + 4;
    for (let i = 0; i < text.length; i++) {
      let code = text.charCodeAt(i);
      if (code < 0x80) {
        bytes[at++] = code;
        continue;
      }
      if (code >= 0xd800 && code < 0xe000) {
        const low = text.charCodeAt(i + 1);
        if (code < 0xdc00 && low >= 0xdc00 && low < 0xe000) {
          code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
          i++;
        } else code = 0xfffd; // Half of a pair is not a character.
      }
      if (code < 0x800) bytes[at++] = 0xc0 | (code >> 6);
      else {
        if (code < 0x10000) bytes[at++] = 0xe0 | (code >> 12);
        else {
          bytes[at++] = 0xf0 | (code >> 18);
          bytes[at++] = 0x80 | ((code >> 12) & 63);
        }
        bytes[at++] = 0x80 | ((code >> 6) & 63);
      }
      bytes[at++] = 0x80 | (code & 63);
    }
    this.#putU32(start, at - start - 4);
    this.#at = at;
  }
}

/** A sound that is heard in the frame. docs/contracts/scene-ops.md, "Audio record", describes the fields. */
export interface SoundRecord {
  source: SourcePosition | null;
  asset: string;
  localFrame: number;
  volume: number;
  monoVolume: number;
  playbackRate: number;
  looped: boolean;
  trimStart: number;
  trimEnd: number | null;
}

/** The finished message with these sounds, or null if it is too large. Written here for every writer, because there are few of them. */
export function withSounds(message: Uint8Array, sounds: readonly SoundRecord[]): Uint8Array | null {
  if (sounds.length > MAX_ITEMS) return null;
  const writer = new ScriptWriter(0);
  for (const sound of sounds) writer.sound(sound);
  const records = writer.records();
  // The message ends with the empty list.
  const length = message.length + (records?.length ?? MAX_BYTES);
  if (records === null || length > MAX_BYTES) return null;
  const bytes = new Uint8Array(length);
  bytes.set(message);
  bytes.set(records, message.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, length, true);
  view.setUint32(message.length - 4, sounds.length, true);
  return bytes;
}

export type SceneWriter = ScriptWriter;
export const SceneWriter: typeof ScriptWriter = NativeWriter ?? ScriptWriter;
