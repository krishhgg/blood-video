// esbuild names a file by its path from the project's root. For a file outside, that path can hold the names of private folders.
import { relative, resolve } from "node:path";
import type { SourceMapPayload } from "node:module";
import { isInside, toPosix } from "./assets.ts";
import type { Origins } from "./origin.ts";
import { sourcePath } from "./source-map.ts";

/** Inside the project, or in a node_modules folder right above it, as in a workspace. */
const NAMES_NOTHING = /^(\.\.\/)*node_modules\/|^(?!\.\.\/)/;

const STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
/** The lines with a path that esbuild and we write into a script. In the strings of the project the same path stays. */
const COMMENT = /^\s*\/\/ /;
const WRAPPED = /^\s*["'`].*\{$/;
const WRAPPER = /= __(commonJS|esm)\w*\(\{$/;
const MODES = /^\s*(bloodVideoModes\.\w+\[|module\.exports = bloodVideoModes\.|Object\.defineProperty\(module, "exports", \{ get: \(\) => bloodVideoModes\.)/;
const POSITION = /^\s*fileName: /;
const AFTER_POSITION = /^\s*lineNumber: \d+,$/;

const unquoted = (literal: string) =>
  literal.slice(1, -1).replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|u\{([0-9a-f]+)\}|(.))/gis, (_, x?: string, u?: string, long?: string, plain?: string) => {
    const code = x ?? u ?? long;
    return code === undefined ? ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v" }[plain ?? ""] ?? plain ?? "") : String.fromCodePoint(Number.parseInt(code, 16));
  });

export class OutsideNames {
  /** By the path that esbuild has. The second name is for the map, or null: no path of the project leads to the file. */
  readonly #names = new Map<string, { name: string; path: string | null }>();

  /** `inputs` are paths from the root. What lies in a `readable` folder keeps its path, because the user has named the folder. */
  constructor(root: string, readable: readonly string[], origins: Origins, inputs: readonly string[]) {
    const packages = new Map<string, number>();
    // A file that is turned off for browsers has a name in the script too.
    for (const input of new Set(inputs.map((name) => name.replace(/^\(disabled\):/, "")).sort())) {
      const file = resolve(root, input);
      if (NAMES_NOTHING.test(input) || readable.some((folder) => isInside(folder, file))) continue;
      const paths = origins.installedPaths(file).map((path) => toPosix(relative(root, path)));
      const path = paths.find((one) => NAMES_NOTHING.test(one)) ?? null;
      const inPackage = /^.*\/(node_modules\/.*)$/.exec(paths[0] ?? "")?.[1] ?? input.slice(input.lastIndexOf("/") + 1);
      const folder = input.slice(0, -(/^node_modules\/(?:@[^/]+\/)?[^/]+\/(.*)$/.exec(inPackage)?.[1] ?? inPackage).length);
      if (path === null && !packages.has(folder)) packages.set(folder, packages.size + 1);
      this.#names.set(input, { name: path ?? `(outside ${packages.get(folder)})/${inPackage}`, path });
    }
  }

  /** The name for people. */
  nameOf(path: string): string {
    return this.#names.get(path)?.name ?? path;
  }

  /** The source of a map. Null if it has no path that may be shown. */
  source(source: string | null): string | null {
    const path = source === null ? null : sourcePath(source);
    const found = path === null ? undefined : this.#names.get(path);
    if (found === undefined) return source;
    return found.path === null ? null : encodeURI(found.path).replace(/[?#]/g, encodeURIComponent);
  }

  inMap(map: string): string {
    if (this.#names.size === 0) return map;
    const { sources, sourcesContent, ...rest } = JSON.parse(map) as SourceMapPayload;
    const named = sources.map((source) => this.source(source));
    return JSON.stringify({ ...rest, sources: named, sourcesContent: sourcesContent.map((text, index) => (named[index] === null ? null : text)) });
  }

  /** No line is added or removed, and none of these lines has a place in the map after the name. */
  inScript(script: string): string {
    if (this.#names.size === 0) return script;
    const lines = script.split("\n");
    return lines
      .map((line, index) => {
        if (!line.includes("../")) return line;
        if (COMMENT.test(line)) return this.#replaced(line) ?? line;
        const isOurs = (WRAPPED.test(line) && WRAPPER.test(lines[index - 1] ?? "")) || (POSITION.test(line) && AFTER_POSITION.test(lines[index + 1] ?? "")) || MODES.test(line);
        if (!isOurs) return line;
        return line.replace(STRING, (literal) => {
          const text = this.#replaced(unquoted(literal));
          return text === null ? literal : JSON.stringify(text);
        });
      })
      .join("\n");
  }

  inStyles(css: Buffer): Buffer {
    if (this.#names.size === 0) return css;
    // The bytes of a sheet need not be UTF-8.
    const text = css.toString("latin1").replace(/^(\s*\/\* )(.*)( \*\/)$/gm, (line, start: string, name: string, end: string) => {
      const found = this.#replaced(Buffer.from(name, "latin1").toString());
      return found === null ? line : start + Buffer.from(found).toString("latin1") + end;
    });
    return Buffer.from(text, "latin1");
  }

  /** The text with the path at its end replaced, or null. A made-up module has something before the path, and an ending. */
  #replaced(text: string): string | null {
    for (let at = text.indexOf("../"); at !== -1; at = text.indexOf("../", at + 1)) {
      const rest = text.slice(at);
      for (const ending of ["", ".cjs", ".mjs"]) {
        const found = rest.endsWith(ending) ? this.#names.get(rest.slice(0, rest.length - ending.length)) : undefined;
        if (found !== undefined) return text.slice(0, at) + found.name + ending;
      }
    }
    return null;
  }
}
