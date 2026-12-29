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
 * tell the names. This bundles the file alone, and gives each import a react-dom of its own, with one more export that
 * nobody asks for by name. So it is in the output only if that import needs everything. The answer is the position of the
 * first one, or null. `code` is the file's readable() text.
 */
export async function wholeImport(file: string, code: string): Promise<{ line: number; column: number } | null> {
  // esbuild writes each import in one way, at the start of a line. Only names in braces can take several lines, and they
  // never ask for everything.
  const plain = await transform(code, { loader: loaderOf(file), sourcemap: "external", tsconfigRaw: ANY_DECORATORS, logLevel: "silent" });
  // The names must differ. If two `export *` give the same one, or the file has it itself, it is no export at all.
  let mark = "bloodVideoEverything";
  while (plain.code.includes(mark)) mark += "_";
  const places = new Map<string, number>();
  const marked = plain.code.replace(/^((?:im|ex)port .*from )"react-dom"/gm, (_, start: string, offset: number) => {
    const name = `${mark}${places.size}`;
    places.set(name, offset + start.length);
    return `${start}"${name}"`;
  });
  const alone: Plugin = {
    name: "react-dom-alone",
    setup({ onResolve, onLoad }) {
      onResolve({ filter: /.*/ }, ({ path, namespace }) => {
        // Without side effects, and named below, so that a file with `exports` in it does not get an empty shell of it.
        if (namespace === REACT_DOM) return { path, namespace: "mark", sideEffects: false };
        return places.has(path) ? { path, namespace: REACT_DOM } : { path, external: true };
      });
      onLoad({ filter: /.*/, namespace: "mark" }, ({ path }) => ({ contents: `export const ${path} = 1;` }));
      onLoad({ filter: /.*/, namespace: REACT_DOM }, ({ path }) => ({
        contents: `export const ${PROVIDED.map((name) => `${name} = 1`).join(", ")};\nexport { ${path} } from "${path}";`,
      }));
    },
  };
  const { metafile } = await build({
    stdin: { contents: marked },
    bundle: true,
    write: false,
    metafile: true,
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
    plugins: [alone],
  });
  const whole = [...places].find(([name]) => Object.values(metafile.outputs).some(({ inputs }) => (inputs[`mark:${name}`]?.bytesInOutput ?? 0) > 0));
  if (whole === undefined) return null;
  const before = plain.code.slice(0, whole[1]).split("\n");
  const entry = new SourceMap(JSON.parse(plain.map) as SourceMapPayload).findEntry(before.length - 1, before.at(-1)?.length ?? 0);
  if (!("originalLine" in entry)) throw new Error(`${file}: an import of react-dom has no position`);
  return { line: entry.originalLine + 1, column: entry.originalColumn + 1 };
}
