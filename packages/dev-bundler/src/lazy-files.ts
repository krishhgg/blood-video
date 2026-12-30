// esbuild 0.28.2 can leave a value undefined without a word. An ES module that some import() or require() loads runs only
// when it is asked for. If a package says that it has no side effects, esbuild goes straight to the file that has a name and
// drops the files that only pass it on, and with them the line that would have run that file.
// So when there are such files, everything is bundled again, and the files between count as files with side effects.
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

  const importers = new Map(Object.keys(inputs).map((input): [string, string[]] => [input, []]));
  for (const input of importers.keys()) for (const path of modules(input, (kind) => kind === "import-statement")) importers.get(path)?.push(input);
  const found = new Set([...lazy].flatMap((path) => importers.get(path) ?? []));
  for (const path of found) for (const importer of importers.get(path) ?? []) found.add(importer);
  return found;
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
