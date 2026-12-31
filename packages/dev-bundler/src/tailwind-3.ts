// Stylesheets for Tailwind 3. Its package runs as it is installed in the project, and only if the user allows that. The settings of
// the project are read as text and handed over as data, so version 3 looks for no settings file. The files with the classes come from
// tailwind-files.ts, so the limits for folders hold here too.
import { existsSync, readFileSync } from "node:fs";
import { createRequire, type SourceMapPayload } from "node:module";
import { dirname, extname, join, relative, resolve } from "node:path";
import { isInside, toPosix } from "./assets.ts";
import type { Explanation, SourcePosition } from "./diagnostics.ts";
import { readable as decoded } from "./loader.ts";
import { realPath } from "./real-path.ts";
import { type Data, NotPlain, readSettings, type Settings } from "./tailwind-3-settings.ts";
import { searchedFiles, type Source } from "./tailwind-files.ts";

/** What is used of PostCSS: https://postcss.org/api/. */
interface AtRule {
  name: string;
  params: string;
  source?: { start?: { line: number; column: number } };
  remove(): void;
}
interface Root {
  walkAtRules(name: string, each: (rule: AtRule) => void): void;
  prepend(rules: AtRule[]): void;
  clone(): Root;
}
interface PostCss {
  (plugins: unknown[]): { process(root: Root, options: object): PromiseLike<{ css: string; map: { toJSON(): SourceMapPayload } }> };
  parse(css: string, options: { from: string }): Root;
}

/** An error in a file, with a line that counts from 1 and a column that counts from 0. */
export class Wrong extends Error {
  readonly file: string;
  readonly detail: Explanation;
  readonly line: number;
  readonly column: number;
  constructor(file: string, detail: Explanation, line = 1, column = 0) {
    super(detail.message);
    this.file = file;
    this.detail = detail;
    this.line = line;
    this.column = column;
  }
}

export interface Made {
  css: string;
  map: SourceMapPayload;
  /** Whether the settings name files with classes. Without any, version 3 makes no rule for a class. */
  hasContent: boolean;
  /** The same sheet for no classes. */
  bare(): Promise<string>;
  /** What version 3 makes of these classes without the project. */
  plain(words: string[]): Promise<string>;
}

/** Settings that remotion.config.ts names, and where. */
export interface Named {
  path: string;
  at: SourcePosition;
}

interface Job {
  root: string;
  file: string;
  /** The folder of the installed package. */
  folder: string;
  readable: readonly string[];
  /** What else can be done. It goes on after another sentence. */
  advice: string;
  /** `@config` in the sheet comes before it, as in version 3. */
  named: Named | null;
  textOf(path: string): string | null;
}

