// Remotion's command gives a video the variables of .env and every REMOTION_… of the shell: https://www.remotion.dev/docs/env-variables.
// They do not reach the video here yet, so process.env.NAME is undefined, and the user is told. Only names leave this file. A
// value is often a secret, so none is kept, shown or written.
import { readFileSync } from "node:fs";
import { SourceMap, type SourceMapPayload } from "node:module";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { transform } from "esbuild";
import { byText, isInside } from "./assets.ts";
import { type Diagnostic, problem, type SourcePosition } from "./diagnostics.ts";
import { ANY_DECORATORS, loaderOf, readable } from "./loader.ts";
import { uncertainSetting } from "./output-settings.ts";
import { realPath } from "./real-path.ts";

/** The file that setDotEnvLocation names, or null if it cannot be told which one that is. */
export interface EnvLocation {
  path: string | null;
  at: SourcePosition;
}

/** Each name that Remotion would give a value, and where it is set. NODE_ENV has its own value in every bundle. */
function givenNames(root: string, path: string | undefined): Map<string, string> {
  const names = new Map<string, string>();
  const add = (name: string, from: string) => name !== "NODE_ENV" && !names.has(name) && names.set(name, from);
  // Only the first one that exists counts.
  for (const file of path === undefined ? [".env", ".env.local"] : [path]) {
    let text: string;
    try {
      text = readFileSync(resolve(root, file), "utf8");
    } catch {
      continue;
    }
    // Recorded with 4.0.550: a byte order mark, as some editors on Windows write it, is no part of the first name.
    for (const name of Object.keys(parseEnv(text.replace(/^\uFEFF/, "")))) add(name, path === undefined ? file : "the file of setDotEnvLocation");
    break;
  }
  for (const name of Object.keys(process.env)) if (name.startsWith("REMOTION_")) add(name, "the shell");
  return names;
}

/** A place that reads process.env. Without a name, it takes the whole object. */
export interface EnvRead {
  name: string | null;
  at: SourcePosition;
}

const NAME = /^(?:\??\.([\p{ID_Start}$_][\p{ID_Continue}$]*)|(?:\?\.)?\[(?:"([^"\\]*)"|'([^'\\]*)'|`([^`\\$]*)`)\])/u;
/** An assignment. A comparison is none, and `??=` reads first. */
const WRITTEN = /^=(?!=)/;
const PATTERN = /\{([^{}]*)\}=$/;

/** Where the file reads the global `process.env`. `code` is its readable() text, free of errors. */
export async function envReads(file: string, code: string): Promise<EnvRead[]> {
  if (!code.includes("process") || !code.includes("env")) return [];
  let mark = "bloodVideoEnv";
  while (code.includes(mark)) mark += "_";
  const output = await transform(code, {
    loader: loaderOf(file),
    define: { "process.env": mark, "globalThis.process.env": mark },
    jsx: "preserve",
    sourcemap: "external",
    tsconfigRaw: ANY_DECORATORS,
    minifyWhitespace: true,
    charset: "utf8",
    logLevel: "silent",
  });
  const map = new SourceMap(JSON.parse(output.map) as SourceMapPayload);
  return output.code.split("\n").flatMap((text, line) =>
    [...text.matchAll(new RegExp(`(?<![\\w$])${mark}(?![\\w$])`, "g"))].flatMap(({ index }): EnvRead[] => {
      const entry = map.findEntry(line, index);
      if (!("originalSource" in entry)) return [];
      const at = { file, line: entry.originalLine + 1, column: entry.originalColumn + 1 };
      const after = text.slice(index + mark.length);
      const found = NAME.exec(after);
      if (WRITTEN.test(after.slice(found?.[0].length ?? 0))) return [];
      if (found !== null) return [{ name: found.slice(1).find((one) => one !== undefined)!, at }];
      const pattern = PATTERN.exec(text.slice(0, index))?.[1];
      const names = pattern?.split(",").map((one) => /^([\p{ID_Start}$_][\p{ID_Continue}$]*)(?:[:=]|$)/u.exec(one)?.[1]);
      return names === undefined || names.includes(undefined) ? [{ name: null, at }] : names.map((name) => ({ name: name!, at }));
    }),
  );
}

const FIX = "Pass it to the composition as an input prop, or write it in the code if it is no secret.";
const warning = (feature: string, message: string, at: SourcePosition): Diagnostic => ({ ...problem("envVariable", feature, message, FIX, at), severity: "warning" });

/**
 * One warning for each variable that a file reads and Remotion would give, at its first place. `files` are in the bundle, and
 * `isOwn` tells the project's own from those of packages: only for its own is it said that they take all of process.env.
 */
export async function envProblems(root: string, files: readonly { file: string; isOwn: boolean }[], location: EnvLocation | null): Promise<Diagnostic[]> {
  // The names of a file outside of the project are not read. It is as if it could not be told which file it is.
  const path = location?.path ?? null;
  const isKnown = location === null || (path !== null && isInside(root, realPathOr(resolve(root, path))));
  const names = givenNames(root, isKnown ? (path ?? undefined) : "");
  if (names.size === 0 && isKnown) return [];
  const read = await Promise.all(
    files.map(async ({ file, isOwn }) => {
      const code = readable(readFileSync(resolve(root, file), "utf8"));
      // Most packages have none of the names, and then nothing is said about them.
      if (!isOwn && ![...names.keys()].some((name) => code.includes(name))) return [];
      return (await envReads(file, code)).map((one) => ({ ...one, isOwn }));
    }),
  );
  const found = new Map<string | null, Diagnostic>();
  let isAsked = false;
  for (const { name, at, isOwn } of read.flat()) {
    isAsked ||= isOwn && (name === null || (name !== "NODE_ENV" && !names.has(name)));
    if (found.has(name)) continue;
    const from = name === null ? undefined : names.get(name);
    if (name === null && isOwn && names.size > 0) {
      const places = [...new Set(names.values())].join(" and ");
      found.set(name, warning("process.env", `variables from ${places} do not reach the video, so they are missing in this object`, at));
    } else if (name !== null && from !== undefined) {
      found.set(name, warning(`process.env.${name}`, `this variable is set in ${from}, but it does not reach the video, so it is undefined here`, at));
    }
  }
  const uncertain = location !== null && !isKnown && isAsked ? [uncertainSetting("setDotEnvLocation", location.at)] : [];
  return [...uncertain, ...[...found].sort(([a], [b]) => byText(a ?? "", b ?? "")).map(([, one]) => one)];
}

function realPathOr(path: string): string {
  try {
    return realPath(path);
  } catch {
    return path;
  }
}
