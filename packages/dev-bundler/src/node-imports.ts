// What an ES module gets from a CommonJS file. In a package with "type": "module" the default import is all of
// module.exports, as in Node. Elsewhere it is exports.default if the file sets __esModule. esbuild looks at the "type" of
// the importing file, but not if a plugin has resolved that file, and our later builds do that with many files.
// So there, each such import goes through a small module. Its name ends in .mjs, which means the same as that "type".
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Metafile, OnResolveResult, Plugin } from "esbuild";
import type { Place } from "./strict-mode.ts";

type Inputs = Metafile["inputs"];

const NAMESPACE = "blood-video-node-imports";
const RESOLVING = Symbol("resolving");
/** The text of each of these modules. It must not be in the source map. */
export const NODE_IMPORT = 'export * from "file";\nexport { default } from "file";\n// blood-video-node-imports\n';

export const isNodeImport = (input: string): boolean => input.startsWith(`${NAMESPACE}:`);

/** The "type" in the nearest package.json. */
function typeAt(folder: string, known: Map<string, unknown>): unknown {
  if (known.has(folder)) return known.get(folder);
  const manifest = join(folder, "package.json");
  let type: unknown;
  if (existsSync(manifest)) {
    try {
      type = (JSON.parse(readFileSync(manifest, "utf8")) as { type?: unknown } | null)?.type;
    } catch {
      // esbuild has already said what is wrong with it.
    }
  } else if (folder !== dirname(folder)) type = typeAt(dirname(folder), known);
  known.set(folder, type);
  return type;
}

/**
 * A number for each file. Two files have the same one if each of them leads to the other. Reads the imports of a file once,
 * and does not call itself, so that a long chain of files does not fill the stack (Tarjan's algorithm).
 */
function circlesOf(inputs: Inputs): Map<string, number> {
  const circles = new Map<string, number>();
  const seen = new Map<string, number>();
  // Seen, but not in a circle yet.
  const open: string[] = [];
  const visit = (input: string) => {
    const at = seen.size;
    seen.set(input, at);
    open.push(input);
    return { input, at, lowest: at, next: 0, paths: (inputs[input]?.imports ?? []).filter(({ external }) => !external).map(({ path }) => path) };
  };
  for (const start of Object.keys(inputs)) {
    if (seen.has(start)) continue;
    const way = [visit(start)];
    for (let file = way.at(-1); file; file = way.at(-1)) {
      const path = file.paths[file.next++];
      if (path !== undefined) {
        const before = seen.get(path);
        if (before === undefined) way.push(visit(path));
        else if (!circles.has(path)) file.lowest = Math.min(file.lowest, before);
        continue;
      }
      way.pop();
      const importer = way.at(-1);
      if (importer) importer.lowest = Math.min(importer.lowest, file.lowest);
      if (file.lowest === file.at) for (const input of open.splice(open.lastIndexOf(file.input))) circles.set(input, file.at);
    }
  }
  return circles;
}

/**
 * `inputs` of the first build, with these modules between the files. All importers of a file share one, so that `import * as` gives
 * them the same object, as in Node. Only a file that the CommonJS file leads back to has its own: in such a circle, the shared
 * one may have started and not have its values yet.
 */
export function withNodeImports(inputs: Inputs, placeOf: (input: string) => Place): Inputs {
  const known = new Map<string, unknown>();
  const circles = circlesOf(inputs);
  const all: Inputs = { ...inputs };
  for (const [input, file] of Object.entries(inputs)) {
    // The names of .mjs and .cjs files say it themselves.
    if (file.format !== "esm" || !/\.[jt]sx?$/.test(input) || input.startsWith("data:") || placeOf(input).namespace !== "file") continue;
    const imports = file.imports.map((one) => {
      // Our own files and React never set __esModule. An empty file, for one that a package turns off, does not either.
      const isCommonJs = !one.external && one.kind !== "require-call" && inputs[one.path]?.format === "cjs" && !one.path.startsWith("(disabled):") && placeOf(one.path).namespace === "file";
      if (!isCommonJs || typeAt(placeOf(input).folder, known) !== "module") return one;
      const path = `${NAMESPACE}:${circles.get(input) === circles.get(one.path) ? `${input} imports ` : ""}${one.path}.mjs`;
      all[path] = { bytes: NODE_IMPORT.length, format: "esm", imports: [{ path: one.path, kind: "import-statement", original: "file" }] };
      return { ...one, path };
    });
    all[input] = { ...file, imports };
  }
  return all;
}

/** Puts these modules between the files. `inputs` comes from withNodeImports(). */
export function nodeImports(inputs: Inputs, nameOf: (namespace: string, path: string) => string): Plugin {
  const targets = new Map<string, OnResolveResult>();
  return {
    name: NAMESPACE,
    setup(build) {
      build.onResolve({ filter: /^file$/, namespace: NAMESPACE }, ({ importer }) => targets.get(importer));
      build.onLoad({ filter: /.*/, namespace: NAMESPACE }, () => ({ contents: NODE_IMPORT, loader: "js" }));
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, namespace, resolveDir, pluginData, with: attributes }) => {
        if (pluginData === RESOLVING) return undefined;
        const found = inputs[nameOf(namespace, importer)]?.imports.find((one) => one.original === path && one.kind === kind);
        if (found === undefined || !isNodeImport(found.path)) return undefined;
        const { errors, warnings: _, ...target } = await build.resolve(path, { kind, importer, namespace, resolveDir, with: attributes, pluginData: RESOLVING });
        if (errors.length > 0) return { errors };
        const name = found.path.slice(NAMESPACE.length + 1);
        targets.set(name, target);
        return { path: name, namespace: NAMESPACE, sideEffects: target.sideEffects };
      });
    },
  };
}
