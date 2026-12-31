// In Remotion each style sheet gets its place in the page when the module that imports it runs. Ours are all in styles.css, so
// the script cannot see when that would be. So a small module between the two calls `bloodVideoCssImported` at that moment.
import type { Metafile, OnResolveResult, Plugin } from "esbuild";

type Inputs = Metafile["inputs"];

const NAMESPACE = "blood-video-css-marks";
const RESOLVING = Symbol("resolving");
/**
 * The text of each of these modules. It must not be in the source map. As a CommonJS module it passes on the class names of a CSS
 * module to each kind of import, and esbuild never goes past it to the file behind.
 */
export const CSS_MARK = 'globalThis.bloodVideoCssImported?.();\nmodule.exports = require("file");\n// blood-video-css-marks\n';

export const isCssMark = (input: string): boolean => input.startsWith(`${NAMESPACE}:`);

/** The style sheets that a script imports and that have rules, of their own or by an `@import`. `withRules` has the inputs that are in the styles. */
export function markedSheets(inputs: Inputs, withRules: ReadonlySet<string>): Set<string> {
  const kinds = new Set(["import-statement", "require-call", "dynamic-import"]);
  const sheets = new Set<string>();
  const isSheet = (input: string) => /\.css$/.test(input) || /^<?data:text\/css[;,]/.test(input);
  for (const [input, { imports }] of Object.entries(inputs)) {
    if (isSheet(input)) continue;
    for (const { path, kind, external } of imports) if (!external && kinds.has(kind) && isSheet(path)) sheets.add(path);
  }
  for (const sheet of sheets) {
    // A Set also visits what is added on the way, and a circle ends.
    const all = new Set([sheet]);
    for (const one of all) for (const { path, kind, external } of inputs[one]?.imports ?? []) if (!external && kind === "import-rule") all.add(path);
    if (![...all].some((one) => withRules.has(one))) sheets.delete(sheet);
  }
  return sheets;
}

/**
 * Puts these modules before the `sheets`. All importers of a sheet share one, so it runs once. A later plugin may ask for the same
 * file in turn, with the data `asked`. Without an end here, the two would ask each other for ever.
 */
export function cssMarks(sheets: ReadonlySet<string>, inputs: Inputs, nameOf: (namespace: string, path: string) => string, asked: symbol): Plugin {
  const targets = new Map<string, OnResolveResult>();
  return {
    name: NAMESPACE,
    setup(build) {
      build.onResolve({ filter: /^file$/, namespace: NAMESPACE }, ({ importer }) => targets.get(importer));
      build.onLoad({ filter: /.*/, namespace: NAMESPACE }, () => ({ contents: CSS_MARK, loader: "js" }));
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, namespace, resolveDir, pluginData, with: attributes }) => {
        if (pluginData === RESOLVING || pluginData === asked) return undefined;
        const found = inputs[nameOf(namespace, importer)]?.imports.find((one) => one.original === path && one.kind === kind);
        if (found === undefined || kind === "import-rule" || !sheets.has(found.path)) return undefined;
        const target = await build.resolve(path, { kind, importer, namespace, resolveDir, with: attributes, pluginData: RESOLVING });
        if (target.errors.length > 0) return { errors: target.errors };
        targets.set(found.path, { path: target.path, namespace: target.namespace, suffix: target.suffix, pluginData: target.pluginData });
        return { path: found.path, namespace: NAMESPACE, sideEffects: target.sideEffects };
      });
    },
  };
}
