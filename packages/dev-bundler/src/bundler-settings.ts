// Settings for other bundlers and the public folder, in remotion.config.ts and what it imports. They are not applied, so the output could be wrong.
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { relative, resolve } from "node:path";
import * as esbuild from "esbuild";
import { byText, isImportableAsset, isInside, toPosix } from "./assets.ts";
import { type Diagnostic, locate, positionAt, problem } from "./diagnostics.ts";
import { ANY_DECORATORS, loaderOf } from "./loader.ts";
import { realPath } from "./real-path.ts";

const FOLLOWING = Symbol("following");
const CODE = /\.([cm]?[jt]s|[jt]sx)$/;
/** Files that hold no code for an import: besides these, pictures, fonts, sound and video. */
const NO_CODE = /\.(css|scss|sass|less|ya?ml|toml|csv)$/i;
/** Modules of Node that load no code. */
const HARMLESS = /^(node:)?(path|url|os|fs|util)$/;
/** Marks a file that require() loads. A file that is imported too is then read twice. */
const REQUIRED = "#required";
const POSTCSS = /^(postcss\.config\.[cm]?[jt]s|\.postcssrc(\..+)?)$/;

const configLoader = (path: string) => (CODE.test(path) ? loaderOf(path) : "js");

/**
 * The code of the project that the config is made of, by file, and what it takes that cannot be read. esbuild follows the imports,
 * and nothing of it runs.
 */
async function read(root: string, config: string): Promise<{ files: Map<string, string>; unknown: string[] }> {
  const files = new Map<string, string>();
  const unknown = new Set<string>();
  const follow: esbuild.Plugin = {
    name: "blood-video-config",
    setup(build) {
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, resolveDir, pluginData }) => {
        if (kind === "entry-point" || pluginData === FOLLOWING) return undefined;
        const external = { path, external: true };
        if (/^@remotion\/cli(\/config)?$/.test(path) || HARMLESS.test(path)) return external;
        const isBuiltin = path.startsWith("node:") || builtinModules.includes(path);
        const found = isBuiltin ? null : await build.resolve(path, { kind, importer, resolveDir, pluginData: FOLLOWING });
        if (found !== null && found.errors.length === 0 && found.namespace === "file" && !/[\\/]node_modules[\\/]/.test(found.path) && isInside(realPath(root), realPath(found.path))) return kind === "require-call" ? { ...found, suffix: REQUIRED } : found;
        unknown.add(`takes in "${path}", which is not read here`);
        return external;
      });
      build.onLoad({ filter: /.*/ }, ({ path, suffix }) => {
        // For require(), only .json is data. Node reads any other file as JavaScript.
        if (path.endsWith(".json") || (suffix !== REQUIRED && (NO_CODE.test(path) || isImportableAsset(path)))) return { contents: "" };
        const file = toPosix(relative(realPath(root), realPath(path)));
        try {
          const contents = readFileSync(path, "utf8");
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
    const { warnings } = await esbuild.build({
      absWorkingDir: root,
      entryPoints: [`./${config}`],
      bundle: true,
      write: false,
      platform: "node",
      // A file with an override is read, whatever "sideEffects" says.
      ignoreAnnotations: true,
      logLevel: "silent",
      logOverride: { "unsupported-dynamic-import": "warning", "unsupported-require-call": "warning", "indirect-require": "warning" },
      plugins: [follow],
    });
    for (const { id, location } of warnings) if (/^(unsupported-(dynamic-import|require-call)|indirect-require)$/.test(id)) unknown.add(`loads something in ${location?.file}:${location?.line}, and it cannot be told what`);
  } catch (error) {
    const { errors } = error as Partial<esbuild.BuildFailure>;
    if (!errors?.length) throw error;
    // The bundle does not need the config, so that is no error here.
    for (const { location } of errors) unknown.add(`needs ${location?.file ?? config}, which has an error`);
  }
  return { files, unknown: [...unknown].sort(byText) };
}

/**
 * Where a file names another public folder than public/. The documentation of Remotion does not say what a relative path starts at,
 * so another folder is not used. A path that is not plain text is a warning, because it may be public/ after all.
 */
async function otherPublicFolders(root: string, file: string, text: string): Promise<Diagnostic[]> {
  const code = text.replace(/^\uFEFF/, "");
  // Without comments and types.
  const plain = (source: string) => esbuild.transform(source, { loader: configLoader(file), legalComments: "none", jsx: "preserve", tsconfigRaw: ANY_DECORATORS, logLevel: "silent" }).then((built) => built.code, () => source);
  const found: Diagnostic[] = [];
  for (const { 0: name, index } of code.matchAll(/\bsetPublicDir\b/g)) {
    const path = /^\s*\(\s*(["'`])([^"'`\\$\r\n]*)\1\s*,?\s*\)/.exec(code.slice(index + name.length))?.[2];
    if (path !== undefined && resolve(root, path) === resolve(root, "public")) continue;
    // In a comment, another word there changes nothing.
    if ((await plain(code)) === (await plain(`${code.slice(0, index)}setPublicDi_${code.slice(index + name.length)}`))) continue;
    const [message, severity] = path === undefined ? (["this path is not read here, and public/ is used", "warning"] as const) : ([`"${path}" is not used as the public folder, only public/ is`, "error"] as const);
    found.push({ ...problem("ignoredSettings", name, message, "Make public/ in the project's folder this folder, or a link to it, and remove this line.", positionAt(file, code, index)), severity });
  }
  return found;
}

/** What the Remotion config of a project means for the bundle. */
export interface ConfigReport {
  /** Settings for a bundler that are not applied. */
  ignored: Diagnostic[];
  /** Public folders that are not used. */
  publicFolders: Diagnostic[];
  /** Whether the public folder can only be public/. It may not be if the config names another, or takes in something that is not read here. */
  usualPublicFolder: boolean;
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
  const publicFolders = (await Promise.all(sorted.map(([file, code]) => otherPublicFolders(root, file, code)))).flat();
  const usualPublicFolder = configs.every(({ unknown }) => unknown.length === 0) && publicFolders.length === 0;
  const overrides = sorted.flatMap(([file, code]) => {
    const override = locate(file, code, /\boverride(Webpack|Rspack|Bundler)Config\b/);
    return override ? [problem("ignoredSettings", override.found, "this override is not applied", "Move path aliases to compilerOptions.paths in tsconfig.json. If it is for Tailwind or PostCSS, import stylesheets that are already compiled. Then pass --ignore-bundler-settings to bundle without the override. The output may then differ.", override.at)] : [];
  });
  const postcss = names.find((name) => POSTCSS.test(name));
  const [config] = configs.filter(({ unknown }) => unknown.length > 0);
  if (overrides.length > 0 || postcss === undefined || config === undefined) return { ignored: overrides, publicFolders, usualPublicFolder };
  const warning: Diagnostic = {
    ...problem("ignoredSettings", postcss, `these settings are not applied, and it is not known whether they should be: ${config.name} ${config.unknown[0]}`, "If the stylesheets of the video need them, import stylesheets that PostCSS has already processed. If they are only for a website, pass --ignore-bundler-settings.", { file: postcss, line: 1, column: 1 }),
    severity: "warning",
  };
  return { ignored: [warning], publicFolders, usualPublicFolder };
}
