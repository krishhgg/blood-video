// The phase 1 development bundler. esbuild does the parsing, linking and printing.
// This file only decides where imports go and what is reported. A Blood bundler replaces it before release.
import { createHash } from "node:crypto";
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import * as esbuild from "esbuild";
import { type ApiPackage, readApiPackage } from "./api-package.ts";
import { type Asset, byText, describeAsset, isImportableAsset, isInside, realLocation, toPosix, walk } from "./assets.ts";
import { CODES, type Diagnostic, type Explanation, fromEsbuild, problem, type SourcePosition } from "./diagnostics.ts";
import { type NpmRemotion, NpmRemotionFinder } from "./npm-remotion.ts";

export type { Asset } from "./assets.ts";
export type { ApiManifest } from "./api-package.ts";
export { type Diagnostic, formatDiagnostic } from "./diagnostics.ts";

export interface BundleOptions {
  /** The project's entry file, such as src/index.ts. */
  entry: string;
  /** Where the caller will write the result. Only used to refuse a folder that would feed the next run. */
  outFolder?: string;
  /** Default: the nearest folder above the entry with a package.json. */
  root?: string;
  /** Default: tsconfig.json in the root. */
  tsconfig?: string;
  /** Folder of the package that implements the writing API. Default: packages/api. */
  apiPackage?: string;
  /** Accept that PostCSS settings and overrides in remotion.config.ts are not applied. */
  ignoreBundlerSettings?: boolean;
}

export interface BundleInput {
  /** Relative to the project root. Our own code and React start with "blood-video:". */
  path: string;
  size: number;
  /** Bytes this file contributed to bundle.js and styles.css. Zero when all of it was unused. */
  sizeInOutput: number;
}

export type BundleFile = "bundle.json" | "bundle.js" | "bundle.js.map" | "styles.css";

interface Report {
  bundler: { name: "dev-bundler"; temporary: true; engine: string };
  diagnostics: Diagnostic[];
}

export type BundleResult =
  | (Report & {
      ok: true;
      files: Record<BundleFile, Uint8Array>;
      /** Asset files to copy: path in the bundle folder to absolute path on this machine. */
      copies: Map<string, string>;
      /** Every file esbuild read as code or styles, from esbuild's own list. */
      inputs: BundleInput[];
      assets: Asset[];
      react: { bundled: string; project: string | null };
    })
  | (Report & { ok: false });

/** Namespace for our own code and React. Their real location must not reach the output. */
const OWN = "blood-video";
const RESOLVING = Symbol("already in our resolver");
const BANNER = "/* Blood Video development bundle, made with esbuild. A Blood bundler replaces this step before release. */";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

const failure = (detail: Explanation): { errors: esbuild.PartialMessage[] } => ({ errors: [{ text: detail.message, detail }] });

function nearestPackageFolder(start: string): string | null {
  for (let folder = start; ; folder = dirname(folder)) {
    if (existsSync(join(folder, "package.json"))) return folder;
    if (folder === dirname(folder)) return null;
  }
}

/** Machine-independent names for files that live outside the project: our API package and its dependencies. */
class OwnFiles {
  readonly #api: ApiPackage;
  readonly #fileByName = new Map<string, string>();

  constructor(api: ApiPackage) {
    this.#api = api;
  }

