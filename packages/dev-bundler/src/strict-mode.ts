// ES modules are always strict, a CommonJS file only if it says so. One script holds both: esbuild puts every CommonJS
// file in a function of its own, before the code that runs. So the loose files come first, and everything after them
// goes into one strict function. If esbuild's own order does not allow that, a second build asks for a better one.
// Nothing in a CommonJS file runs before the project requires it, so neither step changes the order in which files run.
import { relative, resolve } from "node:path";
import type { Metafile, Plugin } from "esbuild";
import { toPosix } from "./assets.ts";

/**
 * - loose: a CommonJS file or a script. It runs in loose mode.
 * - says-strict: a CommonJS file with its own "use strict". It is right anywhere.
 * - strict: an ES module, or a file that the project's tsconfig makes strict.
 */
export type Mode = "loose" | "says-strict" | "strict";
export type Modes = ReadonlyMap<string, Mode>;

/** Whether the file starts with "use strict", after comments and other directives. */
function saysStrict(code: string): boolean {
  const token = /\s+|;|#!.*|\/\/.*|\/\*[^]*?\*\/|"[^"\n]*"|'[^'\n]*'/y;
  for (let found = token.exec(code); found; found = token.exec(code)) if (/^.use strict.$/.test(found[0])) return true;
  return false;
}

/** `format` is what esbuild found. It is missing for a script without imports or exports. */
export function modeOf(format: "cjs" | "esm" | undefined, code: string, strictByTsconfig: boolean): Mode {
  if (format === "esm") return "strict";
  if (saysStrict(code)) return "says-strict";
  return strictByTsconfig ? "strict" : "loose";
}

/** Part of esbuild's output: a file, or the list of files for a require() or import() with a pattern in that file. */
interface Block {
  start: number;
  input: string;
  isPattern: boolean;
  code: string[];
  /** What the function around the code is called. */
  name: string | undefined;
}

/** The order does not allow strict mode. `pattern` is the function that finds strict files for a loose one, if there is one. */
export interface WrongOrder {
  pattern: string | null;
}

/**
 * Makes everything after the last loose file strict. That is not possible if a file before that point must be strict too
 * or needs a file after it. This only changes lines that no source maps to, and adds none, so the source map stays right.
 */
