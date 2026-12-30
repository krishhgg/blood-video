import type { Loader } from "esbuild";

/** How the build reads a file of code: besides .jsx and .tsx, only .js may have JSX. */
export const loaderOf = (file: string): Loader => (file.endsWith(".tsx") ? "tsx" : /\.[cm]?ts$/.test(file) ? "ts" : /\.[cm]js$/.test(file) ? "js" : "jsx");
/** The source map that readable() gives a file. */
export const EMPTY_MAP = "\n//# sourceMappingURL=data:application/json,{}";
/**
 * The text of a file as esbuild gets it. A byte order mark would shift the positions in the first line. A source map in the
 * file would replace its name by names of other files, which need not exist, and could make it look like another package.
 */
export function readable(code: string): string {
  const text = code.replace(/^\uFEFF/, "");
  // esbuild takes the last such comment. So the text itself stays as it is: it may have these words in a string.
  return text.includes("sourceMappingURL=") ? text + EMPTY_MAP : text;
}
/** Lets esbuild read decorators on parameters. The file has been built with the project's own settings. */
export const ANY_DECORATORS = { compilerOptions: { experimentalDecorators: true } };