/** Where version 3 looks for its settings by itself: https://v3.tailwindcss.com/docs/configuration. */
const NAMES = ["tailwind.config.js", "tailwind.config.cjs", "tailwind.config.mjs", "tailwind.config.ts"];
/** Another way to write `@tailwind base`, which version 3 reads itself. */
const PART = /^["']tailwindcss\//;
/** Forms such as `+(a|b)`, which tailwind-files.ts does not know. */
const GROUP = /[@!?+*]\(/;

/** The files that `content` names, and texts that it gives itself. */
function contentOf(settings: Settings, file: string): { patterns: string[]; own: { raw: string; extension?: string }[]; isRelative: boolean } {
  const { content } = settings;
  const isObject = (data: Data): data is Settings => typeof data === "object" && data !== null && !Array.isArray(data);
  const list = isObject(content) ? content["files"] : content;
  const wrong = () => new Wrong(file, { code: "cssNeedsCompiler", feature: "content", message: "this is no list of files", fix: 'Write it as `content: ["./src/**/*.{ts,tsx}"]`.' });
  if (content === undefined) return { patterns: [], own: [], isRelative: false };
  if (!Array.isArray(list)) throw wrong();
  const patterns: string[] = [];
  const own: { raw: string; extension?: string }[] = [];
  for (const one of list) {
    if (typeof one === "string") patterns.push(one);
    else if (isObject(one) && typeof one["raw"] === "string") own.push({ raw: one["raw"], ...(typeof one["extension"] === "string" && { extension: one["extension"] }) });
    else throw wrong();
  }
  return { patterns, own, isRelative: isObject(content) && content["relative"] === true };
}

export async function compileThree({ root, file, folder, readable, advice, named, textOf }: Job): Promise<Made> {
  const name = (path: string) => toPosix(relative(root, path));
  const need = createRequire(join(folder, "package.json"));
  const postcss = need("postcss") as PostCss;
  const tailwind = need(folder) as (settings: object) => unknown;

  const sheet = postcss.parse(decoded(readFileSync(file, "utf8")), { from: file });
  // Its rules take the place of `@tailwind`, and an import counts only before all rules. css-loader also puts them first, wherever they are.
  const imports: AtRule[] = [];
  sheet.walkAtRules("import", (rule) => void (PART.test(rule.params) || imports.push(rule)));
  sheet.prepend(imports);
  let config: string | null = null;
  const take = (path: string, from: string, refuse: (detail: Omit<Explanation, "feature">) => Wrong): void => {
    if (!existsSync(path)) throw refuse({ code: "notFound", message: "there is no such file", fix: `Write the path from ${from}.` });
    if (!readable.some((one) => isInside(one, realPath(path)))) throw refuse({ code: "outsideRoot", message: "this file is outside the project root", fix: `Move it into the project, or allow its folder with --also-read "${name(dirname(path))}".` });
    config = path;
  };
  // Version 3 would load and run the file that this names.
  sheet.walkAtRules("config", (rule) => {
    const path = /^(["'])(.*)\1$/.exec(rule.params)?.[2];
    const at = [rule.source?.start?.line, (rule.source?.start?.column ?? 1) - 1] as const;
    const refuse = (detail: Omit<Explanation, "feature">) => new Wrong(file, { ...detail, feature: `@config ${rule.params}` }, ...at);
    take(path === undefined ? "" : resolve(dirname(file), path), "the folder of this stylesheet, in quotes", refuse);
    rule.remove();
  });
  if (config === null && named !== null) {
    const { path, at } = named;
    take(path, "the project's folder", (detail) => new Wrong(join(root, at.file), { ...detail, feature: "configLocation" }, at.line, at.column - 1));
  }
  config ??= NAMES.map((one) => join(root, one)).find((path) => existsSync(path)) ?? null;

  let settings: Settings = {};
  if (config !== null) {
    try {
      settings = await readSettings(decoded(readFileSync(config, "utf8")), config, advice);
    } catch (error) {
      if (error instanceof NotPlain) throw new Wrong(config, error.detail, error.line, error.column);
      throw error;
    }
  }
  const { patterns, own, isRelative } = contentOf(settings, config ?? file);
  const base = isRelative ? dirname(config!) : root;
  for (const pattern of patterns) {
    if (GROUP.test(pattern)) throw new Wrong(config!, { code: "cssNeedsCompiler", feature: `content: "${pattern}"`, message: "a group with such a sign before its bracket is not supported", fix: "Write a list such as {ts,tsx}, or one line for each." });
  }
  const sources = patterns.map((pattern): Source => ({ base, pattern: pattern.replace(/^!/, ""), negated: pattern.startsWith("!") }));
  const { files, outside } = searchedFiles(root, "none", sources, readable);
  for (const { source, folder } of outside) {
    throw new Wrong(config!, { code: "outsideRoot", feature: `content: "${source.pattern}"`, message: "Tailwind should look for classes outside the project root", fix: `Allow this folder with --also-read "${name(folder)}", or remove it.` });
  }
  const found = files.flatMap((path) => {
    const raw = textOf(path);
    return raw === null ? [] : [{ raw, extension: extname(path).slice(1) }];
  });
  // With an object it looks for no file with settings, and with texts for no other file.
  const make = (settings: Settings, content: object[], sheet: Root) =>
    postcss([tailwind({ ...settings, content: [...content, { raw: "" }] })]).process(sheet, { from: file, to: file, map: { inline: false, annotation: false, prev: false, sourcesContent: true } });
  const { css, map } = await make(settings, [...own, ...found], sheet.clone());
  return {
    css,
    map: map.toJSON(),
    hasContent: patterns.length + own.length > 0,
    bare: async () => (await make(settings, [], sheet)).css,
    plain: async (words) => (await make({}, words.map((raw) => ({ raw })), postcss.parse("@tailwind utilities;", { from: file }))).css,
  };
}
