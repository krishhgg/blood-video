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
 * the output only if the file needs everything. The answer is the position of the first import that does, or null. `code` is
 * the file's readable() text.
 */
export async function wholeImport(file: string, code: string): Promise<{ line: number; column: number } | null> {
  const loader = loaderOf(file);
  // esbuild prints each import on a line of its own, in one way of writing. There each gets a react-dom of its own.
  const plain = await transform(code, { loader, jsx: "preserve", sourcemap: "external", tsconfigRaw: ANY_DECORATORS, logLevel: "silent" });
  const lines = plain.code.split("\n").map((text, line) => text.replace(/^((?:im|ex)port .*from )"react-dom"/, `$1"${REACT_DOM}:${line}"`));
  const alone: Plugin = {
    name: "react-dom-alone",
    setup({ onResolve, onLoad }) {
      onResolve({ filter: /.*/ }, ({ path, namespace }) => {
        // Without side effects, and named below, so that a file with `exports` in it does not get an empty shell of it.
        if (namespace === REACT_DOM) return { path, namespace: "mark", sideEffects: false };
        return /^react-dom(:\d+)?$/.test(path) ? { path: path.slice(REACT_DOM.length + 1) || "0", namespace: REACT_DOM } : { path, external: true };
      });
      onLoad({ filter: /.*/, namespace: "mark" }, () => ({ contents: "export const bloodVideoEverything = 1;" }));
      onLoad({ filter: /.*/, namespace: REACT_DOM }, ({ path }) => ({
        contents: `export const ${PROVIDED.map((name) => `${name} = 1`).join(", ")};\nexport { bloodVideoEverything } from "${path}";`,
      }));
    },
  };
  const { metafile } = await build({
    stdin: { contents: lines.join("\n"), sourcefile: file, loader },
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
  const marked = Object.values(metafile.outputs).flatMap(({ inputs }) =>
    Object.entries(inputs).flatMap(([path, { bytesInOutput }]) => (path.startsWith("mark:") && bytesInOutput > 0 ? [Number(path.slice("mark:".length))] : [])),
  );
  if (marked.length === 0) return null;
  const line = Math.min(...marked);
  const column = plain.code.split("\n")[line]?.lastIndexOf(`"${REACT_DOM}"`) ?? 0;
  const entry = new SourceMap(JSON.parse(plain.map) as SourceMapPayload).findEntry(line, Math.max(column, 0));
  return "originalLine" in entry ? { line: entry.originalLine + 1, column: entry.originalColumn + 1 } : { line: 1, column: 1 };
}
