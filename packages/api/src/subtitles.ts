// The four functions of @remotion/captions for subtitle files. "Docs" is a page of https://www.remotion.dev/docs/captions, and "recorded" is a
// call in test/observed-subtitles.json, made with version 4.0.552.
import type { Caption } from "./captions.ts";
import { refuse } from "./problem.ts";

/** Recorded: every byte order mark at the start is left out, and a line may end with \r\n, \r or \n. */
const linesOf = (input: string): string[] => input.replace(/^\ufeff+/, "").replace(/\r\n?/g, "\n").split("\n");

/** Docs, parse-srt and parse-vtt: confidence 1, and the time in the middle. */
const captionOf = (text: string, startMs: number, endMs: number): Caption => ({ text, startMs, endMs, timestampMs: (startMs + endMs) / 2, confidence: 1 });

const wrongTime = (name: string, time: string, line: number): Error => new Error(`${name}: ${JSON.stringify(time)} in line ${line} is not a time`);
/** Recorded: in each part, what follows the number does not matter. Remotion returns NaN for a part without a number, and such a caption would never be seen. */
function milliseconds(name: string, parts: readonly string[], ms: string, time: string, line: number): number {
  const all = parts.reduce((sum, part) => sum * 60 + parseInt(part, 10), 0) * 1000 + parseInt(ms, 10);
  if (Number.isNaN(all)) refuse("apiPart", `${name}()`, `${JSON.stringify(time)} in line ${line} is not a time, and Remotion would return a caption at the time NaN`, "Correct the time in the file.");
  return all;
}

/** Recorded: hours, minutes, and seconds with a comma or a point and the milliseconds. */
function srtTime(time: string, line: number): number {
  const [hours, minutes, rest] = time.split(":") as [string, string?, string?];
  const [seconds, ms] = (rest ?? "").split(/[,.]/) as [string, string?];
  if (!hours || !minutes || !seconds.trim() || !ms?.trim()) throw wrongTime("parseSrt", time, line);
  return milliseconds("parseSrt", [hours, minutes, seconds], ms, time, line);
}

function tolerantSrt(lines: readonly string[]): Caption[] {
  const captions: Caption[] = [];
  let current: Caption | null = null;
  let mayBegin = true;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const timing = lines[index + 1];
    // Docs, input: a cue needs a blank line before it. Recorded: the first one does not.
    if (mayBegin && /^\d+$/.test(line.trim()) && timing?.includes(" --> ")) {
      const [start, end] = timing.split(" --> ") as [string, string];
      index++;
      current = captionOf("", srtTime(start, index + 1), srtTime(end, index + 1));
      captions.push(current);
      mayBegin = false;
    } else if (current !== null) {
      mayBegin = line.trim() === "";
      // Recorded: a blank line takes away the spaces around the text so far. Text after it goes on without a line break.
      current.text = mayBegin ? current.text.trim() : `${current.text}${line}\n`;
    }
  }
  for (const one of captions) one.text = one.text.trimEnd();
  return captions;
}

const STRICT_TIME = /^(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})$/;
/** Docs, strict: "align:start position:0%" and "X1:100 X2:200 Y1:300 Y2:400". Recorded: these names and no others, and only the last four need a number. */
const SETTING = /^(?:(?:align|line|position|size|vertical):\S+|[XY][12]:\d+)$/;

/** Docs, strict: it rejects what the tolerant way leaves out, with the cue and the line in the error. */
function strictSrt(lines: readonly string[]): Caption[] {
  const captions: Caption[] = [];
  const isBlank = (index: number) => lines[index]!.trim() === "";
  for (let index = 0; index < lines.length; ) {
    if (isBlank(index)) {
      index++;
      continue;
    }
    const wrong = (what: string, line: number): Error => new Error(`parseSrt: cue ${captions.length + 1}, line ${line + 1}: ${what}`);
    if (!/^\d+$/.test(lines[index]!.trim())) throw wrong("expected the number of a cue", index);
    const at = index + 1;
    const [start, arrow, end, ...settings] = (lines[at] ?? "").trim().split(/\s+/);
    const times = [start, end].map((time) => STRICT_TIME.exec(time ?? ""));
    if (arrow !== "-->" || times.includes(null)) throw wrong("expected two times such as 00:00:01,000 --> 00:00:02,000", at);
    const unknown = settings.find((one) => !SETTING.test(one));
    if (unknown !== undefined) throw wrong(`unexpected ${JSON.stringify(unknown)} after the times`, at);
    const [startMs, endMs] = times.map((time) => milliseconds("parseSrt", time!.slice(1, 4), time![4]!, time![0], at + 1)) as [number, number];
    if (endMs < startMs) throw wrong("the end is before the start", at);
    index = at + 1;
    while (index < lines.length && !isBlank(index)) index++;
    if (index === at + 1) throw wrong("the cue has no text", at);
    captions.push(captionOf(lines.slice(at + 1, index).join("\n").trimEnd(), startMs, endMs));
  }
  if (captions.length === 0) throw new Error("parseSrt: the file has no cue");
  return captions;
}

/** Docs, parse-srt. */
export function parseSrt({ input, strict }: { input: string; strict?: boolean }): { captions: Caption[] } {
  const lines = linesOf(input);
  return { captions: strict ? strictSrt(lines) : tolerantSrt(lines) };
}

