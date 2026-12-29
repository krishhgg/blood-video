// What `import … from "react-dom"` gets: the two functions that make sense without a page. Everything else is an error.
// esbuild reports each missing name, also in `ReactDOM.createPortal`.
import { SourceMap, type SourceMapPayload } from "node:module";
import { build, type Plugin, transform } from "esbuild";
import { ANY_DECORATORS, loaderOf } from "./loader.ts";

export const REACT_DOM = "react-dom";
const PROVIDED = ["flushSync", "unstable_batchedUpdates"];
export const ONLY_THESE = `only ${PROVIDED.join(" and ")} work without a browser`;

/** `implementation` is a file of the writing API. */
export const reactDomFile = (implementation: string) => `export { ${PROVIDED.join(", ")} } from ${JSON.stringify(implementation)};\n`;

/**
 * Whether the file uses react-dom as a whole, as in `const { createPortal } = ReactDOM` or `export *`. Then esbuild cannot
 * tell the names. This bundles the file alone, with one more export in react-dom that nobody asks for by name. So it is in
 * the output only if the file needs everything. The answer is the position of the import, or null. `code` is the file's readable() text.
 */
export async function wholeImport(file: string, code: string): Promise<{ line: number; column: number } | null> {
  const alone: Plugin = {
    name: "react-dom-alone",
    setup({ onResolve, onLoad }) {
      onResolve({ filter: /.*/ }, ({ path, namespace }) => {
        // Without side effects, and named below, so that a file with `exports` in it does not get an empty shell of it.
        if (namespace === REACT_DOM) return { path: "mark", namespace: REACT_DOM, sideEffects: false };
        return path === REACT_DOM ? { path: "names", namespace: REACT_DOM } : { path, external: true };
      });
      onLoad({ filter: /.*/, namespace: REACT_DOM }, ({ path }) => ({
        contents: path === "mark" ? "export const bloodVideoEverything = 1;" : `export const ${PROVIDED.map((name) => `${name} = 1`).join(", ")};\nexport { bloodVideoEverything } from "mark";`,
      }));
    },
  };
  const { metafile } = await build({
    stdin: { contents: code, sourcefile: file, loader: loaderOf(file) },
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    jsx: "preserve",
    define: { "process.env.NODE_ENV": '"production"' },
    tsconfigRaw: ANY_DECORATORS,
    logLevel: "silent",
    plugins: [alone],
  });
  if (!Object.values(metafile.outputs).some(({ inputs }) => (inputs[`${REACT_DOM}:mark`]?.bytesInOutput ?? 0) > 0)) return null;
  return whereWhole(file, code);
}

/** The place of the `export *`, or else of the first import of an object. esbuild prints each on a line of its own, in one way of writing. */
async function whereWhole(file: string, code: string): Promise<{ line: number; column: number }> {
  const output = await transform(code, { loader: loaderOf(file), jsx: "preserve", sourcemap: "external", tsconfigRaw: ANY_DECORATORS, logLevel: "silent" });
  const lines = output.code.split("\n");
  const from = `from "${REACT_DOM}";`;
  const line = [/^export \*/, /^import .*\* as /].map((start) => lines.findIndex((text) => start.test(text) && text.endsWith(from))).find((index) => index !== -1);
  const start = { line: 1, column: 1 };
  if (line === undefined) return start;
  const entry = new SourceMap(JSON.parse(output.map) as SourceMapPayload).findEntry(line, (lines[line]?.length ?? 0) - from.length + "from ".length);
  return "originalLine" in entry ? { line: entry.originalLine + 1, column: entry.originalColumn + 1 } : start;
}
