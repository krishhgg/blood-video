// Settings for other bundlers, which are not applied, and the public folder, in remotion.config.ts and what it imports.
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { builtinModules, SourceMap, type SourceMapPayload } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import * as esbuild from "esbuild";
import { byText, isImportableAsset, isInside, toPosix } from "./assets.ts";
import { type Diagnostic, locate, problem, type SourcePosition } from "./diagnostics.ts";
import { loaderOf, readable } from "./loader.ts";
import { isPlainPath } from "./not-found.ts";
import { realPath } from "./real-path.ts";
import { sourcePath } from "./source-map.ts";
import { hasThree, installedMajor } from "./tailwind.ts";
import type { Named } from "./tailwind-3.ts";

const FOLLOWING = Symbol("following");
const CODE = /\.([cm]?[jt]s|[jt]sx)$/;
/** Files that hold no code for an import: besides these, pictures, fonts, sound and video. */
const NO_CODE = /\.(css|scss|sass|less|ya?ml|toml|csv)$/i;
/** Modules of Node that load no code. */
const HARMLESS = /^(node:)?(path|url|os|fs|util)$/;
/** Marks a file that require() loads. A file that is imported too is then read twice. */
const REQUIRED = "#required";
/** The modules of Remotion that have `Config`. */
const CONFIG = /^@remotion\/cli(\/config)?$/;
/** Each has only `enableTailwind`, which compiles stylesheets for this version of Tailwind, and so does this bundler. */
const TAILWIND = new Map([["@remotion/tailwind-v4", 4], ["@remotion/tailwind", 3]] as const);
const MADE_UP = "blood-video-config";
const WHOLE = "_whole";
/** What Tailwind 3 and its override do anyway, without spaces. autoprefixer rewrites CSS for old browsers. */
const USUAL_POSTCSS = /^(?:module\.exports=|exportdefault)\{plugins:\{"?tailwindcss"?:\{\},"?autoprefixer"?:\{\},?\},?\};?$/;
const POSTCSS = /^(postcss\.config\.[cm]?[jt]s|\.postcssrc(\..+)?)$/;

const configLoader = (path: string) => (CODE.test(path) ? loaderOf(path) : "js");

/**
 * The code of the project that the config is made of, by file, and what it takes that cannot be read. esbuild follows the imports,
 * and nothing of it runs. `others` are more names that it
 * imports from the module of Config, each as its file writes it.
 */
