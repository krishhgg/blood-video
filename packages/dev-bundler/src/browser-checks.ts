// `typeof fetch` is "undefined" in a video, without an error, so the code for a browser is left out in silence. It is the same
// for `"fetch" in globalThis` and `globalThis.navigator`, and for every other name that only a browser has.
// esbuild replaces only the global, not a local variable, a string, a comment or a type. The name that it puts there is not in
// the file, so it can be found in the output, and the source map says where it was written.
import { SourceMap, type SourceMapPayload } from "node:module";
import { LOOKED_FOR, MISSING_NAMES } from "@blood-video/api/browser-names";
import { transform } from "esbuild";
import type { SourcePosition } from "./diagnostics.ts";
import { ANY_DECORATORS, loaderOf } from "./loader.ts";

/** Not those that the render answers as a browser does, or warns about itself with --strict-time. It also hears npm packages. */
const ASKED_FOR = MISSING_NAMES.filter((name) => !LOOKED_FOR.includes(name));

export interface Question {
  name: string;
  form: "typeof" | "in" | "read";
  at: SourcePosition;
}
export interface Answers {
  /** The first question for each name, in the order of the file. */
  asks: Question[];
  /** Names that the file gives a value itself. */
  sets: string[];
}

/** Then more is read from the value: `typeof fetch.name` is no question, it throws when it runs. */
const GOES_ON = /^(?:[\w$.[(`]|\?\.(?!\d))/;
/** `&&=` is a question: it gives a missing name no value. */
const IS_SET = /^(?:(?:\*\*|<<|>>>?|\|\||\?\?|[-+*/%&|^])?=(?![=>])|\+\+|--)/;

/** What the file asks about the browser's globals. `code` is its readable() text, free of errors. */
export async function browserChecks(file: string, code: string): Promise<Answers> {
  const names = code.includes("typeof") || code.includes("globalThis") ? ASKED_FOR.filter((name) => code.includes(name)) : [];
  if (names.length === 0) return { asks: [], sets: [] };
  let mark = "bloodVideoNo";
  while (code.includes(mark)) mark += "_";
  const output = await transform(code, {
    loader: loaderOf(file),
    define: Object.fromEntries([["globalThis", `${mark}$`], ...names.flatMap((name) => [[name, `${mark}$own$${name}`], [`globalThis.${name}`, `${mark}$of$${name}`]])]),
    jsx: "preserve",
    sourcemap: "external",
    tsconfigRaw: ANY_DECORATORS,
    // Without comments, which may be anywhere.
    minifyWhitespace: true,
    logLevel: "silent",
  });
  const map = new SourceMap(JSON.parse(output.map) as SourceMapPayload);
  const asks = new Map<string, Question>();
  const sets = new Set<string>();
  // `globalThis.window` can become `(0,name)`. Any other bracket after the name is one of the code around it.
  const one = `${mark}\\$(own|of)\\$(\\w+)`;
  const uses = new RegExp(`(\\b(?:typeof|delete) ?|\\+\\+|--)?(?:\\(0,${one}\\)|${one})`, "g");
  const keys = new RegExp(`(\\+)?(["'\`])(\\w+)\\2in ${mark}\\$(?![\\w$])`, "g");
  const defined = new RegExp(`\\.defineProperty\\(${mark}\\$,(["'\`])(\\w+)\\1`, "g");
  for (const [line, text] of output.code.split("\n").entries()) {
    const found: { name: string; form: Question["form"]; index: number }[] = [];
    for (const { 0: all, 1: before = "", 2: inner, 3: innerName = "", 4: from = inner, 5: name = innerName, index } of text.matchAll(uses)) {
      const after = text.slice(index + all.length, index + all.length + 4);
      if (before.startsWith("typeof") && !GOES_ON.test(after)) found.push({ name, form: "typeof", index });
      else if (from === "own" || before.startsWith("delete")) continue;
      else if (/^[-+]/.test(before) || IS_SET.test(after)) sets.add(name);
      else found.push({ name, form: "read", index });
    }
    for (const { 0: all, 1: plus, 3: name = "", index } of text.matchAll(keys)) {
      if (plus === undefined && names.includes(name) && !GOES_ON.test(text.slice(index + all.length))) found.push({ name, form: "in", index });
    }
    for (const { 2: name = "" } of text.matchAll(defined)) sets.add(name);
    for (const { name, form, index } of found.sort((a, b) => a.index - b.index)) {
      const entry = map.findEntry(line, index);
      if (!asks.has(name) && "originalSource" in entry) asks.set(name, { name, form, at: { file, line: entry.originalLine + 1, column: entry.originalColumn + 1 } });
    }
  }
  return { asks: [...asks.values()], sets: [...sets] };
}