/** Docs, parse-vtt: "HH:MM:SS.mmm and the shorter MM:SS.mmm form, and a comma may be used". Recorded: here too, none may be empty. */
function vttTime(time: string, line: number): number {
  const parts = time.split(":");
  const [seconds, ms] = parts.pop()!.split(/[,.]/) as [string, string?];
  if (parts.length < 1 || parts.length > 2 || !ms || seconds === "" || parts.includes("")) throw wrongTime("parseVtt", time, line);
  return milliseconds("parseVtt", [...parts, seconds], ms, time, line);
}

const REFERENCES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f" };
/** Docs, parse-vtt: these and numbers, and "other or invalid references are left unchanged". Recorded: 0, halves of a pair and too large ones are invalid. */
const decoded = (text: string): string =>
  text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp|lrm|rlm)|#(\d+)|#[xX]([\da-fA-F]+));/g, (all, name?: string, decimal?: string, hexadecimal?: string) => {
    if (name !== undefined) return REFERENCES[name]!;
    const code = decimal === undefined ? parseInt(hexadecimal!, 16) : parseInt(decimal, 10);
    return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? all : String.fromCodePoint(code);
  });

/** Every `<` before the last `>` is a part of a tag, and none after it. So no search goes on to the end of the text in vain. */
function withoutTags(text: string): string {
  const end = text.lastIndexOf(">") + 1;
  return text.slice(0, end).replace(/<[^>]*>/g, "") + text.slice(end);
}

export interface ParseVttInput {
  input: string;
}
export interface ParseVttOutput {
  captions: Caption[];
}
/** Docs, parse-vtt. */
export function parseVtt({ input }: ParseVttInput): ParseVttOutput {
  const lines = linesOf(input);
  // Docs: the header is optional, and the rest of its line is ignored. Recorded: only in the first line.
  if (/^[ \t]*WEBVTT/.test(lines[0]!)) lines[0] = "";
  const captions: Caption[] = [];
  for (let index = 0; index < lines.length; index++) {
    // Docs: these blocks are skipped. Recorded: up to a line that is empty or has only spaces, also if other lines are before the word.
    if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(lines[index]!)) {
      while (index < lines.length && lines[index]!.trim() !== "") index++;
      continue;
    }
    // Docs: "A cue may be preceded by an optional identifier". Recorded: every line without an arrow is ignored here.
    if (!lines[index]!.includes("-->")) continue;
    const [start, end] = lines[index]!.split("-->") as [string, string];
    const line = ++index;
    // Docs: "A cue ends at the first empty line". Recorded: one with only spaces is not empty.
    while (index < lines.length && lines[index] !== "") index++;
    const text = lines.slice(line, index);
    // Docs: "Padding lines containing only spaces or tabs around a multiline cue" are ignored. Recorded: one line always stays, the last one.
    const first = text.findIndex((one) => !/^[ \t]*$/.test(one));
    while (first >= 0 && /^[ \t]*$/.test(text.at(-1)!)) text.pop();
    // Docs: references "are decoded after tags are removed".
    captions.push(captionOf(decoded(withoutTags(text.slice(first).join("\n"))), vttTime(start.trim(), line), vttTime(end.trim().split(/\s/)[0]!, line)));
  }
  return { captions };
}

/** Docs, serialize-srt and serialize-vtt: a word with pageBreakAfter ends its cue, and lines without words are ignored. */
const cuesOf = (lines: readonly (readonly Caption[])[]): Caption[][] =>
  lines.flatMap((line) => {
    const cues: Caption[][] = [[]];
    for (const word of line) {
      cues.at(-1)!.push(word);
      if (word.pageBreakAfter) cues.push([]);
    }
    return cues.filter((cue) => cue.length > 0);
  });

/** Recorded: rounded down to whole milliseconds, and more than 99 hours get more digits. */
function clock(name: string, time: number, comma: string): string {
  const ms = Math.floor(time);
  if (!(ms >= 0 && ms < Infinity)) refuse("apiPart", `${name}()`, `the time ${time} cannot be written, and Remotion would write a file that players cannot read`, "Give each caption a startMs and an endMs of 0 or more.");
  const two = (value: number) => String(Math.floor(value)).padStart(2, "0");
  return `${two(ms / 3_600_000)}:${two((ms / 60_000) % 60)}:${two((ms / 1000) % 60)}${comma}${String(ms % 1000).padStart(3, "0")}`;
}
/** Docs: from the start of the first word to the end of the last one. */
const timing = (name: string, cue: readonly Caption[], comma: string): string => `${clock(name, cue[0]!.startMs, comma)} --> ${clock(name, cue.at(-1)!.endMs, comma)}`;
const textOf = (cue: readonly Caption[]): string => cue.map(({ text }) => text).join("");

export interface SerializeVttInput {
  lines: Caption[][];
}
/** Docs, serialize-srt. */
export const serializeSrt = ({ lines }: { lines: Caption[][] }): string =>
  cuesOf(lines).map((cue, index) => `${index + 1}\n${timing("serializeSrt", cue, ",")}\n${textOf(cue)}`).join("\n\n");

const ESCAPED: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
/** Docs, serialize-vtt: the header, a line break after each cue, and line breaks in a text as "&#10;". */
export const serializeVtt = ({ lines }: SerializeVttInput): string =>
  `WEBVTT\n\n${cuesOf(lines).map((cue) => `${timing("serializeVtt", cue, ".")}\n${textOf(cue).replace(/[&<>]/g, (one) => ESCAPED[one]!).replace(/\r\n?|\n/g, "&#10;")}\n`).join("\n")}`;