export function makeStrict(script: string, inputs: Metafile["inputs"], modes: Modes): string | WrongOrder {
  const unexpected = (what: string) => new Error(`esbuild's output does not have the form that the bundler expects: ${what}. Use the esbuild version in package-lock.json.`);
  const lines = script.split("\n");
  // The banner, "(() => {", the code, "})();", and then only comments with licences.
  const isComments = (text: string) => text.replace(/\/\*[^]*?\*\/|\/\/.*/g, "").trim() === "";
  const end = lines.findIndex((line, index) => line === "})();" && isComments(lines.slice(index + 1).join("\n")));
  if (lines[1] !== "(() => {" || end === -1) throw unexpected("the code is not in one function");
  const starts = lines.flatMap((line, start) => {
    const [, pattern, input = ""] = /^ {2}\/\/ ((?:require|import)\(".*"\) in )?(.*)$/.exec(line) ?? [];
    return Object.hasOwn(inputs, input) ? [{ start, input, isPattern: pattern !== undefined }] : [];
  });
  const blocks = starts.map((block, index): Block => {
    const code = lines.slice(block.start + 1, starts[index + 1]?.start ?? end).filter((line) => line !== "");
    return { ...block, code, name: code.map((line) => /^ {2}var (\S+) = __(?:commonJS|esm)\(\{$/.exec(line)?.[1]).find((name) => name !== undefined) };
  });
  for (const [input, mode] of modes) {
    const count = blocks.filter((block) => block.input === input && !block.isPattern).length;
    if (mode === "loose" && count !== 1) throw unexpected(`${input} is there ${count} times`);
  }
  const last = blocks.findLastIndex(({ input, isPattern }) => modes.get(input) === "loose" && !isPattern);
  if (last === -1) {
    lines[1] = '(() => { "use strict";';
    return lines.join("\n");
  }

  const [before, after] = [blocks.slice(0, last + 1), blocks.slice(last + 1)];
  const foundBy = ({ code }: Block) => blocks.filter(({ name }) => name !== undefined && code.some((line) => line.includes(`${name}()`)));
  const isReady = (block: Block) => {
    if (block.isPattern) return !foundBy(block).some((found) => after.includes(found));
    if (!/^ {2}var \S+ = __commonJS\(\{$/.test(block.code[0] ?? "") || block.code.at(-1) !== "  });" || modes.get(block.input) === "strict") return false;
    // In a circle, esbuild may put a file before one that it requires. The strict function would hide that one from it.
    return !after.some(({ input }) => inputs[block.input]?.imports.some(({ path }) => path === input));
  };
  if (!before.every(isReady)) {
    const pattern = before.find((block) => block.isPattern && foundBy(block).some(({ input }) => modes.get(input) === "strict"));
    return { pattern: /^ {2}var (\S+);$/.exec(pattern?.code[0] ?? "")?.[1] ?? null };
  }
  const next = after[0];
  if (next === undefined) throw unexpected("no code follows the CommonJS files");
  lines[next.start] = `  (() => { "use strict"; ${lines[next.start]?.trimStart()}`;
  lines[end] = "})();})();";
  return lines.join("\n");
}

const NAMESPACE = "blood-video-modes";
export const LOOSE_FIRST = `${NAMESPACE}:first`;

/**
 * For the second build. LOOSE_FIRST must be the first import of the entry.
 * It names the loose files, so that esbuild puts them first, but runs none of them. When a CommonJS file requires a
 * file that must be strict, esbuild would put that one before it. So the call goes through an object that the strict
 * part fills in. The getter makes each require() do exactly what it does without the detour, also in a circle.
 */
export function looseFirst(modes: Modes, inputs: Metafile["inputs"], root: string): Plugin {
  const own = (name: string, contents: string) => ({ name: `${NAMESPACE}:${name}`, contents });
  // esbuild names an input by its path in the root, or by its namespace and path.
  const inputOf = (namespace: string, path: string) => (namespace === "file" ? toPosix(relative(root, path)) : `${namespace}:${path}`);
  const importers = Object.keys(inputs).filter((input) => inputs[input]?.format !== "esm" && modes.has(input));
  const targets = new Set(importers.flatMap((input) => inputs[input]?.imports ?? []).map(({ path }) => path).filter((path) => modes.get(path) === "strict"));
  const require = (input: string) => `require(${JSON.stringify(`${NAMESPACE}:input/${input}`)})`;
  const loose = [...modes].filter(([, mode]) => mode === "loose").map(([input]) => input);
  const contents = new Map(
    [
      own("object", "module.exports = {};"),
      own("first", [`import object from "${NAMESPACE}:object";`, `object.loose = () => [${loose.map(require).join(", ")}];`, ...[...targets].map((input) => `object[${JSON.stringify(input)}] = () => ${require(input)};`)].join("\n")),
      ...[...targets].map((input) => own(`to/${input}.cjs`, `Object.defineProperty(module, "exports", { get: require("${NAMESPACE}:object")[${JSON.stringify(input)}] });`)),
    ].map(({ name, contents }) => [name, contents]),
  );
  return {
    name: NAMESPACE,
    setup(build) {
      const resolved = (name: string) => ({ path: name.slice(NAMESPACE.length + 1), namespace: NAMESPACE });
      build.onResolve({ filter: new RegExp(`^${NAMESPACE}:`) }, ({ path, kind, resolveDir }) => {
        const input = path.split(`${NAMESPACE}:input/`)[1];
        if (input === undefined) return resolved(path);
        const [, namespace, name] = /^(blood-video):(.*)$/.exec(input) ?? [];
        // esbuild's own search also finds the package.json, which says how to read the file.
        return namespace !== undefined && name !== undefined ? { path: name, namespace } : build.resolve(resolve(root, input), { kind, resolveDir, pluginData: NAMESPACE });
      });
      build.onLoad({ filter: /.*/, namespace: NAMESPACE }, ({ path }) => ({ contents: contents.get(`${NAMESPACE}:${path}`) ?? "", resolveDir: root }));
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, namespace, resolveDir, pluginData }) => {
        if (pluginData === NAMESPACE || (kind !== "require-call" && kind !== "dynamic-import")) return undefined;
        if (!importers.includes(inputOf(namespace, importer))) return undefined;
        const found = await build.resolve(path, { kind, importer, namespace, resolveDir, pluginData: NAMESPACE });
        const target = inputOf(found.namespace, found.path);
        return targets.has(target) ? resolved(`${NAMESPACE}:to/${target}.cjs`) : undefined;
      });
    },
  };
}
