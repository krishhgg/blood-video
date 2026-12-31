// Settings for other bundlers and for the video, which are not applied, and the public folder, in remotion.config.ts and what it imports.
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules, SourceMap, type SourceMapPayload } from "node:module";
import { relative, resolve } from "node:path";
import * as esbuild from "esbuild";
import { byText, isImportableAsset, isInside, toPosix } from "./assets.ts";
import { type Diagnostic, locate, problem, type SourcePosition } from "./diagnostics.ts";
import { loaderOf, readable } from "./loader.ts";
import { isPlainPath } from "./not-found.ts";
import { argumentOf, outputSettings, REPORTED_NAMES, type SettingUse, type SettingValue, uncertainSetting } from "./output-settings.ts";
import { realPath } from "./real-path.ts";
import { sourcePath } from "./source-map.ts";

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
/** Its name in a text that is no import, as esbuild prints it. */
const CONFIG_TEXT = /(?<!\b(?:from|import)\s*)["'`]@remotion\/cli(?:\/config)?["'`]/;
/** `const { Config } = require(…)` or `const cli = require(…)` as a statement of its own, at the start of a line. */
const CONFIG_REQUIRE = /^([ \t]*)(?:const|let|var)(?:\s+([A-Za-z_$][\w$]*)|\s*(\{[\w$\s,:]*\}))\s*=\s*require\(\s*(["'])(@remotion\/cli(?:\/config)?)\4\s*\)(?=[ \t]*(?:;|$|\/[/*]))/gm;
const MADE_UP = "blood-video-config";
const WHOLE = "_whole";
const POSTCSS = /^(postcss\.config\.[cm]?[jt]s|\.postcssrc(\..+)?)$/;

/**
 * The same as imports, which esbuild follows to each use. Every other character keeps its place, but for a line that goes on after
 * a declaration without any spare place.
 */
const withImports = (code: string) => code.replace(CONFIG_REQUIRE, (all: string, indent: string, whole: string | undefined, names: string | undefined, quote: string, path: string) => {
  const statement = `${indent}import${whole === undefined ? names!.replace(/\s*:\s*/g, " as ") : `*as ${whole} `}from${quote}${path}${quote}`;
  const lines = all.split("\n").length - statement.split("\n").length;
  return statement + "\n".repeat(Math.max(lines, 0)) + " ".repeat(Math.max(all.length - statement.length - lines, 0));
});

const configLoader = (path: string) => (CODE.test(path) ? loaderOf(path) : "js");

/**
 * The code of the project that the config is made of, by file, and what it takes that cannot be read. esbuild follows the imports,
 * and nothing of it runs. `others` are more names that it
 * imports from the module of Config, each as its file writes it. Without `followsRequire`, what require() gives is not followed.
 */
async function read(root: string, config: string, others: ReadonlyMap<string, string> = new Map(), followsRequire = true): Promise<{ files: Map<string, string>; unknown: string[]; publicFolders: Diagnostic[]; publicFolder: PublicFolder | null; settings: SettingUse[]; unread: Diagnostic[] }> {
  const files = new Map<string, string>();
  const unknown = new Set<string>();
  const publicFolders: Diagnostic[] = [];
  let publicFolder: PublicFolder | null = null;
  const settings: SettingUse[] = [];
  const unread: Diagnostic[] = [];
  let hasRequire = false;
  // No code of a project has this name. So wherever it is in the output, the code uses Config there.
  const name = `config_${randomUUID().replaceAll("-", "")}`;
  const follow: esbuild.Plugin = {
    name: "blood-video-config",
    setup(build) {
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, namespace, resolveDir, pluginData }) => {
        if (kind === "entry-point" || pluginData === FOLLOWING) return undefined;
        const external = { path, external: true };
        if (namespace === MADE_UP || HARMLESS.test(path)) return external;
        // What import() gives cannot be followed, and nor can require() but for its plain forms, which are imports by now.
        if (CONFIG.test(path)) return kind === "import-statement" ? { path: "config", namespace: MADE_UP } : { ...external, warnings: [{ text: "", detail: MADE_UP }] };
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
          const followed = followsRequire ? withImports(contents) : contents;
          hasRequire ||= followed !== contents;
          return { contents: followed, loader: configLoader(path) };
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
    const uses = usesOf(config, files, name, output, JSON.parse(map) as SourceMapPayload);
    const { found, only } = otherPublicFolders(root, uses);
    publicFolders.push(...found);
    for (const { detail, location } of warnings) if (detail === MADE_UP && location) publicFolders.push(uncertainConfig(positionOf(location)));
    // Another way to load it, such as with createRequire() or require() under another name.
    if (!warnings.some(({ detail }) => detail === MADE_UP) && CONFIG_TEXT.test(await withoutComments(output))) {
      const places = [...files].map(([file, code]) => locate(file, code, CONFIG_TEXT)?.at);
      publicFolders.push(uncertainConfig(places.find((at) => at !== undefined) ?? { file: config, line: 1, column: 1 }));
    }
    for (const { id, location } of warnings) if (/^(unsupported-(dynamic-import|require-call)|indirect-require)$/.test(id)) unknown.add(`loads something in ${location?.file}:${location?.line}, and it cannot be told what`);
    if (only !== null && publicFolders.length === 1 && (await startsStatement(output, name))) publicFolder = only;
    settings.push(...(await settingUses(output, name, uses)));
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
    if (more.size > others.size) return read(root, config, more, followsRequire);
    // An import can stand only outside of functions and blocks, and nothing can change what it gives.
    if (hasRequire) return read(root, config, new Map(), false);
    // The bundle does not need the config, so that is no error here.
    for (const { location } of errors) unknown.add(`needs ${location?.file ?? config}, which has an error`);
    // Nobody can tell what is code there.
    for (const [file, code] of files) {
      const found = locate(file, code, /\bsetPublicDir\b/);
      if (found) publicFolders.push(uncertainFolder(found.at));
      for (const setting of REPORTED_NAMES) {
        const use = locate(file, code, new RegExp(`\\b${setting}\\b`));
        if (use) unread.push(uncertainSetting(setting, use.at));
      }
    }
  }
  return { files, unknown: [...unknown].sort(byText), publicFolders, publicFolder, settings, unread };
}

const positionOf = ({ file, line, column, lineText }: esbuild.Location): SourcePosition => ({ file: file.replace(REQUIRED, ""), line, column: Buffer.from(lineText).subarray(0, column).toString().length + 1 });

const PUBLIC_FIX = "Call setPublicDir once, with a plain text and outside of conditions and functions. Or make public/ in the project's folder this folder, or a link to it, and remove this line.";
const uncertainFolder = (at: SourcePosition): Diagnostic => ({
  ...problem("ignoredSettings", "setPublicDir", "it cannot be told which public folder this sets, if any, and public/ is used", PUBLIC_FIX, at),
  severity: "warning",
});

/** Config itself is passed on, used in another way than for a call of a setting, or loaded in a way that is not followed. */
const uncertainConfig = (at: SourcePosition): Diagnostic => ({
  ...problem(
    "ignoredSettings",
    "Config",
    "it cannot be told what is set with Config here. Any setting may be missing in this report, also one that would make another film, and public/ is used as the public folder",
    'Take it with `import { Config } from "@remotion/cli/config"`, and call every setting on Config itself, outside of conditions and functions.',
    at,
  ),
  severity: "warning",
});

const SPACE = /(?:\s|\/\*[^]*?\*\/|\/\/.*\n)*/.source;
/** After the name of Config: a member by its name, and for setPublicDir its first argument, if that is a plain text. */
const MEMBER = /^\??\.\s*([\w$]+)/;
const FOLDER = new RegExp(`^\\??\\.\\s*setPublicDir(?:\\?\\.)?\\(${SPACE}(?:"((?:[^"\\\\]|\\\\.)*)"|'((?:[^'\\\\]|\\\\.)*)'|\`((?:[^\`\\\\$]|\\\\.)*)\`)${SPACE}[,)]`);

/** A use of Config. `member` is the name after it, and undefined if there is none. `after` is the code from there on. */
interface ConfigUse {
  member: string | undefined;
  after: string;
  at: SourcePosition;
}

/** Every use of Config that `name` stands for, but not its import, and not what the config itself exports. */
const usePattern = (name: string) => new RegExp(`\\n|${name}(${WHOLE})?\\b(?! \\} from | as )`, "g");

/** `output` is the code of the config as esbuild prints it, with `name` for every use of Config, whatever it is called in a file. */
function usesOf(config: string, files: ReadonlyMap<string, string>, name: string, output: string, payload: SourceMapPayload): ConfigUse[] {
  const map = new SourceMap(payload);
  const uses: ConfigUse[] = [];
  let line = 0;
  let start = 0;
  for (const { 0: text, 1: whole, index } of output.matchAll(usePattern(name))) {
    if (text === "\n") {
      line += 1;
      start = index + 1;
      continue;
    }
    const entry = map.findEntry(line, index - start);
    const file = "originalSource" in entry ? sourcePath(entry.originalSource)?.replace(REQUIRED, "") : undefined;
    const at = "originalSource" in entry && file && files.has(file) ? { file, line: entry.originalLine + 1, column: entry.originalColumn + 1 } : { file: config, line: 1, column: 1 };
    const after = output.slice(index + text.length);
    uses.push({ member: whole === undefined ? MEMBER.exec(after)?.[1] : undefined, after, at });
  }
  return uses;
}

/** The settings by their name, with what the code without comments says about them. */
async function settingUses(output: string, name: string, uses: readonly ConfigUse[]): Promise<SettingUse[]> {
  const code = await withoutComments(output);
  const plain = [...code.matchAll(usePattern(name))].filter(([text]) => text !== "\n");
  if (plain.length !== uses.length) throw new Error("the config has other settings without its comments");
  return uses.flatMap(({ member, at }, index) => {
    if (member === undefined) return [];
    const { 0: text, index: start } = plain[index]!;
    return [{ name: member, value: argumentOf(code.slice(start + text.length)), runs: start === 0 || code[start - 1] === "\n", at }];
  });
}

/**
 * Where the config sets another public folder than public/. Anything but a member by its name could be a call too, so it is a
 * warning. `only` is the one folder that is set, if there is no other call.
 */
function otherPublicFolders(root: string, uses: readonly ConfigUse[]): { found: Diagnostic[]; only: PublicFolder | null } {
  const found: Diagnostic[] = [];
  const set: PublicFolder[] = [];
  let calls = 0;
  for (const { member, after, at: known } of uses) {
    if (member !== undefined && member !== "setPublicDir") continue;
    calls += 1;
    const folder = member === undefined ? undefined : FOLDER.exec(after)?.slice(1).find((text) => text !== undefined);
    if (folder === undefined) {
      found.push(member === undefined ? uncertainConfig(known) : uncertainFolder(known));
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

/** Whether the code begins a statement with a call of setPublicDir on `name`, outside of functions, blocks and conditions. */
async function startsStatement(output: string, name: string): Promise<boolean> {
  // Without comments, esbuild begins a line at the left edge only with a statement or with the end of one.
  return new RegExp(`^${name}\\??\\.setPublicDir\\b`, "m").test(await withoutComments(output));
}

/** The first pass takes the comments out, and the second one gives each statement its line. */
async function withoutComments(output: string): Promise<string> {
  const print = async (code: string, minifyWhitespace: boolean) => (await esbuild.transform(code, { format: "esm", charset: "utf8", logLevel: "silent", minifyWhitespace })).code;
  return print(await print(output, true), false);
}

/** A public folder that the config sets, as it is written there. */
export interface PublicFolder {
  path: string;
  at: SourcePosition;
}

/** A setting that is read here. `value` is null if it cannot be told what it is, or whether the line runs. */
export interface SetValue<T> {
  value: T | null;
  at: SourcePosition;
}

const unknownAt = (at: SourcePosition | null) => (at === null ? null : { value: null, at });

/** The last call counts, if it is certain that all of them run, and no other: `unfollowed` is where Config goes out of sight. */
function valueOf<T extends SettingValue>(uses: readonly SettingUse[], unfollowed: SourcePosition | null, setting: string, isValue: (value: SettingValue) => value is T): SetValue<T> | null {
  const calls = uses.filter(({ name }) => name === setting);
  const last = calls.at(-1);
  if (last === undefined) return null;
  return { value: unfollowed === null && calls.every(({ runs }) => runs) && isValue(last.value) ? last.value : null, at: last.at };
}

/** What the Remotion config of a project means for the bundle. */
export interface ConfigReport {
  /** Settings for a bundler that are not applied. */
  ignored: Diagnostic[];
  /** What the config sets for these, each where it is set. */
  envLocation: SetValue<string> | null;
  entryPoint: SetValue<string> | null;
  output: SetValue<string> | null;
  overwrite: SetValue<boolean> | null;
  /** Settings for the video that are not applied. */
  settings: Diagnostic[];
  /** Public folders that are not used. */
  publicFolders: Diagnostic[];
  /** The folder that is used. Without it, that is public/. */
  publicFolder: PublicFolder | null;
  /** Whether it can be no other folder. It may be if the config names one that is not used, or takes in something that is not read here. */
  isPublicFolderSure: boolean;
}

/**
 * Looks for overrides for another bundler and for another public folder. Files with settings for PostCSS do not count by
 * themselves: recorded with Remotion 4.0.550, whose bundler does not even read them unless such an override asks for it. A
 * project often has one for its website.
 */
export async function readConfig(root: string): Promise<ConfigReport> {
  const names = readdirSync(root).sort(byText);
  const configs = await Promise.all(names.filter((name) => /^remotion\.config\.[cm]?[jt]s$/.test(name)).map(async (name) => ({ name, ...(await read(root, name)) })));
  const files = new Map(configs.flatMap(({ files }) => [...files]));
  const sorted = [...files].sort(([a], [b]) => byText(a, b));
  // With two configs it is not known which one counts.
  const publicFolder = configs.length === 1 ? configs[0]!.publicFolder : null;
  // Two configs can take in the same file, and so can import and require().
  const found = configs.flatMap((config) => config.publicFolders).sort((a, b) => byText(b.severity, a.severity));
  // What is certain comes last, and so it stays.
  const publicFolders = publicFolder !== null ? [] : [...new Map(found.map((one) => [JSON.stringify(one.source), one])).values()];
  const isPublicFolderSure = configs.every(({ unknown }) => unknown.length === 0) && publicFolders.length === 0;
  // With two configs, it cannot be told which one runs.
  const uses = configs.flatMap((config) => (configs.length === 1 ? config.settings : config.settings.map((use) => ({ ...use, runs: false }))));
  const settings = [...outputSettings(uses), ...configs.flatMap(({ unread }) => unread)];
  // If Config is reached in a way that is not followed, that can set anything.
  const unfollowed = found.find(({ feature }) => feature === "Config")?.source ?? null;
  const isText = (value: SettingValue) => typeof value === "string";
  const forCommand = {
    envLocation: valueOf(uses, unfollowed, "setDotEnvLocation", isText) ?? unknownAt(unfollowed),
    entryPoint: valueOf(uses, unfollowed, "setEntryPoint", isText) ?? unknownAt(unfollowed),
    // The one warning about Config is enough for these.
    output: valueOf(uses, unfollowed, "setOutputLocation", isText),
    overwrite: valueOf(uses, unfollowed, "setOverwriteOutput", (value) => typeof value === "boolean"),
  };
  const overrides = sorted.flatMap(([file, code]) => {
    const override = locate(file, code, /\boverride(Webpack|Rspack|Bundler)Config\b/);
    return override ? [problem("ignoredSettings", override.found, "this override is not applied", "Move path aliases to compilerOptions.paths in tsconfig.json. If it is for Tailwind or PostCSS, import stylesheets that are already compiled. Then pass --ignore-bundler-settings to bundle without the override. The output may then differ.", override.at)] : [];
  });
  const postcss = names.find((name) => POSTCSS.test(name));
  const [config] = configs.filter(({ unknown }) => unknown.length > 0);
  if (overrides.length > 0 || postcss === undefined || config === undefined) return { ignored: overrides, ...forCommand, settings, publicFolders, publicFolder, isPublicFolderSure };
  const warning: Diagnostic = {
    ...problem("ignoredSettings", postcss, `these settings are not applied, and it is not known whether they should be: ${config.name} ${config.unknown[0]}`, "If the stylesheets of the video need them, import stylesheets that PostCSS has already processed. If they are only for a website, pass --ignore-bundler-settings.", { file: postcss, line: 1, column: 1 }),
    severity: "warning",
  };
  return { ignored: [warning], ...forCommand, settings, publicFolders, publicFolder, isPublicFolderSure };
}
