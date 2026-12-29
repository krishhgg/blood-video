// `typeof window` is "undefined" in a video, without an error, so the code for a browser is left out in silence.
// esbuild replaces only the global `window`, not a local variable, a string, a comment or a type. The name that it
// puts there is ours alone, so it can be found in the output, and the source map says where it was written.
import { SourceMap, type SourceMapPayload } from "node:module";
import { type Loader, transform } from "esbuild";
import type { SourcePosition } from "./diagnostics.ts";

const NAME = "bloodVideoNoWindow";
// `globalThis.window` becomes `(0, NAME)`. `typeof window.name` is no check: it throws when it runs.
const CHECK = new RegExp(`\\btypeof (?:${NAME}|\\(0, ${NAME}\\))(?![\\w$.?[(\`])`, "g");

/** Where the file asks for the type of the global `window`. The file must be free of errors. */
export async function windowChecks(file: string, code: string): Promise<SourcePosition[]> {
  if (!code.includes("typeof") || !code.includes("window")) return [];
  // As in the build, .js files may have JSX.
  const loader: Loader = file.endsWith(".tsx") ? "tsx" : /\.[cm]?ts$/.test(file) ? "ts" : /\.[cm]js$/.test(file) ? "js" : "jsx";
  const output = await transform(
    // A source map in the file would lead to other files. This text is as long, so positions stay right.
    code.replaceAll("sourceMappingURL=", "sourceMappingURL_"),
    {
      loader,
      define: { window: NAME, "globalThis.window": NAME },
      jsx: "preserve",
      sourcemap: "external",
      // Decorators on parameters need this, and the file has been built with the project's own settings.
      tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
      logLevel: "silent",
    },
  );
  const map = new SourceMap(JSON.parse(output.map) as SourceMapPayload);
  return output.code.split("\n").flatMap((text, line) =>
    [...text.matchAll(CHECK)].flatMap(({ index }) => {
      const entry = map.findEntry(line, index);
      return "originalSource" in entry ? [{ file, line: entry.originalLine + 1, column: entry.originalColumn + 1 }] : [];
    }),
  );
}
