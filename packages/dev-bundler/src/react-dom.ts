// What `import … from "react-dom"` gets: the two functions that make sense without a page. Everything else is an error.
// esbuild reports each missing name, also in `ReactDOM.createPortal`.
import { build, type Plugin } from "esbuild";

export const REACT_DOM = "react-dom";
const PROVIDED = ["flushSync", "unstable_batchedUpdates"];
export const ONLY_THESE = `only ${PROVIDED.join(" and ")} work without a browser`;

/** `implementation` is a file of the writing API. */
export const reactDomFile = (implementation: string) => `export { ${PROVIDED.join(", ")} } from ${JSON.stringify(implementation)};\n`;

/**
 * Whether the file uses react-dom as an object, as in `const { createPortal } = ReactDOM`. Then esbuild cannot tell the names.
 * This bundles the file alone, with a default export in react-dom. Asking for that by name is an error already, and
 * `export *` leaves it out. So it is in the output only if the file needs the object with everything in it.
 */
export async function usesWholeObject(file: string): Promise<boolean> {
  const alone: Plugin = {
    name: "react-dom-alone",
    setup({ onResolve, onLoad }) {
      onResolve({ filter: /.*/ }, ({ path, kind, namespace }) => {
        if (kind === "entry-point") return undefined;
        if (namespace === REACT_DOM) return { path: "default", namespace: REACT_DOM };
        return path === REACT_DOM ? { path: "names", namespace: REACT_DOM } : { path, external: true };
      });
      onLoad({ filter: /.*/, namespace: REACT_DOM }, ({ path }) => ({
        contents: path === "default" ? "export default 1;" : `export const ${PROVIDED.map((name) => `${name} = 1`).join(", ")};\nexport { default } from "default";`,
      }));
    },
  };
  const { metafile } = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    jsx: "preserve",
    loader: { ".js": "jsx" },
    // As the project may have it. Decorators on parameters need this.
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
    logLevel: "silent",
    plugins: [alone],
  });
  return Object.values(metafile.outputs).some(({ inputs }) => (inputs[`${REACT_DOM}:default`]?.bytesInOutput ?? 0) > 0);
}