async function read(root: string, config: string, others: ReadonlyMap<string, string> = new Map()): Promise<{ files: Map<string, string>; unknown: string[]; publicFolders: Diagnostic[]; publicFolder: PublicFolder | null; tailwind: Override | null }> {
  const files = new Map<string, string>();
  const unknown = new Set<string>();
  const publicFolders: Diagnostic[] = [];
  let publicFolder: PublicFolder | null = null;
  let tailwind: Override | null = null;
  // No code of a project has this name. So wherever it is in the output, the code uses Config there.
  const name = `config_${randomUUID().replaceAll("-", "")}`;
  const follow: esbuild.Plugin = {
    name: "blood-video-config",
    setup(build) {
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, namespace, resolveDir, pluginData }) => {
        if (kind === "entry-point" || pluginData === FOLLOWING) return undefined;
        const external = { path, external: true };
        if (namespace === MADE_UP || HARMLESS.test(path)) return external;
        // What require() and import() give cannot be followed.
        if (CONFIG.test(path)) return kind === "import-statement" ? { path: "config", namespace: MADE_UP } : { ...external, warnings: [{ text: "", detail: MADE_UP }] };
        if (TAILWIND.has(path as "@remotion/tailwind") && kind === "import-statement") return external;
        const isBuiltin = path.startsWith("node:") || builtinModules.includes(path);
        const found = isBuiltin ? null : await build.resolve(path, { kind, importer, resolveDir, pluginData: FOLLOWING });
        if (found !== null && found.errors.length === 0 && found.namespace === "file" && !/[\\/]node_modules[\\/]/.test(found.path) && isInside(realPath(root), realPath(found.path))) return kind === "require-call" ? { ...found, suffix: REQUIRED } : found;
        unknown.add(`takes in "${path}", which is not read here`);
        return external;
      });
      build.onLoad({ filter: /.*/, namespace: MADE_UP }, () => ({
        // The default export could be all of the module, with Config in it.
        contents: `import { ${name} } from "${MADE_UP}";\nimport { ${name}${WHOLE} } from "${MADE_UP}";\nconst other = 0;\nexport { ${[`${name} as Config`, `${name}${WHOLE} as default`, ...[...others.values()].map((one) => `other as ${one}`)].join(", ")} };\n`,
      }));
      build.onLoad({ filter: /.*/ }, ({ path, suffix }) => {
        // For require(), only .json is data. Node reads any other file as JavaScript.
        if (path.endsWith(".json") || (suffix !== REQUIRED && (NO_CODE.test(path) || isImportableAsset(path)))) return { contents: "" };
        const file = toPosix(relative(realPath(root), realPath(path)));
        try {
          const contents = readable(readFileSync(path, "utf8"));
          files.set(file, contents);
          return { contents, loader: configLoader(path) };
        } catch {
          unknown.add(`takes in ${file}, which cannot be read`);
          return { contents: "" };
        }
      });
    },
  };
  try {
    const { warnings, outputFiles } = await esbuild.build({
      absWorkingDir: root,
      entryPoints: [`./${config}`],
      bundle: true,
      write: false,
      platform: "node",
      // Only this format allows await outside of functions.
      format: "esm",
      outfile: "config.js",
      sourcemap: "external",
      // Joins parts of a text, also of a name in brackets.
      minifySyntax: true,
      charset: "utf8",
      // A file with an override is read, whatever "sideEffects" says.
      ignoreAnnotations: true,
      logLevel: "silent",
      logOverride: { "unsupported-dynamic-import": "warning", "unsupported-require-call": "warning", "indirect-require": "warning" },
      plugins: [follow],
    });
    const [output = "", map = "{}"] = [".js", ".js.map"].map((ending) => outputFiles.find(({ path }) => path.endsWith(ending))?.text);
    const { found, only } = otherPublicFolders(root, config, files, name, output, JSON.parse(map) as SourceMapPayload);
    publicFolders.push(...found);
    tailwind = onlyTailwind(name, await statementsOf(output));
    for (const { detail, location } of warnings) if (detail === MADE_UP && location) publicFolders.push(uncertainFolder(positionOf(location)));
    for (const { id, location } of warnings) if (/^(unsupported-(dynamic-import|require-call)|indirect-require)$/.test(id)) unknown.add(`loads something in ${location?.file}:${location?.line}, and it cannot be told what`);
    if (only !== null && publicFolders.length === 1 && startsStatement(await statementsOf(output), name)) publicFolder = only;
  } catch (error) {
    const { errors } = error as Partial<esbuild.BuildFailure>;
    if (!errors?.length) throw error;
    // The made-up module has only what is asked of it.
    const more = new Map(others);
    for (const { text, location } of errors) {
      const missing = /^No matching export in [^]* for import ("[^]*")$/.exec(text)?.[1];
      if (missing === undefined || location === null || more.has(missing)) continue;
      const written = Buffer.from(location.lineText).subarray(location.column, location.column + location.length).toString();
      // A name in quotes can go on in the next line.
      more.set(missing, /^["']/.test(written) && !(written.length > 1 && written.endsWith(written.charAt(0))) ? missing : written);
    }
    if (more.size > others.size) return read(root, config, more);
    // The bundle does not need the config, so that is no error here.
    for (const { location } of errors) unknown.add(`needs ${location?.file ?? config}, which has an error`);
    // Nobody can tell what is code there.
    for (const [file, code] of files) {
      const found = locate(file, code, /\bsetPublicDir\b/);
      if (found) publicFolders.push(uncertainFolder(found.at));
    }
  }
  return { files, unknown: [...unknown].sort(byText), publicFolders, publicFolder, tailwind };
}

const OVERRIDE = /\boverride(Webpack|Rspack|Bundler)Config\b/;

/** An override that only turns on Tailwind. */
interface Override {
  version: 3 | 4;
  /** `configLocation` as it is written, for version 3. */
  settings?: string;
}

/**
 * The only override, if that is enableTailwind, given as it is or in a function that does nothing else. It has to be a
 * statement of its own, because nobody knows whether one in a function or behind a condition is called. `output` is from statementsOf(),
 * with `name` for every use of Config. Recorded with Remotion 4.0.550: the override for version 4 does
 * not read the project's settings for PostCSS, and the one for version 3 does.
 */
function onlyTailwind(name: string, output: string): Override | null {
  const found: Override[] = [];
  let rest = output;
  for (const [, names = "", from] of output.matchAll(/^import \{([^}]*)\} from "([^"\n]*)";$/gm)) {
    const version = TAILWIND.get(from as "@remotion/tailwind");
    if (version === undefined) continue;
    for (const one of names.split(",")) {
      const [is, renamed = "enableTailwind"] = /^\s*enableTailwind(?: as ([\w$]+))?\s*$/.exec(one) ?? [];
      if (is === undefined) continue;
      const own = renamed.replaceAll("$", "\\$");
      const options = version === 3 ? /(?:, \{ configLocation: ("[^"\\\n]*") \})?/.source : "()";
      rest = rest.replace(new RegExp(`^${name}\\.${OVERRIDE.source}\\((?:${own}|\\(([\\w$]+)\\) => ${own}\\(\\2${options}\\))\\);$`, "gm"), (...[, , , settings]: (string | undefined)[]) => {
        found.push({ version, ...(settings && { settings }) });
        return "";
      });
    }
  }
  return found.length === 0 || OVERRIDE.test(rest) || found.some(({ version, settings }) => version !== found[0]!.version || settings !== found[0]!.settings) ? null : found[0]!;
}

const positionOf = ({ file, line, column, lineText }: esbuild.Location): SourcePosition => ({ file: file.replace(REQUIRED, ""), line, column: Buffer.from(lineText).subarray(0, column).toString().length + 1 });

const PUBLIC_FIX = "Call setPublicDir once, with a plain text and outside of conditions and functions. Or make public/ in the project's folder this folder, or a link to it, and remove this line.";
const uncertainFolder = (at: SourcePosition): Diagnostic => ({
  ...problem("ignoredSettings", "setPublicDir", "it cannot be told which public folder this sets, if any, and public/ is used", PUBLIC_FIX, at),
  severity: "warning",
});

const SPACE = /(?:\s|\/\*[^]*?\*\/|\/\/.*\n)*/.source;
/** After the name of Config: a member by its name, and for setPublicDir its first argument, if that is a plain text. */
const MEMBER = /^\??\.\s*([\w$]+)/;
const FOLDER = new RegExp(`^\\??\\.\\s*setPublicDir(?:\\?\\.)?\\(${SPACE}(?:"((?:[^"\\\\]|\\\\.)*)"|'((?:[^'\\\\]|\\\\.)*)'|\`((?:[^\`\\\\$]|\\\\.)*)\`)${SPACE}[,)]`);

/**
 * Where the config sets another public folder than public/. `output` is its code as esbuild prints it, with `name` for every use of
 * Config, whatever it is called in a file. Anything but a member by its name could be a call too, so it is a warning.
 * `only` is the one folder that is set, if there is no other call.
 */
function otherPublicFolders(root: string, config: string, files: ReadonlyMap<string, string>, name: string, output: string, payload: SourceMapPayload): { found: Diagnostic[]; only: PublicFolder | null } {
  const map = new SourceMap(payload);
  const found: Diagnostic[] = [];
  const set: PublicFolder[] = [];
  let calls = 0;
  // Not in the import of the made-up module, and not in what the config itself exports.
  const uses = new RegExp(`\\n|${name}(${WHOLE})?\\b(?! \\} from | as )`, "g");
  let line = 0;
  let start = 0;
  for (const { 0: text, 1: whole, index } of output.matchAll(uses)) {
    if (text === "\n") {
      line += 1;
      start = index + 1;
      continue;
    }
    const entry = map.findEntry(line, index - start);
    const file = "originalSource" in entry ? sourcePath(entry.originalSource)?.replace(REQUIRED, "") : undefined;
    const known = "originalSource" in entry && file && files.has(file) ? { file, line: entry.originalLine + 1, column: entry.originalColumn + 1 } : { file: config, line: 1, column: 1 };
    const after = output.slice(index + text.length);
    const member = whole === undefined ? MEMBER.exec(after)?.[1] : undefined;
    if (member !== undefined && member !== "setPublicDir") continue;
    calls += 1;
    const folder = member === undefined ? undefined : FOLDER.exec(after)?.slice(1).find((text) => text !== undefined);
    if (folder === undefined) {
      found.push(uncertainFolder(known));
      continue;
    }
    // Recorded with Remotion 4.0.550: an empty text means public/.
    if (folder === "" || (!folder.includes("\\") && resolve(root, folder) === resolve(root, "public"))) continue;
    if (!folder.includes("\\")) set.push({ path: folder, at: known });
    // Any other text could hold a password.
    const shown = isPlainPath(folder.replace(/\/$/, "")) ? `"${folder}"` : "the folder that is set here";
    found.push(problem("ignoredSettings", "setPublicDir", `${shown} is not used as the public folder, only public/ is`, PUBLIC_FIX, known));
  }
  return { found, only: calls === 1 ? (set[0] ?? null) : null };
}

/**
 * The same code, in which a line at the left edge is the start or the end of a statement outside of functions, blocks and conditions.
 * esbuild writes it so if there are no comments, and the first pass takes them out.
 */
async function statementsOf(output: string): Promise<string> {
  const print = async (code: string, minifyWhitespace: boolean) => (await esbuild.transform(code, { format: "esm", charset: "utf8", logLevel: "silent", minifyWhitespace })).code;
  return print(await print(output, true), false);
}

/** Whether a statement begins with a call of setPublicDir on `name`. */
const startsStatement = (statements: string, name: string): boolean => new RegExp(`^${name}\\??\\.setPublicDir\\b`, "m").test(statements);

/** A public folder that the config sets, as it is written there. */
export interface PublicFolder {
  path: string;
  at: SourcePosition;
}

/** What the Remotion config of a project means for the bundle. */
export interface ConfigReport {
  /** Settings for a bundler that are not applied. */
  ignored: Diagnostic[];
  /** Public folders that are not used. */
  publicFolders: Diagnostic[];
  /** The folder that is used. Without it, that is public/. */
  publicFolder: PublicFolder | null;
  /** Whether it can be no other folder. It may be if the config names one that is not used, or takes in something that is not read here. */
  isPublicFolderSure: boolean;
  /** The settings for Tailwind 3 that an accepted override names. */
  tailwindSettings: Named | null;
  /** Whether Remotion runs the project's PostCSS with it, which only the override for Tailwind 3 asks for. See postcssSettings(). */
  usesPostcss: boolean;
}

/** The settings for PostCSS in a folder, or null if it has none. Those that do no more than Tailwind 3 and its override do anyway are left out. */
function postcssIn(root: string, readable: readonly string[], folder: string): Diagnostic[] | null {
  const list = (path: string): string[] => {
    try {
      return readdirSync(path);
    } catch {
      return []; // A folder above the project can be closed for us, and most have no .config.
    }
  };
  const all = list(folder);
  const files = [...all.filter((name) => POSTCSS.test(name)), ...(all.includes(".config") ? list(join(folder, ".config")).filter((name) => /^postcssrc(\..+)?$/.test(name)).map((name) => `.config/${name}`) : [])].sort(byText);
  let manifest = "{}";
  let own: unknown = null; // What cannot be opened counts as settings, because nobody knows what is in it.
  try {
    if (all.includes("package.json")) manifest = readFileSync(join(folder, "package.json"), "utf8");
    own = undefined;
    own = (JSON.parse(manifest) as { postcss?: unknown } | null)?.postcss;
  } catch {
    // The bundler reports such a package.json itself, if it needs it.
  }
  if (files.length === 0 && own === undefined) return null;
  const nameOf = (name: string) => toPosix(relative(root, join(folder, name)));
  const refused = (feature: string, at: SourcePosition) =>
    problem("ignoredSettings", feature, "these settings are not applied, and enableTailwind() for Tailwind 3 uses them", "Import stylesheets that PostCSS has already processed. Or, if only tailwindcss and autoprefixer in them matter, write only these two. Or pass --ignore-bundler-settings to bundle without them. The output may then differ.", at);
  const found = files.filter((name) => {
    const path = join(folder, name);
    // Nobody has allowed to read what lies outside of the project, or behind a link that leads there.
    if (!existsSync(path) || !readable.some((one) => isInside(one, realPath(path)))) return true;
    try {
      return !USUAL_POSTCSS.test(readFileSync(path, "utf8").replace(/\/\*[^]*?\*\/|^\s*\/\/.*$|\s/gm, "").replaceAll("'", '"'));
    } catch {
      return true; // A file that is closed for us, or a folder of that name.
    }
  });
  const problems = found.map((name) => refused(nameOf(name), { file: nameOf(name), line: 1, column: 1 }));
  if (own === undefined || JSON.stringify(own) === '{"plugins":{"tailwindcss":{},"autoprefixer":{}}}') return problems;
  const file = nameOf("package.json");
  return [...problems, refused(`postcss in ${file}`, locate(file, manifest, /"postcss"\s*:/)?.at ?? { file, line: 1, column: 1 })];
}

/**
 * The settings for PostCSS that Remotion would use for these stylesheets with the override for Tailwind 3. Recorded with Remotion 4.0.550: it looks
 * from the folder of each stylesheet upwards, also above the project, and takes those of the first folder that has any. In that folder we count all,
 * so that nobody has to know which of them comes first.
 */
export function postcssSettings(root: string, readable: readonly string[], sheets: Iterable<string>): Diagnostic[] {
  const known = new Map<string, Diagnostic[] | null>();
  const found = new Map<string, Diagnostic>();
  for (const sheet of sheets) {
    for (let folder = dirname(realPath(sheet)); ; folder = dirname(folder)) {
      if (!known.has(folder)) known.set(folder, postcssIn(root, readable, folder));
      const problems = known.get(folder);
      for (const one of problems ?? []) found.set(one.feature, one);
      if (problems != null || dirname(folder) === folder) break;
    }
  }
  return [...found].sort(([a], [b]) => byText(a, b)).map(([, one]) => one);
}

/** Where a config names the settings of Tailwind. */
const placeOfSettings = (files: ReadonlyMap<string, string>, config: string): SourcePosition =>
  [...files].map(([file, code]) => locate(file, code, /\bconfigLocation\b/)?.at).find((at) => at !== undefined) ?? { file: config, line: 1, column: 1 };

/**
 * Looks for overrides for another bundler and for another public folder. Files with settings for PostCSS do not count by
 * themselves: recorded with Remotion 4.0.550, whose bundler does not even read them unless such an override asks for it. A
 * project often has one for its website.
 */
export async function readConfig(root: string): Promise<ConfigReport> {
  const names = readdirSync(root).sort(byText);
  const configs = await Promise.all(names.filter((name) => /^remotion\.config\.[cm]?[jt]s$/.test(name)).map(async (name) => ({ name, ...(await read(root, name)) })));
  // Version 3 compiles only with the copy of the project, so another one there would not do what the override says.
  const isApplied = (one: Override | null) => one !== null && (one.version === 4 || [3, null].includes(installedMajor(root)));
  const files = new Map(configs.filter(({ tailwind }) => !isApplied(tailwind)).flatMap(({ files }) => [...files]));
  const sorted = [...files].sort(([a], [b]) => byText(a, b));
  // With two configs it is not known which one counts.
  const publicFolder = configs.length === 1 ? configs[0]!.publicFolder : null;
  // Two configs can take in the same file, and so can import and require().
  const found = configs.flatMap((config) => config.publicFolders).sort((a, b) => byText(b.severity, a.severity));
  // What is certain comes last, and so it stays.
  const publicFolders = publicFolder !== null ? [] : [...new Map(found.map((one) => [JSON.stringify(one.source), one])).values()];
  const isPublicFolderSure = configs.every(({ unknown }) => unknown.length === 0) && publicFolders.length === 0;
  // The render command puts the whole command in the place of these two options, so they stay side by side.
  const [forThree, others] = hasThree(root)
    ? ["If it is for Tailwind 3, try --project-tailwind --ignore-bundler-settings. Then the code of the installed tailwindcss runs, with all rights of this process, and the rest of the override is left out. For anything else: ", "PostCSS"]
    : ["", "Tailwind or PostCSS"];
  const overrides = sorted.flatMap(([file, code]) => {
    const override = locate(file, code, OVERRIDE);
    return override ? [problem("ignoredSettings", override.found, "this override is not applied", `${forThree}Move path aliases to compilerOptions.paths in tsconfig.json. If it is for ${others}, import stylesheets that are already compiled. Then pass --ignore-bundler-settings to bundle without the override. The output may then differ.`, override.at)] : [];
  });
  const postcss = names.find((name) => POSTCSS.test(name));
  const three = configs.find(({ tailwind }) => tailwind?.version === 3 && isApplied(tailwind));
  const settings = three?.tailwind?.settings;
  const tailwindSettings = settings === undefined ? null : { path: resolve(root, JSON.parse(settings) as string), at: placeOfSettings(three!.files, three!.name) };
  const usesPostcss = three !== undefined;
  const [config] = configs.filter(({ unknown }) => unknown.length > 0);
  if (overrides.length > 0 || postcss === undefined || config === undefined || usesPostcss) return { ignored: overrides, publicFolders, publicFolder, isPublicFolderSure, tailwindSettings, usesPostcss };
  const warning: Diagnostic = {
    ...problem("ignoredSettings", postcss, `these settings are not applied, and it is not known whether they should be: ${config.name} ${config.unknown[0]}`, "If the stylesheets of the video need them, import stylesheets that PostCSS has already processed. If they are only for a website, pass --ignore-bundler-settings.", { file: postcss, line: 1, column: 1 }),
    severity: "warning",
  };
  return { ignored: [warning], publicFolders, publicFolder, isPublicFolderSure, tailwindSettings, usesPostcss };
}
