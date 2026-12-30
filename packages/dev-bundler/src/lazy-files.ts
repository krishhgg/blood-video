// esbuild 0.28.2 can leave a value undefined without a word. An ES module that some import() or require() loads runs only
// when it is asked for. If a package says that it has no side effects, esbuild goes straight to the file that has a name and
// drops the files that only pass it on, and with them the line that would have run that file.
// So when there are such files, everything is bundled again, and the files between count as files with side effects.
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Metafile, Plugin } from "esbuild";
import type { Place } from "./strict-mode.ts";

type Inputs = Metafile["inputs"];

/** The files that import, by a statement, an ES module that may run later. */
export function leadToLazyFiles(inputs: Inputs): Set<string> {
  const modules = (input: string, isWanted: (kind: string) => boolean) =>
    (inputs[input]?.imports ?? []).filter(({ kind, external, path }) => !external && isWanted(kind) && inputs[path]?.format === "esm").map(({ path }) => path);
  const lazy = new Set(Object.keys(inputs).flatMap((input) => modules(input, (kind) => kind === "dynamic-import" || kind === "require-call")));
  // A Set also visits what is added on the way.
  for (const input of lazy) for (const path of modules(input, () => true)) lazy.add(path);

  const importers = new Map<string, string[]>();
  for (const input of Object.keys(inputs)) {
    for (const path of modules(input, (kind) => kind === "import-statement")) importers.set(path, [...(importers.get(path) ?? []), input]);
  }
  const found = new Set([...lazy].flatMap((path) => importers.get(path) ?? []));
  for (const path of found) for (const importer of importers.get(path) ?? []) found.add(importer);
  return found;
}

/**
 * Whether keepFiles() would change what one of the files gets. A file that a plugin resolves loses the "type" of its package,
 * and with "module" the default import of a CommonJS file is all of module.exports, also if that has __esModule.
 */
export function dependOnType(files: ReadonlySet<string>, inputs: Inputs, placeOf: (input: string) => Place): boolean {
  const next = (input: string) => (inputs[input]?.imports ?? []).filter(({ path }) => inputs[path]?.format === "cjs" && !path.startsWith("(disabled):")).map(({ path }) => path);
  for (const file of files) {
    // Our own files are always resolved by a plugin.
    if (placeOf(file).namespace !== "file" || !/\.[jt]sx?$/.test(file) || next(file).length === 0 || typeAt(placeOf(file).folder) !== "module") continue;
    const reached = new Set(next(file));
    for (const input of reached) {
      if (readFileSync(join(placeOf(input).folder, basename(placeOf(input).path)), "utf8").includes("__esModule")) return true;
      for (const other of next(input)) reached.add(other);
    }
  }
  return false;
}

/** The "type" in the nearest package.json. */
function typeAt(folder: string): unknown {
  const manifest = join(folder, "package.json");
  if (existsSync(manifest)) {
    try {
      return (JSON.parse(readFileSync(manifest, "utf8")) as { type?: unknown } | null)?.type;
    } catch {
      return undefined; // esbuild has already said what is wrong with it.
    }
  }
  return folder === dirname(folder) ? undefined : typeAt(dirname(folder));
}

/** Keeps the `files` that something imports. esbuild still drops the parts of them that nothing uses. */
export const keepFiles = (files: ReadonlySet<string>, inputs: Inputs, nameOf: (namespace: string, path: string) => string, placeOf: (input: string) => Place): Plugin => ({
  name: "blood-video-lazy-files",
  setup(build) {
    build.onResolve({ filter: /.*/ }, ({ path, kind, importer, namespace }) => {
      const found = inputs[nameOf(namespace, importer)]?.imports.find((one) => one.original === path && one.kind === kind);
      if (found === undefined || !files.has(found.path)) return undefined;
      const { path: file, namespace: place } = placeOf(found.path);
      return { path: file, namespace: place, sideEffects: true };
    });
  },
});
