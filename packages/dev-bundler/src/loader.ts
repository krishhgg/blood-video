import type { Loader } from "esbuild";

/** How the build reads a file of code: besides .jsx and .tsx, only .js may have JSX. */
export const loaderOf = (file: string): Loader => (file.endsWith(".tsx") ? "tsx" : /\.[cm]?ts$/.test(file) ? "ts" : /\.[cm]js$/.test(file) ? "js" : "jsx");
/** esbuild counts a byte order mark as a part of the first line. Editors do not. */
export const withoutMark = (code: string) => code.replace(/^\uFEFF/, "");
/** Lets esbuild read decorators on parameters. The file has been built with the project's own settings. */
export const ANY_DECORATORS = { compilerOptions: { experimentalDecorators: true } };
