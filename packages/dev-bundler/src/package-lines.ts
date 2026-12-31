// Which lines of the script come from which package. While a frame runs, the API looks up who called Math.random() or a clock:
// a package gets a warning and the project an error. So a line that is missing here counts as the project's own.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { SourceMapPayload } from "node:module";
import { isInside, toPosix } from "./assets.ts";
import { isPackageName } from "./not-found.ts";
import { sourcePath, sourcesOfLines } from "./source-map.ts";

/** The first and the last line, from 1, and the package's name. Null is code that only calls others: React, our API, and what the bundler makes up. */
export type PackageLines = [first: number, last: number, name: string | null];

/** Code of these runs the project's functions, so it is never the one to blame, whoever installed it. */
const CALLERS = new Set(["react", "react-reconciler", "scheduler", "@blood-video/api"]);

/** The name of the package that a file is installed in, or undefined for the project's own. esbuild gives real paths, so a linked workspace package is not installed. */
export function packageOf(file: string, entry: string): string | null | undefined {
  const folder = /^.*\/node_modules\/(@[^/]+\/)?[^/]+(?=\/)/.exec(toPosix(file))?.[0];
  // The project itself may lie in a node_modules folder.
  if (folder === undefined || isInside(folder, entry)) return undefined;
  let name: unknown;
  try {
    name = (JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown }).name;
  } catch {
    // Missing, or not JSON. The folder has a name too.
  }
  // The name comes up in messages, so it has to be one.
  const text: string = isPackageName(name) ? name : folder.slice(folder.lastIndexOf("/node_modules/") + "/node_modules/".length);
  return CALLERS.has(text) ? null : text;
}

/** `starts` are the lines, from 0, where the output of a build starts. esbuild puts its helpers there, before the first file. */
export function packageLines(map: SourceMapPayload, starts: readonly number[], fileOf: (source: string) => string | null | undefined, entry: string): PackageLines[] {
  const folders = new Map<string, string | null | undefined>();
  const owners = map.sources.map((source) => {
    const path = source === null ? null : sourcePath(source);
    const file = path === null ? undefined : fileOf(path);
    if (typeof file !== "string") return file;
    // Reading a manifest for each file would be slow.
    const folder = dirname(file);
    if (!folders.has(folder)) folders.set(folder, packageOf(file, entry));
    return folders.get(folder);
  });
  const found: PackageLines[] = [];
  let [helpers, previous] = [false, -1];
  for (const [line, sources] of sourcesOfLines(map.mappings).entries()) {
    if (starts.includes(line)) helpers = true;
    if (sources.length > 0) helpers = false;
    else if (!helpers) continue;
    const names = helpers ? [null] : sources.map((source) => owners[source]);
    const name = names[0];
    // One line never has two files. If it had, it would count as the project's.
    if (name === undefined || names.some((other) => other !== name)) {
      previous = -1;
      continue;
    }
    const last = found.at(-1);
    // Lines without a position may be left out only between two lines of one file.
    const source = helpers ? -1 : (sources[0] ?? -1);
    if (last !== undefined && last[2] === name && (last[1] === line || (source !== -1 && source === previous))) last[1] = line + 1;
    else found.push([line + 1, line + 1, name]);
    previous = source;
  }
  return found;
}
