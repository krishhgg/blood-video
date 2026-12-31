// Stylesheets for Tailwind 4, compiled with the npm package `tailwindcss` alone. The words come from tailwind-words.ts and the
// files from tailwind-files.ts, so nothing of Tailwind's native parts is needed.
import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import type { OnLoadResult, PartialMessage, PluginBuild } from "esbuild";
import { isInside, toPosix } from "./assets.ts";
import { type Explanation, locate, type SourcePosition } from "./diagnostics.ts";
import { readable as decoded } from "./loader.ts";
import type { Import } from "./origin.ts";
import { realPath } from "./real-path.ts";
import { mapOf, type Mapping, sourcePath } from "./source-map.ts";
import { searchedFiles, type Source } from "./tailwind-files.ts";
import { addWords } from "./tailwind-words.ts";

interface Compiled {
  build(words: string[]): string;
  /** From 4.1. Lines count from 1 and columns from 0. */
  buildSourceMap?(): { mappings: { generatedPosition: { line: number; column: number }; originalPosition: { line: number; column: number; source: { url: string | null; content: string | null } | null } | null }[] };
  root: Source | "none" | null;
  sources?: Source[];
  /** What 4.0 calls `sources`. */
  globs?: Source[];
}
interface Options {
  base: string;
  from: string;
  loadStylesheet(id: string, base: string): Promise<{ path: string; base: string; content: string }>;
  loadModule(id: string, base: string, kind: "plugin" | "config"): Promise<never>;
}
interface Installed {
  version: string;
  folder: string;
  from: "project" | "Blood Video";
}

/** Which Tailwind made the styles. */
export type UsedTailwind = Pick<Installed, "version" | "from">;