  name(file: string): string {
    const path = toPosix(file);
    const inApi = toPosix(relative(this.#api.folder, file));
    const marker = "/node_modules/";
    const index = path.indexOf(marker);
    let name: string;
    if (!inApi.startsWith("../") && !isAbsolute(inApi) && !inApi.startsWith("node_modules/")) name = `api/${inApi}`;
    else if (index !== -1) name = `npm/${path.slice(index + marker.length)}`;
    else throw new Error(`The API package imports ${file}, which is neither inside it nor an installed package.`);
    const known = this.#fileByName.get(name);
    if (known !== undefined && known !== file) throw new Error(`${known} and ${file} would both be named ${name}.`);
    this.#fileByName.set(name, file);
    return name;
  }

  file(name: string): string {
    const file = this.#fileByName.get(name);
    if (file === undefined) throw new Error(`Unknown file ${OWN}:${name}`);
    return file;
  }
}

interface Context {
  root: string;
  publicFolder: string;
  api: ApiPackage;
  own: OwnFiles;
  npm: NpmRemotionFinder;
  /** By absolute path. */
  assets: Map<string, Asset>;
}

const npmRemotion = (feature: string, { name }: NpmRemotion): Explanation => ({
  code: "remotionNpmPackage",
  feature,
  message: `this leads to the npm package "${name}", which must not be bundled`,
  fix: `Import "${name}" by its name, not through an alias, a link or a file path.`,
});

function redirects({ root, publicFolder, api, own, npm, assets }: Context): esbuild.Plugin {
  const useOwn = (file: string) => ({ path: own.name(file), namespace: OWN });
  const useAsset = (file: string): Asset => {
    const asset = assets.get(file) ?? describeAsset(root, publicFolder, file);
    assets.set(file, asset);
    return asset;
  };
  // One React for everything: the reconciler only works with the version it was released with.
  const requireFromApi = createRequire(join(api.folder, "package.json"));

  return {
    name: "blood-video-redirects",
    setup(build) {
      build.onResolve({ filter: /^(remotion|@remotion)(\/|$)/ }, ({ path }) => {
        const file = Object.hasOwn(api.provides, path) ? api.provides[path] : undefined;
        if (file !== undefined) return useOwn(file);
        return failure({
          code: "remotionImport",
          feature: path,
          message: "this import is not supported",
          fix: `Remove this import or replace what it does. Supported imports: ${Object.keys(api.provides).sort(byText).join(", ")}.`,
        });
      });

      build.onResolve({ filter: /(^|\/)jsx-dev-runtime$/ }, ({ path }) => {
        if (path === "react/jsx-dev-runtime") return useOwn(api.jsxRuntime);
        return failure({
          code: "customJsx",
          feature: path,
          message: "only the standard React JSX runtime is supported",
          fix: "Remove jsxImportSource from tsconfig.json, or the @jsxImportSource comment from this file.",
        });
      });

      build.onResolve({ filter: /^react(\/|$)/ }, ({ path }) => {
        try {
          return useOwn(realpathSync(requireFromApi.resolve(path)));
        } catch {
          return failure({ code: "notFound", feature: path, message: "React does not have this entry point", fix: "Import from one that React documents." });
        }
      });

      build.onResolve({ filter: /^react-dom(\/|$)/ }, ({ path, namespace }) => {
        if (namespace === OWN) return undefined;
        return failure({
          code: "needsBrowser",
          feature: path,
          message: "this package needs a browser, and Blood Video renders without one",
          fix: "Return the elements from the component instead of rendering them yourself. If a dependency imports it, use one that does not need a browser.",
        });
      });

      // Everything our own files import stays in our namespace.
      build.onResolve({ filter: /.*/, namespace: OWN }, async ({ path, kind, resolveDir, pluginData }) => {
        if (pluginData === RESOLVING) return undefined;
        const found = await build.resolve(path, { kind, resolveDir, pluginData: RESOLVING });
        if (found.errors.length > 0 || found.external) return found;
        return { ...useOwn(found.path), sideEffects: found.sideEffects };
      });
      build.onLoad({ filter: /.*/, namespace: OWN }, ({ path }) => {
        const file = own.file(path);
        return { contents: readFileSync(file), loader: "default", resolveDir: dirname(file) };
      });

      // A url() in CSS keeps the text it is given, so it is pointed at the asset's URL.
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, resolveDir, pluginData }) => {
        if (kind !== "url-token" || pluginData === RESOLVING || /^(#|\/\/|[a-z][a-z0-9+.-]*:)/i.test(path)) return undefined;
        if (path.startsWith("/")) {
          return failure({
            code: "cssRootUrl",
            feature: `url(${path})`,
            message: "this points at the root of a web server, and there is none",
            fix: `Use a path relative to this stylesheet, such as "../public${path}".`,
          });
        }
        const found = await build.resolve(path, { kind, importer, resolveDir, pluginData: RESOLVING });
        if (found.errors.length > 0) return { errors: found.errors };
        const remotion = npm.find(found.path);
        if (remotion) return failure(npmRemotion(`url(${path})`, remotion));
        if (!isImportableAsset(found.path)) {
          return failure({
            code: "fileType",
            feature: `url(${path})`,
            message: "this file type is not supported in url()",
            fix: "Convert the file to a supported image or font type.",
          });
        }
        return { path: useAsset(found.path).url + found.suffix, external: true };
      });

      build.onLoad({ filter: /\.[a-z0-9]+$/i, namespace: "file" }, ({ path, suffix }) => {
        if (suffix !== "") {
          return failure({ code: "importSuffix", feature: suffix, message: "this import suffix is not supported", fix: `Remove "${suffix}" from the import.` });
        }
        return isImportableAsset(path) ? { contents: useAsset(path).url, loader: "text" } : undefined;
      });
    },
  };
}

/** Finds `pattern` in `text` and says where. */
function locate(file: string, text: string, pattern: RegExp): { found: string; at: SourcePosition } | null {
  const match = pattern.exec(text);
  if (!match) return null;
  const before = text.slice(0, match.index).split("\n");
  return { found: match[0], at: { file, line: before.length, column: (before.at(-1) ?? "").length + 1 } };
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Files that esbuild made up, such as one that a package's "browser" field turns off, are not on disk. */
const isOnDisk = (input: string) => !/^(\(disabled\):|data:|<)/.test(input);

/**
 * The redirect works on import names. This looks at the files that really went in, so it catches every other way.
 * It reports the imports that lead into the package, not the hundreds inside it.
 */
function npmRemotionProblems({ root, own, npm }: Context, inputs: esbuild.Metafile["inputs"]): Diagnostic[] {
  const found = new Map<string, NpmRemotion>();
  for (const input of Object.keys(inputs)) {
    if (!isOnDisk(input) || input === `${OWN}:entry`) continue;
    const remotion = npm.find(input.startsWith(`${OWN}:`) ? own.file(input.slice(OWN.length + 1)) : resolve(root, input));
    if (remotion) found.set(input, remotion);
  }
  const problems: Diagnostic[] = [];
  const add = (feature: string, remotion: NpmRemotion, at: SourcePosition | null) => {
    const { code, message, fix } = npmRemotion(feature, remotion);
    problems.push(problem(code, feature, message, fix, at));
  };
  const reported = new Set<string>();
  for (const importer of Object.keys(inputs).sort(byText)) {
    if (found.has(importer)) continue;
    for (const { path, original } of inputs[importer]?.imports ?? []) {
      const remotion = found.get(path);
      if (!remotion) continue;
      const feature = original ?? path;
      const onDisk = isOnDisk(importer) && !importer.startsWith(`${OWN}:`);
      add(feature, remotion, onDisk ? (locate(importer, readFileSync(resolve(root, importer), "utf8"), new RegExp(`(["'])${literal(feature)}\\1`))?.at ?? { file: importer, line: 1, column: 1 }) : null);
      reported.add(remotion.folder);
    }
  }
  // An import with a pattern does not say which files it brought in.
  for (const [input, remotion] of found) {
    if (reported.has(remotion.folder)) continue;
    reported.add(remotion.folder);
    add(input, remotion, { file: input, line: 1, column: 1 });
  }
  return problems;
}

/** Compiled packages often keep the comment after their JSX is gone. Without JSX it does nothing. */
async function hasJsx(path: string, code: string): Promise<boolean> {
  if (/\.[jt]sx$/.test(path)) return true;
  if (!path.endsWith(".js")) return false;
  // The file is known to be valid with JSX allowed, so failing without means that it has some.
  return esbuild.transform(code, { loader: "js", logLevel: "silent" }).then(() => false, () => true);
}

/** Things esbuild accepts in silence and that would change or break the video. */
async function silentProblems(root: string, inputs: esbuild.Metafile["inputs"]): Promise<Diagnostic[]> {
  const problems: Diagnostic[] = [];
  for (const input of Object.keys(inputs).sort(byText)) {
    if (input.startsWith(`${OWN}:`) || !isOnDisk(input)) continue;
    const file = resolve(root, input);

    if (input.endsWith(".css")) {
      const css = readFileSync(file, "utf8").replace(/\/\*[^]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
      const directive = locate(input, css, /@(tailwind|theme|apply|source|utility|variant|custom-variant|plugin|config|reference)\b/);
      if (directive) {
        problems.push(problem("cssNeedsCompiler", directive.found, "this is not CSS until Tailwind has compiled it", "Compile the stylesheet with the Tailwind command line tool and import the result.", directive.at));
      }
    } else if (/\.[jt]sx?$/.test(input)) {
      const code = readFileSync(file, "utf8");
      const classic = locate(input, code, /@jsxRuntime\s+classic\b/);
      if (classic && (await hasJsx(input, code))) {
        const fix = /(^|\/)node_modules\//.test(input) ? "Use a version of this package that ships compiled code, or one without this comment." : "Remove this comment.";
        problems.push(problem("customJsx", classic.found, "the classic JSX runtime drops source positions", fix, classic.at));
      }
    }
  }
  return problems;
}

/** Settings for other bundlers. They are not applied, so the output could be wrong. */
function ignoredSettings(root: string): Diagnostic[] {
  const optOut = "pass --ignore-bundler-settings to bundle without them. The output may then differ.";
  return readdirSync(root)
    .sort(byText)
    .flatMap((file) => {
      if (/^(postcss\.config\.[cm]?[jt]s|\.postcssrc(\..+)?)$/.test(file)) {
        return [problem("ignoredSettings", file, "PostCSS settings are not applied", `Import stylesheets that PostCSS has already processed, or ${optOut}`, { file, line: 1, column: 1 })];
      }
      if (!/^remotion\.config\.[cm]?[jt]s$/.test(file)) return [];
      const override = locate(file, readFileSync(join(root, file), "utf8"), /\boverride(Webpack|Rspack|Bundler)Config\b/);
      if (!override) return [];
      return [problem("ignoredSettings", override.found, "this override is not applied", `Move path aliases to compilerOptions.paths in tsconfig.json. For other overrides, ${optOut}`, override.at)];
    });
}

function installedReact(root: string): string | null {
  try {
    return String(readJson(createRequire(join(root, "package.json")).resolve("react/package.json"))["version"]);
  } catch {
    return null;
  }
}

const listed = (path: string, contents: Uint8Array) => ({ path, bytes: contents.length, sha256: createHash("sha256").update(contents).digest("hex") });

/** Named by content, so any file name works and equal files are stored once. */
const copyPath = ({ path, sha256 }: Asset) => `assets/${sha256}${(/\.[a-z0-9]+$/i.exec(path)?.[0] ?? "").toLowerCase()}`;

/** bundle.json, version 0: docs/contracts/bundle.md. The key order is part of the format. */
function manifest(script: Uint8Array, map: Uint8Array, styles: Uint8Array, assets: readonly Asset[]): Uint8Array {
  // Equal files with the same name share one URL.
  const byUrl = new Map(assets.map((asset) => [asset.url, { url: asset.url, file: { path: copyPath(asset), bytes: asset.size, sha256: asset.sha256 } }]));
  return Buffer.from(
    JSON.stringify({
      version: 0,
      script: listed("bundle.js", script),
      source_map: listed("bundle.js.map", map),
      stylesheets: [listed("styles.css", styles)],
      // URLs are ASCII, so this is also their byte order.
      assets: [...byUrl.values()].sort((a, b) => byText(a.url, b.url)),
    }),
  );
}

const major = (version: string) => version.split(".")[0];

export async function bundle(options: BundleOptions): Promise<BundleResult> {
  const report = (diagnostics: Diagnostic[]): Report => ({
    bundler: { name: "dev-bundler", temporary: true, engine: `esbuild ${esbuild.version}` },
    diagnostics,
  });
  const fail = (...diagnostics: Diagnostic[]): BundleResult => ({ ...report(diagnostics), ok: false });

  if (!existsSync(options.entry)) {
    return fail(problem("badOption", options.entry, "this entry file does not exist", "Pass the file that calls registerRoot(), such as src/index.ts."));
  }
  const entry = realpathSync(options.entry);
  const root = options.root === undefined ? nearestPackageFolder(dirname(entry)) : existsSync(options.root) ? realpathSync(options.root) : null;
  if (root === null) {
    return fail(problem("badOption", options.root ?? "project root", "the project root was not found", "Add a package.json to the project, or pass an existing folder as the root."));
  }
  const entryPath = toPosix(relative(root, entry));
  if (entryPath.startsWith("../") || isAbsolute(entryPath)) {
    return fail(problem("badOption", options.entry, "this entry file is outside the project root", "Pass a root that contains the entry file."));
  }
  const publicFolder = join(root, "public");
  const publicFiles = existsSync(publicFolder) ? walk(publicFolder) : { files: [], folders: [publicFolder] };
  const outFolder = options.outFolder === undefined ? null : realLocation(resolve(options.outFolder));
  if (options.outFolder !== undefined && outFolder !== null && publicFiles.folders.some((folder) => isInside(folder, outFolder))) {
    return fail(problem("badOption", options.outFolder, "the output folder is inside public/, so the next run would bundle this one", "Choose an output folder outside public/."));
  }

  const api = readApiPackage(options.apiPackage ?? resolve(import.meta.dirname, "../../api"));
  const react = {
    bundled: String(readJson(createRequire(join(api.folder, "package.json")).resolve("react/package.json"))["version"]),
    project: installedReact(root),
  };
  if (react.project !== null && major(react.project) !== major(react.bundled)) {
    const at = locate("package.json", readFileSync(join(root, "package.json"), "utf8"), /"react"\s*:/)?.at ?? null;
    return fail(problem("reactVersion", `react ${react.project}`, `Blood Video uses React ${react.bundled}`, `Run "npm install react@${major(react.bundled)}" in the project.`, at));
  }

  const tsconfig = options.tsconfig === undefined ? join(root, "tsconfig.json") : resolve(options.tsconfig);
  if (options.tsconfig !== undefined && !existsSync(tsconfig)) {
    return fail(problem("badOption", options.tsconfig, "this tsconfig file does not exist", "Pass an existing tsconfig file."));
  }

  const context: Context = { root, publicFolder, api, own: new OwnFiles(api), npm: new NpmRemotionFinder(root), assets: new Map() };
  const settings = options.ignoreBundlerSettings ? [] : ignoredSettings(root);
  const temp = mkdtempSync(join(tmpdir(), "blood-video-bundle-"));
  let built: esbuild.BuildResult<{ write: false; metafile: true }>;
  try {
    // A project tsconfig may select a JSX mode without source positions, and it wins over build options.
    writeFileSync(
      join(temp, "tsconfig.json"),
      JSON.stringify({ ...(existsSync(tsconfig) && { extends: tsconfig }), compilerOptions: { jsx: "react-jsxdev" } }),
    );
    const { setup } = api;
    built = await esbuild.build({
      absWorkingDir: root,
      stdin: {
        contents: `import ${JSON.stringify(`${OWN}:setup`)};\nimport ${JSON.stringify(`./${entryPath}`)};\n`,
        resolveDir: root,
        sourcefile: `${OWN}:entry`,
      },
      // Never written. Source paths in the map are relative to this file.
      outfile: join(root, "bundle.js"),
      write: false,
      bundle: true,
      metafile: true,
      sourcemap: "external",
      format: "iife",
      platform: "browser",
      target: "es2023",
      jsx: "automatic",
      jsxDev: true,
      tsconfig: join(temp, "tsconfig.json"),
      loader: { ".js": "jsx" },
      define: { "process.env.NODE_ENV": '"production"' },
      banner: { js: BANNER },
      logLevel: "silent",
      logLimit: 0,
      logOverride: {
        "unsupported-dynamic-import": "warning",
        "unsupported-require-call": "warning",
        "indirect-require": "warning",
        "empty-import-meta": "error",
        "unsupported-jsx-comment": "error",
      },
      plugins: [
        {
          name: "blood-video-setup",
          setup(build) {
            build.onResolve({ filter: new RegExp(`^${OWN}:setup$`) }, () => ({ path: context.own.name(setup), namespace: OWN }));
          },
        },
        redirects(context),
      ],
    });
  } catch (error) {
    const failed = error as Partial<esbuild.BuildFailure>;
    if (!Array.isArray(failed.errors) || failed.errors.length === 0) throw error;
    return fail(...failed.errors.map((message) => fromEsbuild(message, "error")), ...settings);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }

  const inputNames = Object.keys(built.metafile.inputs).sort(byText);
  // A dependency may never reach a computed import or a missing export. In the project they are errors.
  const messages = built.warnings.map((message) => {
    const diagnostic = fromEsbuild(message, "warning");
    const inDependency = /(^|\/)node_modules\/|^blood-video:/.test(diagnostic.source?.file ?? "");
    const breaks = diagnostic.code === CODES.computedImport || diagnostic.code === CODES.remotionExport;
    return breaks && !inDependency ? { ...diagnostic, severity: "error" as const } : diagnostic;
  });
  const diagnostics = [...messages, ...npmRemotionProblems(context, built.metafile.inputs), ...(await silentProblems(root, built.metafile.inputs)), ...settings];

  const usedIn = (path: string) => Object.values(built.metafile.outputs).reduce((sum, output) => sum + (output.inputs[path]?.bytesInOutput ?? 0), 0);
  const inputs = inputNames.map((path) => ({ path, size: built.metafile.inputs[path]?.bytes ?? 0, sizeInOutput: usedIn(path) }));

  if (diagnostics.some((d) => d.severity === "error")) return fail(...diagnostics);

  for (const file of publicFiles.files) context.assets.set(file, describeAsset(root, publicFolder, file));
  const assets = [...context.assets.values()].sort((a, b) => byText(a.path, b.path));

  const output = (extension: string) => built.outputFiles.find((file) => file.path.endsWith(extension))?.contents;
  const code = output("bundle.js");
  const map = output("bundle.js.map");
  if (!code || !map) throw new Error("esbuild returned no script or no source map.");
  const script = Buffer.concat([code, Buffer.from("//# sourceMappingURL=bundle.js.map\n")]);
  const styles = output("bundle.css") ?? new Uint8Array();
  return {
    ...report(diagnostics),
    ok: true,
    files: {
      "bundle.json": manifest(script, map, styles, assets),
      "bundle.js": script,
      "bundle.js.map": map,
      "styles.css": styles,
    },
    copies: new Map(assets.map((asset) => [copyPath(asset), join(root, asset.path)])),
    inputs,
    assets,
    react,
  };
}

export function writeBundle(result: Extract<BundleResult, { ok: true }>, folder: string): void {
  mkdirSync(join(folder, "assets"), { recursive: true });
  // Shares the data instead of duplicating it where the file system can.
  for (const [to, from] of result.copies) copyFileSync(from, join(folder, to), constants.COPYFILE_FICLONE);
  for (const [name, contents] of Object.entries(result.files)) writeFileSync(join(folder, name), contents);
}
