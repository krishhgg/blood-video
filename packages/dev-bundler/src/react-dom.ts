// What `import … from "react-dom"` gets: the two functions that make sense without a page. Everything else is an error.
// esbuild reports each missing name, also in `ReactDOM.createPortal`.
import { build, type Plugin } from "esbuild";
import { ANY_DECORATORS, loaderOf, withoutMark } from "./loader.ts";

export const REACT_DOM = "react-dom";
const PROVIDED = ["flushSync", "unstable_batchedUpdates"];
export const ONLY_THESE = `only ${PROVIDED.join(" and ")} work without a browser`;

/** `implementation` is a file of the writing API. */
export const reactDomFile = (implementation: string) => `export { ${PROVIDED.join(", ")} } from ${JSON.stringify(implementation)};\n`;

/**
 * Whether the file uses react-dom as a whole, as in `const { createPortal } = ReactDOM` or `export *`. Then esbuild cannot
 * tell the names. This bundles the file alone, with one more export in react-dom that nobody asks for by name. So it is in
 * the output only if the file needs everything. The answer is the position of the import, or null.
 */
export async function wholeImport(file: string, code: string): Promise<{ line: number; column: number } | null> {
  const alone: Plugin = {
    name: "react-dom-alone",
    setup({ onResolve, onLoad }) {
      onResolve({ filter: /.*/ }, ({ path, namespace }) => {
        // Without side effects, and named below, so that a file with `exports` in it does not get an empty shell of it.
        if (namespace === REACT_DOM) return { path: "mark", namespace: REACT_DOM, sideEffects: false };
        // esbuild adds the position of the import to the warning.
        return path === REACT_DOM ? { path: "names", namespace: REACT_DOM, warnings: [{ text: REACT_DOM }] } : { path, external: true };
      });
      onLoad({ filter: /.*/, namespace: REACT_DOM }, ({ path }) => ({
        contents: path === "mark" ? "export const bloodVideoEverything = 1;" : `export const ${PROVIDED.map((name) => `${name} = 1`).join(", ")};\nexport { bloodVideoEverything } from "mark";`,
      }));
    },
  };
  const { metafile, warnings } = await build({
    stdin: { contents: withoutMark(code), sourcefile: file, loader: loaderOf(file) },
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    jsx: "preserve",
    define: { "process.env.NODE_ENV": '"production"' },
    tsconfigRaw: ANY_DECORATORS,
    logLevel: "silent",
    logLimit: 0,
    plugins: [alone],
  });
  if (!Object.values(metafile.outputs).some(({ inputs }) => (inputs[`${REACT_DOM}:mark`]?.bytesInOutput ?? 0) > 0)) return null;
  const at = warnings.find(({ text }) => text === REACT_DOM)?.location;
  return at ? { line: at.line, column: Buffer.from(at.lineText).subarray(0, at.column).toString().length + 1 } : { line: 1, column: 1 };
}