/** How a stylesheet names a part of the package. */
const PART = /^tailwindcss(?:\/(index|theme|preflight|utilities)(?:\.css)?)?$/;
const DIRECTIVE = /@(tailwind|theme|apply|source|utility|variant|custom-variant|plugin|config|reference)\b/;
/** What only Tailwind 3 and older have. */
const OLD = /@tailwind\s+(base|components|screens|variants)\b|@import\s+["']tailwindcss\/(base|components|screens)(\.css)?["']/;
const IMPORT = /@import\s+(?:url\(\s*)?(?:"([^"\n]*)"|'([^'\n]*)'|([^\s"');]+))/g;
const REMOTE = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

/** Comments become spaces, so every place stays where it is. */
const withoutComments = (css: string) => css.replace(/\/\*[^]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
const importsOf = (css: string) => [...withoutComments(css).matchAll(IMPORT)].map(([, double, single, bare]) => double ?? single ?? bare ?? "");

/** An error with its place, for esbuild. */
class Refused extends Error {
  readonly messages: PartialMessage[];
  constructor(messages: PartialMessage[]) {
    super("refused");
    this.messages = messages;
  }
}

function installedIn(resolver: NodeJS.Require): Omit<Installed, "from"> | null {
  try {
    const manifest = resolver.resolve("tailwindcss/package.json");
    const { version } = JSON.parse(readFileSync(manifest, "utf8")) as { version?: unknown };
    return typeof version === "string" ? { version, folder: dirname(manifest) } : null;
  } catch {
    return null;
  }
}

/** The project's own version, because its author sees that one. Ours is for a project that has none of version 4, or whose code must not run. */
function installedFor(file: string, isOnlyOurs: boolean): Installed {
  const own = isOnlyOurs ? null : installedIn(createRequire(file));
  if (own !== null && /^4\.\d+\.\d+$/.test(own.version) && ["dist/lib.mjs", "index.css"].every((name) => existsSync(join(own.folder, name)))) return { ...own, from: "project" };
  return { ...installedIn(createRequire(import.meta.url))!, from: "Blood Video" };
}

/** A video can be larger than memory, so its start decides. */
function isText(path: string): boolean {
  const start = Buffer.alloc(8000);
  const file = openSync(path, "r");
  try {
    return !start.subarray(0, readSync(file, start)).includes(0);
  } finally {
    closeSync(file);
  }
}

/** The same css for a file in another folder. `prefix` leads from there to the folder of the css. */
function withUrlsFrom(css: string, prefix: string): string {
  if (prefix === "") return css;
  return css.replace(/\/\*[^]*?\*\/|(url\(\s*)(?:(["'])(.*?)\2|([^"'\s)]+))(\s*\))|"(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*'/gi, (all, start?: string, quote?: string, quoted?: string, bare?: string, end?: string) => {
    const path = quoted ?? bare;
    if (start === undefined || path === undefined || path === "" || /^[/#]|^(var|--)/.test(path) || REMOTE.test(path)) return all;
    return `${start}${quote ?? '"'}${prefix}/${path}${quote ?? '"'}${end}`;
  });
}

/**
 * The lines of rules for classes such as [state=open]:flex, whose selector is no CSS. Tailwind writes them for each such word in a
 * text, and a browser leaves them out. esbuild would call them an error of the project. `own` is what the project has written.
 */
async function unreadable(build: PluginBuild, css: string, own: string): Promise<Set<number>> {
  const { warnings } = await build.esbuild.transform(css, { loader: "css", logLevel: "silent", logLimit: 0 });
  const lines = css.split("\n");
  const found = new Set<number>();
  const dense = (text: string) => text.replace(/\s/g, "");
  const written = dense(own);
  const indentOf = (line: number) => /^\s*/.exec(lines[line]!)![0];
  for (const { id, location } of warnings) {
    if (id !== "css-syntax-error" || location === null) continue;
    // The class of a rule from a word has a bracket in it. No other rule may go without a message.
    const isMade = (line: number) => /^\s*\.\S*\\[[(].*\{$/.test(lines[line]!);
    let start = location.line - 1;
    // A brace at the start of a line ends a rule before this one. What is around both stands further left.
    let limit = Infinity;
    for (; start >= 0 && !(isMade(start) && indentOf(start).length < limit); start--) {
      if (start < location.line - 1 && lines[start]!.trimStart().startsWith("}")) limit = Math.min(limit, indentOf(start).length);
    }
    if (start < 0 || written.includes(dense(lines[start]!))) continue;
    const end = lines.indexOf(`${indentOf(start)}}`, start);
    if (end >= location.line - 1) for (let line = start; line <= end; line++) found.add(line);
  }
  return found;
}

const inline = (map: object) => `\n/*# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString("base64")} */\n`;

export class Tailwind {
  readonly #root: string;
  readonly #readable: readonly string[];
  /** Every import that a compiled sheet has taken in, for the checks of where files come from. */
  readonly #uses: Import[];
  /** The files whose errors are about their code, for the messages. */
  readonly #loaded: Set<string>;
  readonly #advice: string;
  readonly #resolving: symbol;
  readonly #isOnlyOurs: boolean;
  /** The bundler builds more than once, and the files are the same each time. */
  readonly #sheets = new Map<string, Promise<OnLoadResult | null>>();
  readonly #words = new Map<string, Set<string>>();
  readonly #compiled = new Set<string>();
  /** The sheets of the project in what was compiled, from the root. */
  readonly #taken = new Set<string>();
  /** Where each line of a compiled sheet comes from, by the path of the sheet from the root. */
  readonly #places = new Map<string, { css: string[]; rows: Mapping[][]; names: string[]; texts: string[] }>();
  readonly #used = new Map<string, UsedTailwind>();

  constructor(root: string, readable: readonly string[], uses: Import[], loaded: Set<string>, advice: string, resolving: symbol, isOnlyOurs = false) {
    this.#root = root;
    this.#readable = readable;
    this.#uses = uses;
    this.#loaded = loaded;
    // It goes on after another sentence.
    this.#advice = `${advice.charAt(0).toLowerCase()}${advice.slice(1)}`;
    this.#resolving = resolving;
    this.#isOnlyOurs = isOnlyOurs;
  }

  /** Whether the file was compiled here, by its real path. */
  has = (file: string) => this.#compiled.has(file);

  /** The path of a source in a map, if it is a sheet that another one has taken in. esbuild does not know of those. */
  sheet(source: string): string | null {
    try {
      const path = sourcePath(source);
      return path !== null && this.#taken.has(path) ? path : null;
    } catch {
      return null; // Not a name that esbuild has written.
    }
  }

  /** The place in the project's own sheets for one in a compiled sheet. Any other place stays. */
  placeOf(at: SourcePosition): SourcePosition {
    const made = this.#places.get(at.file);
    const from = made?.rows[at.line - 1]?.filter(({ column }) => column < at.column).at(-1);
    if (made === undefined || from === undefined) return at;
    // The rest of the line is often the same in both.
    const rest = (made.css[at.line - 1] ?? "").slice(from.column, at.column - 1);
    const isSame = ((made.texts[from.source] ?? "").split("\n")[from.line] ?? "").startsWith(rest, from.sourceColumn);
    return { file: made.names[from.source]!, line: from.line + 1, column: from.sourceColumn + 1 + (isSame ? rest.length : 0) };
  }

  get used(): UsedTailwind[] {
    return [...this.#used.values()];
  }

  /** The CSS of a stylesheet that is for Tailwind 4, or null. */
  load(build: PluginBuild, file: string): Promise<OnLoadResult | null> {
    const known = this.#sheets.get(file) ?? this.#load(build, file);
    this.#sheets.set(file, known);
    return known;
  }

  async #load(build: PluginBuild, file: string): Promise<OnLoadResult | null> {
    const sheets = await this.#sheetsOf(build, file);
    const texts = [...sheets.values()].map(withoutComments);
    if (!texts.some((css) => DIRECTIVE.test(css) || importsOf(css).some((path) => PART.test(path))) || texts.some((css) => OLD.test(css))) return null;
    const installed = installedFor(file, this.#isOnlyOurs);
    // Version 3 has most of these names too. Only an import of a part of version 4 tells them apart.
    if (installed.from !== "project" && /^[0-3]\./.test(installedIn(createRequire(file))?.version ?? "") && !texts.some((css) => importsOf(css).some((path) => PART.test(path)))) return null;
    try {
      const contents = await this.#compile(build, file, installed);
      this.#compiled.add(realPath(file));
      this.#used.set(`${installed.version} ${installed.from}`, { version: installed.version, from: installed.from });
      return { contents, loader: "default", resolveDir: dirname(file) };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      this.#compiled.add(realPath(file));
      return { errors: error.messages };
    }
  }

  /** The stylesheet and all that it imports, by path. What cannot be found is left for esbuild to report. */
  async #sheetsOf(build: PluginBuild, file: string, found = new Map<string, string>()): Promise<Map<string, string>> {
    if (found.has(file)) return found;
    const css = decoded(readFileSync(file, "utf8"));
    found.set(file, css);
    for (const path of importsOf(css)) {
      if (REMOTE.test(path) || path === "" || /^tailwindcss(\/|$)/.test(path)) continue;
      const next = await this.#resolve(build, path, file);
      if (next.errors.length === 0 && next.namespace === "file" && !next.external && existsSync(next.path)) await this.#sheetsOf(build, next.path, found);
    }
    return found;
  }

  #resolve = (build: PluginBuild, path: string, importer: string) => build.resolve(path, { kind: "import-rule", importer, namespace: "file", resolveDir: dirname(importer), pluginData: this.#resolving });

  #message(file: string, pattern: RegExp | null, detail: Explanation): PartialMessage {
    const css = readFileSync(file, "utf8");
    const { line, column } = (pattern && locate(file, withoutComments(css), pattern)?.at) ?? { line: 1, column: 1 };
    const lineText = decoded(css).split("\n")[line - 1] ?? "";
    return { text: detail.message, detail, location: { file: toPosix(relative(this.#root, file)), line, column: Buffer.byteLength(lineText.slice(0, column - 1)), length: 0, lineText } };
  }

  async #compile(build: PluginBuild, file: string, installed: Installed): Promise<string> {
    const name = (path: string) => toPosix(relative(this.#root, path));
    const base = dirname(file);
    /** The project's sheets, by the name that Tailwind gets. */
    const sheets = new Map([[name(file), file]]);
    const own = decoded(readFileSync(file, "utf8"));
    const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const search = (pattern: RegExp) => [...sheets.values()].find((one) => pattern.test(withoutComments(readFileSync(one, "utf8")))) ?? file;
    const refuse = (pattern: RegExp, detail: Explanation) => new Refused([this.#message(search(pattern), pattern, detail)]);

    const { compile } = (await import(pathToFileURL(join(installed.folder, "dist/lib.mjs")).href)) as { compile(css: string, options: Options): Promise<Compiled> };
    let compiled: Compiled;
    let css: string;
    try {
      compiled = await compile(own, {
        base,
        // In messages and the map. An absolute path must not get there.
        from: name(file),
        loadStylesheet: async (id, from) => {
          const part = PART.exec(id);
          if (part) return { path: `tailwindcss/${part[1] ?? "index"}.css`, base: installed.folder, content: readFileSync(join(installed.folder, `${part[1] ?? "index"}.css`), "utf8") };
          // Tailwind says from which folder, not from which file.
          const importer = [...sheets.values()].find((one) => dirname(one) === from && importsOf(readFileSync(one, "utf8")).includes(id)) ?? file;
          const found = await this.#resolve(build, id, importer);
          if (found.errors.length > 0) {
            // esbuild explains a missing import later, from its own text.
            const at = (detail: Explanation) => this.#message(importer, new RegExp(`["']${literal(id)}`), detail);
            throw new Refused(found.errors.map((error) => (error.detail ? at(error.detail as Explanation) : { ...error, location: at({ code: "notFound", feature: id, message: "", fix: "" }).location! })));
          }
          sheets.set(name(found.path), found.path);
          this.#loaded.add(found.path);
          this.#uses.push({ file: realPath(found.path), importer: realPath(importer), specifier: id });
          const folder = dirname(found.path);
          return { path: name(found.path), base: folder, content: withUrlsFrom(decoded(readFileSync(found.path, "utf8")), toPosix(relative(base, folder))) };
        },
        loadModule: async (id, _, kind) => {
          throw refuse(new RegExp(`@${kind}\\s+["']${literal(id)}`), {
            code: "cssNeedsCompiler",
            feature: `@${kind} "${id}"`,
            message: "this is JavaScript for Tailwind, and it is not run here",
            fix: `Write what it does as CSS, with @theme, @utility and @custom-variant. Or ${this.#advice}`,
          });
        },
      });
      const { files, outside } = searchedFiles(this.#root, compiled.root, compiled.sources ?? compiled.globs ?? [], this.#readable);
      if (outside.length > 0) {
        throw new Refused(
          outside.map(({ source, folder }) => {
            const pattern = new RegExp(`(@source\\s+(not\\s+)?|source\\(\\s*)["']${literal(source.pattern)}`);
            return this.#message(search(pattern), pattern, { code: "outsideRoot", feature: `@source "${source.pattern}"`, message: "Tailwind should look for classes outside the project root", fix: `Allow this folder with --also-read "${name(folder)}", or remove the line.` });
          }),
        );
      }
      const words = new Set<string>();
      for (const path of files) for (const word of this.#wordsOf(path)) words.add(word);
      css = compiled.build([...words]);
    } catch (error) {
      if (error instanceof Refused) throw error;
      // Its first line says what is wrong. Some more lines can follow, with a piece of the stylesheet.
      const [, at, line, column, text = ""] = /^(?:(.*?):(\d+):(\d+): )?(.*)/.exec((error as Error).message) ?? [];
      const named = /`([^`]+)`/.exec(text)?.[1];
      const message = this.#message(...((named === undefined ? [file, null] : [search(new RegExp(literal(named))), new RegExp(literal(named))]) as [string, RegExp | null]), {
        code: "cssNeedsCompiler",
        feature: named ?? "Tailwind",
        message: `Tailwind ${installed.version} cannot compile this: ${text.replace(/\s*https:\S+$/, "").replace(/\.$/, "")}`,
        fix: `Correct the stylesheet. If it is for Tailwind 3, ${this.#advice}`,
      });
      const wrong = at === undefined ? undefined : sheets.get(at);
      if (wrong !== undefined) {
        const lineText = decoded(readFileSync(wrong, "utf8")).split("\n")[Number(line) - 1] ?? "";
        message.location = { file: at!, line: Number(line), column: Buffer.byteLength(lineText.slice(0, Number(column) - 1)), length: 0, lineText };
      }
      throw new Refused([message]);
    }
    for (const [path, real] of sheets) if (isInside(this.#root, realPath(real))) this.#taken.add(path);
    return this.#withMap(css, compiled, sheets, file, await unreadable(build, css, [...sheets.values()].map((path) => withoutComments(decoded(readFileSync(path, "utf8")))).join("\n")));
  }

  #wordsOf(path: string): Set<string> {
    const known = this.#words.get(path);
    if (known !== undefined) return known;
    const words = new Set<string>();
    if (isText(path)) addWords(readFileSync(path, "utf8"), words);
    this.#words.set(path, words);
    return words;
  }

  /** Tailwind writes the imports that it leaves alone at the end, where they would not count. The rules get the places of the project's own sheets. */
  #withMap(css: string, compiled: Compiled, sheets: ReadonlyMap<string, string>, file: string, without: ReadonlySet<number>): string {
    const lines = css.split("\n");
    const isImport = lines.map((line) => /^@import .*;$/.test(line));
    const order = [...lines.keys()].filter((line) => !without.has(line)).sort((a, b) => Number(isImport[b]) - Number(isImport[a]) || a - b);
    const places = new Map<number, Mapping[]>();
    const names = [...sheets.keys()];
    // Tailwind's own rules get the place that asks for them.
    const { at } = locate("", withoutComments(decoded(readFileSync(file, "utf8"))), /@(import\s+["']tailwindcss|tailwind\s+utilities|reference)/) ?? { at: { line: 1, column: 1 } };
    const asked: Mapping = { column: 0, source: 0, line: at.line - 1, sourceColumn: at.column - 1 };
    for (const { generatedPosition, originalPosition } of compiled.buildSourceMap?.().mappings ?? []) {
      const source = names.indexOf(originalPosition?.source?.url ?? "");
      const found: Mapping = source === -1 ? { ...asked, column: generatedPosition.column } : { column: generatedPosition.column, source, line: originalPosition!.line - 1, sourceColumn: originalPosition!.column };
      places.set(generatedPosition.line - 1, [...(places.get(generatedPosition.line - 1) ?? []), found]);
    }
    const toSource = (path: string) => encodeURI(toPosix(relative(dirname(file), path))).replace(/^(?=[^/]*:)/, "./");
    const rows = order.map((line) => [...((places.get(line) ?? []).some(({ column }) => column === 0) ? [] : [asked]), ...(places.get(line) ?? [])]);
    const texts = [...sheets.values()].map((path) => decoded(readFileSync(path, "utf8")));
    const written = order.map((line) => lines[line]!);
    this.#places.set(names[0]!, { css: written, rows, names, texts });
    const map = {
      version: 3,
      sources: [...sheets.values()].map(toSource),
      sourcesContent: texts,
      names: [],
      mappings: mapOf(rows),
    };
    return `${written.join("\n")}${inline(map)}`;
  }
}
