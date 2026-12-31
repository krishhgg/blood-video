// Stylesheets for Tailwind 4, compiled with the npm package `tailwindcss` alone. The words come from tailwind-words.ts and the
// files from tailwind-files.ts, so nothing of Tailwind's native parts is needed. Those for Tailwind 3 go to tailwind-3.ts.
import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs";
import { createRequire, SourceMap } from "node:module";
import { basename, dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import type { OnLoadResult, PartialMessage, PluginBuild } from "esbuild";
import { byText, isInside, toPosix } from "./assets.ts";
import { type Diagnostic, type Explanation, locate, problem, type SourcePosition } from "./diagnostics.ts";
import { readable as decoded } from "./loader.ts";
import type { Import } from "./origin.ts";
import { realPath } from "./real-path.ts";
import { mapOf, type Mapping, sourcePath } from "./source-map.ts";
import { compileThree, type Named, Wrong } from "./tailwind-3.ts";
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
export interface UsedTailwind extends Pick<Installed, "version" | "from"> {
  /** What the project has installed. */
  project: string | null;
}

/** What --project-tailwind may run. */
const FINISHED = /^4\.\d+\.\d+$/;
const FINISHED_3 = /^3\.\d+\.\d+$/;
/** All rules that these versions write have the same values as those of 4.3.5. README.md says how that was measured. */
const SAME_RULES = /^4\.3\.[345]$/;

/** How a stylesheet names a part of the package. */
const PART = /^tailwindcss(?:\/(index|theme|preflight|utilities)(?:\.css)?)?$/;
const DIRECTIVE = /@(tailwind|theme|apply|source|utility|variant|custom-variant|plugin|config|reference)\b/;
/** What only Tailwind 3 and older have. */
const OLD = /@tailwind\s+(base|components|screens|variants)\b|@import\s+["']tailwindcss\/(base|components|screens)(\.css)?["']/;
const IMPORT = /@import\s+(?:url\(\s*)?(?:"([^"\n]*)"|'([^'\n]*)'|([^\s"');]+))/g;
const REMOTE = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

/** Comments become spaces, so every place stays where it is. What looks like one in a string stays. */
const withoutComments = (css: string) => css.replace(/\/\*[^]*?\*\/|"(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*'/g, (part) => (part.startsWith("/") ? part.replace(/[^\n]/g, " ") : part));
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
    // It gets into messages, so it has to look like a version.
    return typeof version === "string" && /^\d[\w.+-]{0,63}$/.test(version) ? { version, folder: dirname(manifest) } : null;
  } catch {
    return null;
  }
}

/** The first number of the version that a project has. */
export function installedMajor(root: string): number | null {
  const own = installedIn(createRequire(join(root, "package.json")));
  return own === null ? null : Number.parseInt(own.version, 10);
}

/** Whether --project-tailwind can compile stylesheets for Tailwind 3 in this project. */
export const hasThree = (root: string): boolean => FINISHED_3.test(installedIn(createRequire(join(root, "package.json")))?.version ?? "");

/** Ours. The code of a project runs only if the caller asks for that, and if it is a finished version 4. */
function installedFor(own: Omit<Installed, "from"> | null, mayRunProject: boolean): Installed {
  if (mayRunProject && own !== null && FINISHED.test(own.version) && ["dist/lib.mjs", "index.css"].every((name) => existsSync(join(own.folder, name)))) return { ...own, from: "project" };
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

/** A block of a sheet: from its selector to behind its brace. */
interface Block {
  start: number;
  brace: number;
  end: number;
  parent: Block | null;
}

/** The blocks of a sheet as Tailwind writes it. Outer ones come first. */
function blocksOf(css: string): Block[] {
  const blocks: Block[] = [];
  let open: Block | null = null;
  let start = 0;
  // A string can miss its end, in what a word gives.
  for (const { 0: token, index } of css.matchAll(/\/\*[^]*?\*\/|"(?:[^"\\\n]|\\[^])*"?|'(?:[^'\\\n]|\\[^])*'?|url\([^"')]*\)|\\[^]|[{};]/g)) {
    const end = index + token.length;
    if (token === "{") {
      open = { start: start + /^\s*/.exec(css.slice(start, index))![0].length, brace: index, end: css.length, parent: open };
      blocks.push(open);
    } else if (token === "}" && open !== null) {
      open.end = end;
      open = open.parent;
    }
    if (/^[{};]$/.test(token) || (token.startsWith("/*") && css.slice(start, index).trim() === "")) start = end;
  }
  return blocks;
}

/** For each place that nothing can read: the classes of the rules around it, the closest first. */
async function wrongIn(build: PluginBuild, css: string): Promise<{ name: string; block: Block }[][]> {
  const { warnings } = await build.esbuild.transform(css, { loader: "css", logLevel: "silent", logLimit: 0 });
  const errors = warnings.flatMap(({ id, location }) => (id === "css-syntax-error" && location !== null ? [location] : []));
  if (errors.length === 0) return [];
  const blocks = blocksOf(css);
  const starts = [0, ...[...css.matchAll(/\n/g)].map(({ index }) => index + 1)];
  return errors.map(({ line, column, lineText }) => {
    const at = starts[line - 1]! + Buffer.from(lineText).subarray(0, column).toString().length;
    const found: { name: string; block: Block }[] = [];
    for (let block = blocks.findLast(({ start, end }) => start <= at && at < end) ?? null; block !== null; block = block.parent) {
      for (const [, name] of css.slice(block.start, block.brace).matchAll(/\.((?:\\[0-9a-f]{1,6}\s?|\\[^]|[\w-]|[^\0-\x7f])+)/gi)) {
        found.push({ block, name: name!.replace(/\\(?:([0-9a-f]{1,6})\s?|([^]))/gi, (_, code?: string, sign?: string) => sign ?? String.fromCodePoint(Math.min(Number.parseInt(code!, 16), 0x10ffff))) });
      }
    }
    return found;
  });
}

/** The variants of a class: "a" and "[b:c]" of "a:[b:c]:flex". */
function variantsOf(name: string): string[] {
  const found: string[] = [];
  let depth = 0;
  let start = 0;
  for (const [at, sign] of [...name].entries()) {
    if ("[(".includes(sign)) depth += 1;
    if ("])".includes(sign)) depth -= 1;
    if (sign !== ":" || depth !== 0) continue;
    found.push([...name].slice(start, at).join(""));
    start = at + 1;
  }
  return found;
}

/**
 * The rules for classes such as [state=open]:flex, whose selector is no CSS. Tailwind writes them for each such word in a
 * text, and a browser leaves them out. esbuild would call them an error of the project.
 *
 * Only a rule that comes from a word alone may go without a message, and two things show that. It is not in `bare`, the same
 * sheet for no words, which has all that the project wrote. And `plain`, Tailwind without the project's sheets, cannot make a
 * readable rule of the word either, or of one of its variants. So a mistake in an @utility or @custom-variant stays.
 */
async function unreadable(build: PluginBuild, css: string, bare: () => string | Promise<string>, plain: (words: string[]) => Promise<string>): Promise<Set<Block>> {
  const all = await wrongIn(build, css);
  if (all.length === 0) return new Set();
  const before = await bare();
  const written = (block: Block) => before.includes(css.slice(block.start, block.end));
  const wrong = all.map((classes) => classes.filter(({ block }) => !written(block)));
  const names = new Set(wrong.flat().map(({ name }) => name));
  if (names.size === 0) return new Set();
  const alone = (name: string) => [name, ...variantsOf(name).map((variant) => `${variant}:flex`)];
  const broken = new Set((await wrongIn(build, await plain([...names].flatMap(alone)))).flat().map(({ name }) => name));
  return new Set(wrong.flatMap((classes) => classes.find(({ name }) => alone(name).some((word) => broken.has(word)))?.block ?? []));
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
  readonly #mayRunProject: boolean;
  /** The settings that remotion.config.ts names for version 3. */
  readonly #settings: Named | null;
  /** The bundler builds more than once, and the files are the same each time. */
  readonly #sheets = new Map<string, Promise<OnLoadResult | null>>();
  readonly #words = new Map<string, Set<string>>();
  readonly #compiled = new Set<string>();
  /** The sheets of the project in what was compiled, from the root. */
  readonly #taken = new Set<string>();
  /** Where each line of a compiled sheet comes from, by the path of the sheet from the root. */
  readonly #places = new Map<string, { css: string[]; at(line: number, column: number): Mapping | undefined; names: string[]; texts: string[] }>();
  readonly #used = new Map<string, UsedTailwind>();
  /** One for each stylesheet, by the version that the project has. */
  readonly #warnings: [project: string, Diagnostic][] = [];

  constructor(root: string, readable: readonly string[], uses: Import[], loaded: Set<string>, advice: string, resolving: symbol, mayRunProject = false, settings: Named | null = null) {
    this.#root = root;
    this.#readable = readable;
    this.#uses = uses;
    this.#loaded = loaded;
    // It goes on after another sentence.
    this.#advice = `${advice.charAt(0).toLowerCase()}${advice.slice(1)}`;
    this.#resolving = resolving;
    this.#mayRunProject = mayRunProject;
    this.#settings = settings;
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
    const from = made?.at(at.line - 1, at.column - 1);
    if (made === undefined || from === undefined) return at;
    // The rest of the line is often the same in both.
    const rest = (made.css[at.line - 1] ?? "").slice(from.column, at.column - 1);
    const isSame = ((made.texts[from.source] ?? "").split("\n")[from.line] ?? "").startsWith(rest, from.sourceColumn);
    return { file: made.names[from.source]!, line: from.line + 1, column: from.sourceColumn + 1 + (isSame ? rest.length : 0) };
  }

  get used(): UsedTailwind[] {
    return [...this.#used].sort(([a], [b]) => byText(a, b)).map(([, used]) => used);
  }

  get warnings(): Diagnostic[] {
    // One for each version. The stylesheets are done in any order, and the same project has to give the same message.
    const sorted = this.#warnings.toSorted(([a, one], [b, other]) => byText(a, b) || byText(one.source!.file, other.source!.file));
    return sorted.filter(([project], at) => project !== sorted[at - 1]?.[0]).map(([, warning]) => warning);
  }

  /** The CSS of a stylesheet that is for Tailwind, or null. */
  load(build: PluginBuild, file: string): Promise<OnLoadResult | null> {
    const known = this.#sheets.get(file) ?? this.#load(build, file);
    this.#sheets.set(file, known);
    return known;
  }

  async #load(build: PluginBuild, file: string): Promise<OnLoadResult | null> {
    const sheets = await this.#sheetsOf(build, file);
    const texts = [...sheets.values()].map(withoutComments);
    if (!texts.some((css) => DIRECTIVE.test(css) || importsOf(css).some((path) => PART.test(path))) && !texts.some((css) => OLD.test(css))) return null;
    // For a sheet from another folder, such as one behind a link, the copy of the project counts. The one beside that sheet does not run.
    const isOwn = this.#readable.some((one) => isInside(one, realPath(file)));
    const own = installedIn(createRequire(isOwn ? file : join(this.#root, "package.json")));
    const project = own?.version ?? null;
    if (texts.some((css) => OLD.test(css))) return this.#three(build, file, own);
    const installed = installedFor(own, this.#mayRunProject);
    // Version 3 has most of these names too. Only an import of a part of version 4 tells them apart.
    if (installed.from !== "project" && /^[0-3]\./.test(project ?? "") && !texts.some((css) => importsOf(css).some((path) => PART.test(path)))) return this.#three(build, file, own);
    try {
      const contents = await this.#compile(build, file, installed);
      this.#compiled.add(realPath(file));
      this.#used.set(`${installed.from} ${project}`, { version: installed.version, from: installed.from, project });
      if (installed.from !== "project" && project !== null && !SAME_RULES.test(project)) {
        const warning = problem(
          "otherTailwind",
          `tailwindcss ${project}`,
          `the project has this version, and the styles are made with ${installed.version} of Blood Video. Some rules differ between versions, so the picture may too`,
          `Install tailwindcss ${installed.version}, so that your own tools show the same.${FINISHED.test(project) ? " Or use --project-tailwind: then the code of the installed package runs, with all rights of this process." : ""}`,
          this.#askedAt(file),
        );
        this.#warnings.push([project, { ...warning, severity: "warning" }]);
      }
      return { contents, loader: "default", resolveDir: dirname(file) };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      this.#compiled.add(realPath(file));
      return { errors: error.messages };
    }
  }

  /** One for Tailwind 3. We have no copy of that, so only the one of the project can make its rules. */
  async #three(build: PluginBuild, file: string, own: Omit<Installed, "from"> | null): Promise<OnLoadResult | null> {
    // The others of the same sheet are loaded by themselves, as esbuild finds them.
    const written = withoutComments(decoded(readFileSync(file, "utf8")));
    if (!DIRECTIVE.test(written) && !OLD.test(written)) return null;
    const name = (path: string) => toPosix(relative(this.#root, path));
    const refuse = (path: string, detail: Explanation, line: number, column: number): OnLoadResult => {
      this.#compiled.add(realPath(file));
      this.#loaded.add(path);
      const lineText = decoded(readFileSync(path, "utf8")).split("\n")[line - 1] ?? "";
      // The word itself, if it is there. In code, a place without it is taken for the import that JSX adds.
      const length = lineText.startsWith(detail.feature, column) ? Buffer.byteLength(detail.feature) : 0;
      return { errors: [{ text: detail.message, detail, location: { file: name(path), line, column: Buffer.byteLength(lineText.slice(0, column)), length, lineText } }] };
    };
    if (own === null || !FINISHED_3.test(own.version) || !this.#mayRunProject) {
      const found = locate(name(file), written, OLD) ?? locate(name(file), written, DIRECTIVE)!;
      const command = "Then its code runs, with all rights of this process. The settings are only read";
      const [message, fix] = own === null || !FINISHED_3.test(own.version)
        ? [`this is for Tailwind 3, and the project has ${own === null ? "no tailwindcss installed" : `tailwindcss ${own.version}`}`, `Install tailwindcss 3 in the project, and use --project-tailwind. ${command}`]
        : ["this is for Tailwind 3, and only the copy that the project has installed can compile it", `Use --project-tailwind. ${command}`];
      return refuse(file, { code: "cssNeedsCompiler", feature: found.found, message, fix: `${fix}. Or ${this.#advice}` }, found.at.line, found.at.column - 1);
    }
    try {
      const { css, map, hasContent, bare, plain } = await compileThree({ root: this.#root, file, folder: own.folder, readable: this.#readable, advice: this.#advice, named: this.#settings, textOf: (path) => (isText(path) ? readFileSync(path, "utf8") : null) });
      let made = css;
      // Spaces keep every place in the map.
      for (const { start, end } of await unreadable(build, css, bare, plain)) made = made.slice(0, start) + made.slice(start, end).replace(/[^\n]/g, " ") + made.slice(end);
      const sources = map.sources.map((source) => (source === map.file ? encodeURI(basename(file)).replace(/^(?=[^/]*:)/, "./") : source));
      const lookup = new SourceMap(map);
      const at = (line: number, column: number): Mapping | undefined => {
        const entry = lookup.findEntry(line, column);
        return "originalLine" in entry ? { column: entry.generatedLine === line ? entry.generatedColumn : 0, source: 0, line: entry.originalLine, sourceColumn: entry.originalColumn } : undefined;
      };
      this.#places.set(name(file), { css: made.split("\n"), at, names: [name(file)], texts: [decoded(readFileSync(file, "utf8"))] });
      this.#compiled.add(realPath(file));
      this.#used.set(`project ${own.version}`, { version: own.version, from: "project", project: own.version });
      if (!hasContent) this.#warnings.push([own.version, { ...problem("cssNeedsCompiler", "content", "the settings of Tailwind 3 name no files, so it makes no rule for a class", 'Add tailwind.config.js to the project, with a line such as `content: ["./src/**/*.{ts,tsx}"]`.', this.#askedAt(file)), severity: "warning" }]);
      return { contents: `${made}${inline({ ...map, sources })}`, loader: "default", resolveDir: dirname(file) };
    } catch (error) {
      if (error instanceof Wrong) return refuse(error.file, error.detail, error.line, error.column);
      // A CssSyntaxError of PostCSS: https://postcss.org/api/#csssyntaxerror.
      const { reason, line, column, message } = error as { reason?: string; line?: number; column?: number; message?: string };
      const text = (reason ?? message ?? "").split("\n")[0]!.replaceAll(this.#root, ".").replace(/\.$/, "");
      return refuse(file, { code: "cssNeedsCompiler", feature: "Tailwind", message: `Tailwind ${own.version} cannot compile this: ${text}`, fix: `Correct the stylesheet or the settings. Or ${this.#advice}` }, line ?? 1, (column ?? 1) - 1);
    }
  }

  /** Where a stylesheet asks for Tailwind's rules. */
  #askedAt(file: string): SourcePosition {
    const name = toPosix(relative(this.#root, file));
    return locate(name, withoutComments(decoded(readFileSync(file, "utf8"))), /@(import\s+["']tailwindcss|tailwind\s+\w+|reference)/)?.at ?? { file: name, line: 1, column: 1 };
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
    let before: string;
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
      before = compiled.build([]);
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
    const plain = async (words: string[]) => {
      const refused = () => Promise.reject(new Error("Tailwind's own sheet needs no file"));
      const sheet = `${readFileSync(join(installed.folder, "theme.css"), "utf8")}\n@tailwind utilities;`;
      return (await compile(sheet, { base, from: "", loadStylesheet: refused, loadModule: refused })).build(words);
    };
    const without = new Set<number>();
    const lineAt = (index: number) => css.slice(0, index).split("\n").length - 1;
    for (const { start, end } of await unreadable(build, css, () => before, plain)) for (let line = lineAt(start); line <= lineAt(end); line++) without.add(line);
    return this.#withMap(css, compiled, sheets, file, without);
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
    const at = this.#askedAt(file);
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
    this.#places.set(names[0]!, { css: written, at: (line, at) => rows[line]?.filter(({ column }) => column <= at).at(-1), names, texts });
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
