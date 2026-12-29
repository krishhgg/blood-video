// `typeof window` is "undefined" in a video, without an error, so the code for a browser is left out in silence.
// esbuild replaces only the global `window`, not a local variable, a string, a comment or a type. The name that it
// puts there is not in the file, so it can be found in the output, and the source map says where it was written.
import { SourceMap, type SourceMapPayload } from "node:module";
import { transform } from "esbuild";
import type { SourcePosition } from "./diagnostics.ts";
import { ANY_DECORATORS, loaderOf, withoutMark } from "./loader.ts";

/** Where the file asks for the type of the global `window`. The file must be free of errors. */
export async function windowChecks(file: string, code: string): Promise<SourcePosition[]> {
  if (!code.includes("typeof") || !code.includes("window")) return [];
  let name = "bloodVideoNoWindow";
  while (code.includes(name)) name += "_";
  const output = await transform(
    // A source map in the file would lead to other files. This text is as long, so positions stay right.
    withoutMark(code).replaceAll("sourceMappingURL=", "sourceMappingURL_"),
    {
      loader: loaderOf(file),
      define: { window: name, "globalThis.window": name },
      jsx: "preserve",
      sourcemap: "external",
      tsconfigRaw: ANY_DECORATORS,
      // Without comments, which may be anywhere.
      minifyWhitespace: true,
      logLevel: "silent",
    },
  );
  const map = new SourceMap(JSON.parse(output.map) as SourceMapPayload);
  // `globalThis.window` becomes `(0,name)`. `typeof window.name` is no check: it throws when it runs.
  const check = new RegExp(`\\btypeof(?: ${name}|\\(0,${name}\\))(?![\\w$.?[(\`])`, "g");
  return output.code.split("\n").flatMap((text, line) =>
    [...text.matchAll(check)].flatMap(({ index }) => {
      const entry = map.findEntry(line, index);
      return "originalSource" in entry ? [{ file, line: entry.originalLine + 1, column: entry.originalColumn + 1 }] : [];
    }),
  );
}
