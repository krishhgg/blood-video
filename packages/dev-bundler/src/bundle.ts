// The phase 1 development bundler. esbuild does the parsing, linking and printing.
// This file only decides where imports go and what is reported. A Blood bundler replaces it before release.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire, SourceMap, type SourceMapPayload } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { Script } from "node:vm";
import * as esbuild from "esbuild";
import { type ApiPackage, importOf, readApiPackage } from "./api-package.ts";
import { type Asset, byText, describeAsset, isImportableAsset, isInside, realLocation, toPosix, walk } from "./assets.ts";
import { browserChecks, type Question } from "./browser-checks.ts";
import { BROWSER_FIX, CODES, type Diagnostic, type Explanation, customJsx, fromEsbuild, locate, problem, type SourcePosition } from "./diagnostics.ts";
import { type ConfigReport, readConfig, type SetValue } from "./bundler-settings.ts";
import { envProblems } from "./env-names.ts";
import { type LockedFamily, missingLicenses, readFontLock } from "./font-lock.ts";
import { googleFontModule, googleFontPath } from "./google-fonts.ts";
import { carriesMap, dataText, readDataText, withoutInlineMaps } from "./inline-maps.ts";
import { addKeyedPositions, KEYED_JSX, KEYED_JSX_NAME } from "./keyed-jsx.ts";
import { keepFiles, leadToLazyFiles } from "./lazy-files.ts";
import { CSS_MARK, cssMarks, isCssMark, markedSheets } from "./css-marks.ts";
import { cssLoaderOf, loaderOf, readable, readableCss } from "./loader.ts";
import { explainMissing } from "./not-found.ts";
import { type Import, Origins, writtenPath } from "./origin.ts";
import { OutsideNames } from "./outside-names.ts";
import { isNodeImport, NODE_IMPORT, nodeImports, withNodeImports } from "./node-imports.ts";
import { type BundleFile, isReplaceable } from "./output.ts";
import { uncertainSetting } from "./output-settings.ts";
import { oldReactIs } from "./old-react-is.ts";
import { packageLines } from "./package-lines.ts";
import { isPartOfReactDom, pageProblems, reactDomText } from "./react-dom.ts";
import { realPath } from "./real-path.ts";
import { joinMaps, sourcePath } from "./source-map.ts";
import { definesFor, PAGE_WINDOW, PAGE_WINDOW_NAME } from "./page-window.ts";
import { OFF, FRAME, isLoose, LOOSE_ENTRY, type Place, Sides } from "./strict-mode.ts";
import { Tailwind, type UsedTailwind } from "./tailwind.ts";

export type { Asset } from "./assets.ts";
export type { ApiManifest } from "./api-package.ts";
export { type Diagnostic, formatDiagnostic } from "./diagnostics.ts";
export { type BundleFile, writeBundle } from "./output.ts";

export interface BundleOptions {
  /** The project's entry file, such as src/index.ts. Without it, it is looked for as Remotion does. */
  entry?: string;
  /** Where the caller will write the result. Only used to refuse a folder that is not for bundles. */
  outFolder?: string;
  /** Default: the nearest folder above the entry with a package.json. Without an entry, the nearest one above the current folder. */
  root?: string;
  /** More folders that files may come from. A path is absolute, or relative to the root. */
  alsoRead?: readonly string[];
  /** Default: tsconfig.json in the root. */
  tsconfig?: string;
  /** Folder of the package that implements the writing API. Default: packages/api. */
  apiPackage?: string;
  /** Accept that overrides in remotion.config.ts are not applied. Another public folder and settings for the video are then warnings. */
  ignoreBundlerSettings?: boolean;
  /** Run the tailwindcss that the project has installed, if it is a finished version 4. Without this, no code of a project runs. */
  projectTailwind?: boolean;
}

export interface BundleInput {
  /** Relative to the project root. Our own code and React start with "blood-video:". */
  path: string;
  size: number;
  /** Bytes this file contributed to bundle.js and styles.css. Zero when all of it was unused. */
  sizeInOutput: number;
}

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
      /** Each version of Tailwind that has compiled a stylesheet. */
      tailwind: UsedTailwind[];
      /** The entry file, relative to the project root. */
      entry: string;
      /** What the config sets for the name of the output, and whether an output may be replaced. Null if it sets nothing certain. */
      command: { output: string | null; overwrite: boolean | null };
    })
  | (Report & { ok: false });

const TAILWIND_PLUGIN = "blood-video-tailwind";
/** Namespace for our own code and React. Their real location must not reach the output. */
const OWN = "blood-video";
const RESOLVING = Symbol("already in our resolver");
const BANNER = "/* Blood Video development bundle, made with esbuild. A Blood bundler replaces this step before release. */";

const CODE = /\.[cm]?[jt]sx?$/;
const CSS = /\.css$/;
const TEXT_URL = /^data:text\/(css|javascript)[;,]/;

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

/** Variables around the whole bundle. */
const SHARED_NAMES = `${KEYED_JSX_NAME}, ${PAGE_WINDOW_NAME}`;

const failure = (detail: Explanation): { errors: esbuild.PartialMessage[] } => ({ errors: [{ text: detail.message, detail }] });

function nearestPackageFolder(start: string): string | null {
  for (let folder = start; ; folder = dirname(folder)) {
    if (existsSync(join(folder, "package.json"))) return folder;
    if (folder === dirname(folder)) return null;
  }
}

/** Where Remotion looks if no entry is given, in this order: https://www.remotion.dev/docs/terminology/entry-point. */
const USUAL_ENTRIES = [
  ...["src/index.ts", "src/index.tsx", "src/index.js", "src/index.mjs"],
  ...["remotion/index.tsx", "remotion/index.ts", "remotion/index.js", "remotion/index.mjs"],
  ...["src/remotion/index.tsx", "src/remotion/index.ts", "src/remotion/index.js", "src/remotion/index.mjs"],
];

/** The entry file if none is given: the one that the config sets, or the first usual one that exists. */
function usualEntry(root: string, { entryPoint }: ConfigReport): string | Diagnostic {
  const pass = "Pass the file that calls registerRoot(), such as src/index.ts.";
  const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
  if (entryPoint !== null) {
    if (entryPoint.value === null) return problem("badOption", "setEntryPoint", "it cannot be told which entry file this sets", pass, entryPoint.at);
    const path = resolve(root, entryPoint.value);
    return isFile(path) ? path : problem("badOption", "setEntryPoint", "this entry file does not exist", pass, entryPoint.at);
  }
  const found = USUAL_ENTRIES.map((path) => join(root, path)).find(isFile);
  return found ?? problem("badOption", "entry file", "none is given, and the project has none at a usual place", pass);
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
    const installed = this.#installed(path);
    let name: string;
    if (!inApi.startsWith("../") && !isAbsolute(inApi) && !inApi.startsWith("node_modules/")) name = `api/${inApi}`;
    else if (installed !== null) name = `npm/${installed}`;
    else throw new Error(`The API package imports ${file}, which is neither inside it nor an installed package.`);
    const known = this.#fileByName.get(name);
    if (known !== undefined && known !== file) throw new Error(`${known} and ${file} would both be named ${name}.`);
    this.#fileByName.set(name, file);
    return name;
  }

  /**
   * The path below the node_modules folder in which our API package finds it. The renderer knows React by its name, so
   * that must be the same if npm puts our React into our own package, because the project has another one, and with pnpm.
   */
  #installed(path: string): string | null {
    const marker = "/node_modules/";
    for (let folder = this.#api.folder; ; folder = dirname(folder)) {
      const start = `${toPosix(folder).replace(/\/$/, "")}${marker}`;
      // pnpm keeps each package in a folder such as .pnpm/react@19.3.1/node_modules.
      if (path.startsWith(start)) return path.slice(start.length).replace(/^\.[^/]+\/[^/]+\/node_modules\//, "");
      if (folder === dirname(folder)) break;
    }
    const index = path.indexOf(marker);
    return index === -1 ? null : path.slice(index + marker.length);
  }

  file(name: string): string {
    const file = this.#fileByName.get(name);
    if (file === undefined) throw new Error(`Unknown file ${OWN}:${name}`);
    return file;
  }
}

interface Context {
  root: string;
  /** The real folders that files may come from. The root is the first. */
  readable: readonly string[];
  entry: string;
  publicFolder: string;
  /** Whether the config can set no other public folder than this one. */
  isPublicFolderSure: boolean;
  api: ApiPackage;
  own: OwnFiles;
  /** By absolute path. */
  assets: Map<string, Asset>;
  /** Assets that stylesheets use. esbuild does not list them as inputs. */
  styleAssets: Import[];
  /** From the font lock file of the project. */
  fonts: LockedFamily[];
  /** The files that esbuild loaded as a part of the bundle, by absolute path. It reads files with settings too. */
  loaded: Set<string>;
  tailwind: Tailwind;
}

const TAILWIND = {
  code: "cssNeedsCompiler",
  message: "this is not CSS until Tailwind has compiled it",
  fix: "Compile the stylesheet, import the result instead, and do it again after each change. Tailwind 4, with the package @tailwindcss/cli installed: npx @tailwindcss/cli -i style.css -o style.out.css. Tailwind 3: npx tailwindcss -i style.css -o style.out.css, with --postcss if the project has a postcss.config file. Put the result into the same folder, so that url() still finds its files.",
} as const;

/**
 * The file a/b.png of the project, if `/a/b.png` in a stylesheet can only mean that one: not a file in public/, and none outside,
 * also through a link. It is not recorded what `%20` in such a path means.
 */
function projectFile({ root, publicFolder, isPublicFolderSure }: Context, name: string): string | null {
  const isFile = (file: string) => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
  const file = join(root, name);
  if (!isPublicFolderSure || name.includes("%") || name.split(/[\\/]/).includes("..") || !isFile(file) || isFile(join(publicFolder, name))) return null;
  return isInside(realPath(root), realPath(file)) ? realPath(file) : null;
}

function redirects(context: Context): esbuild.Plugin {
  const { root, publicFolder, api, own, assets, styleAssets, fonts, loaded } = context;
  const useOwn = (file: string) => ({ path: own.name(file), namespace: OWN });
  const useAsset = (path: string): Asset => {
    const file = realPath(path);
    const asset = assets.get(file) ?? describeAsset(root, publicFolder, file);
    assets.set(file, asset);
    return asset;
  };
  // One React for everything: the reconciler only works with the version it was released with.
  const requireFromApi = createRequire(join(api.folder, "package.json"));
  const reactDom = new Set([api.reactDom, api.reactDomClient]);

  return {
    name: "blood-video-redirects",
    setup(build) {
      build.onResolve({ filter: /^(remotion|@remotion)(\/|$)/ }, ({ path }) => {
        const file = Object.hasOwn(api.provides, path) ? api.provides[path] : undefined;
        if (file !== undefined) return useOwn(file);
        const font = api.googleFont === undefined ? null : googleFontPath(path, fonts);
        if (font !== null) return { path: font, namespace: OWN };
        return failure({
          code: "remotionImport",
          feature: path,
          message: "this import is not supported",
          fix: `Remove this import or replace what it does. Supported imports: ${[...Object.keys(api.provides), ...(api.googleFont === undefined ? [] : ["@remotion/google-fonts/ and a family, such as Inter"])].sort(byText).join(", ")}.`,
        });
      });

      build.onResolve({ filter: /(^|\/)jsx-dev-runtime$/ }, ({ path }) => {
        if (path === "react/jsx-dev-runtime") return useOwn(api.jsxRuntime);
        return failure(customJsx(path));
      });

      build.onResolve({ filter: /^react(\/|$)/ }, ({ path }) => {
        try {
          return useOwn(realPath(requireFromApi.resolve(path)));
        } catch {
          return failure({ code: "notFound", feature: path, message: "React does not have this entry point", fix: "Import from one that React documents." });
        }
      });

      build.onResolve({ filter: /^react-dom(\/|$)/ }, ({ path, namespace }) => {
        if (namespace === OWN) return isPartOfReactDom(path) ? { path, namespace } : undefined;
        if (path === "react-dom" || path === "react-dom/client") return { path, namespace: OWN };
        return failure({
          code: "needsBrowser",
          feature: path,
          message: "this part of the package needs a browser or a server, and Blood Video renders without one",
          fix: BROWSER_FIX,
        });
      });

      // Everything our own files import stays in our namespace.
      build.onResolve({ filter: /.*/, namespace: OWN }, async ({ path, kind, resolveDir, pluginData }) => {
        if (pluginData === RESOLVING) return undefined;
        const made = resolveDir === api.folder ? join(api.folder, path) : "";
        if (reactDom.has(made) || made === api.googleFont) return useOwn(made);
        const found = await build.resolve(path, { kind, resolveDir, pluginData: RESOLVING });
        if (found.errors.length > 0 || found.external) return found;
        return { ...useOwn(found.path), sideEffects: found.sideEffects };
      });
      build.onLoad({ filter: /^keyed-jsx$/, namespace: OWN }, () => ({ contents: KEYED_JSX, resolveDir: api.folder }));
      build.onLoad({ filter: /^page-window$/, namespace: OWN }, () => ({ contents: PAGE_WINDOW(`${OWN}:window`) }));
      // Under the name of the package, so that a message about a missing name can say which package it is.
      build.onLoad({ filter: /^react-dom(\/|$)/, namespace: OWN }, ({ path }) => ({ contents: reactDomText(path, api), resolveDir: api.folder }));
      build.onLoad({ filter: /^google-font\//, namespace: OWN }, ({ path }) => ({ contents: googleFontModule(path, fonts, importOf(api, api.googleFont!), (file) => useAsset(join(root, file))), resolveDir: api.folder }));
      build.onLoad({ filter: /.*/, namespace: OWN }, ({ path }) => {
        const file = own.file(path);
        return { contents: readable(readFileSync(file, "utf8")), loader: "default", resolveDir: dirname(file) };
      });

      // Its build for browsers reads each character from an element of the page. The default one has a table.
      build.onResolve({ filter: /^decode-named-character-reference$/ }, async ({ path, kind, importer, namespace, resolveDir, pluginData }) => {
        if (pluginData === RESOLVING) return undefined;
        const found = await build.resolve(path, { kind, importer, namespace, resolveDir, pluginData: RESOLVING });
        if (found.errors.length > 0) return { errors: found.errors };
        try {
          // Node takes neither the build for browsers nor the one for workers.
          return { path: realPath(createRequire(join(resolveDir, "index.js")).resolve(path)), sideEffects: found.sideEffects };
        } catch {
          return undefined;
        }
      });

      // Tailwind 4 starts with an import. Its reset is plain CSS.
      build.onResolve({ filter: /^tailwindcss(\/|$)/ }, ({ path, kind }) =>
        // Tailwind 4 never gets here, because its sheets are compiled whole.
        kind === "import-rule" && !/^tailwindcss\/preflight(\.css)?$/.test(path) ? failure({ ...TAILWIND, feature: `@import "${path}"` }) : undefined,
      );

      // A url() in CSS keeps the text it is given, so it is pointed at the asset's URL.
      build.onResolve({ filter: /.*/ }, async ({ path, kind, importer, namespace, resolveDir, pluginData }) => {
        if (kind !== "url-token" || pluginData === RESOLVING || /^(#|\/\/|[a-z][a-z0-9+.-]*:)/i.test(path)) return undefined;
        // Recorded with Remotion 4.0.550: a path like this starts at the project's folder. A web server would start at public/.
        const [, name = "", ending = ""] = /^([^?#]*)(.*)$/s.exec(path) ?? [];
        const inProject = path.startsWith("/") && namespace === "file" ? projectFile(context, name) : null;
        if (path.startsWith("/") && inProject === null) {
          // Only a path that leads to a file is worth copying.
          const file = [publicFolder, root].map((folder) => join(folder, name)).find((one) => statSync(one, { throwIfNoEntry: false })?.isFile());
          const part = /#.*$/.exec(path)?.[0] ?? "";
          const example = file === undefined ? "" : `, such as "${toPosix(relative(dirname(importer), file)).replace(/^(?!\.\.\/)/, "./")}${part}"`;
          return failure({
            code: "cssRootUrl",
            feature: `url(${path})`,
            message: "this points at the root of a web server, and there is none",
            fix: `Use a path relative to this stylesheet${example}.`,
          });
        }
        // esbuild would take a file named "a.svg#b" before the file a.svg.
        const found = inProject === null ? await build.resolve(path, { kind, importer, resolveDir, pluginData: RESOLVING }) : { errors: [], path: inProject, suffix: ending };
        if (found.errors.length > 0) return { errors: found.errors };
        styleAssets.push({ file: realPath(found.path), importer: realPath(importer), specifier: path });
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

      build.onLoad({ filter: /.*/, namespace: "file" }, ({ path }) => void loaded.add(path));
      build.onLoad({ filter: /\.[a-z0-9]+$/i, namespace: "file" }, ({ path, suffix }) => {
        if (toPosix(relative(root, path)).includes("\\")) {
          // esbuild lists such a file under a name that does not exist.
          return failure({ code: "notFound", feature: toPosix(relative(root, path)), message: "a backslash in a file name is not supported", fix: "Rename the file or folder." });
        }
        if (suffix !== "") {
          return failure({ code: "importSuffix", feature: suffix, message: "this import suffix is not supported", fix: `Remove "${suffix}" from the import.` });
        }
        return isImportableAsset(path) ? { contents: useAsset(path).url, loader: "text" } : undefined;
      });
    },
  };
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Files that esbuild or this bundler made up, such as one that a package's "browser" field turns off, are not on disk. */
const isOnDisk = (input: string) => !/^(\(disabled\):|data:|<|blood-video:((entry|keyed-jsx|page-window)$|react-dom(\/|$)|google-font\/))/.test(input);

const isOwn = (input: string) => input.startsWith(`${OWN}:`);
const realFileOf = ({ root, own }: Context, input: string) => realPath(isOwn(input) ? own.file(input.slice(OWN.length + 1)) : resolve(root, input));

/** `folder` is the smallest one that would have to be allowed. */
const outsideRoot = (root: string, folder: string, feature: string, at: SourcePosition | null) =>
  problem("outsideRoot", feature, "this file is outside the project root", `Move it into the project, or allow its folder with --also-read "${toPosix(relative(root, folder))}".`, at);

/** The real files of a build, and what imports them. */
function originsOf(context: Context, inputs: esbuild.Metafile["inputs"]) {
  const files = new Map(
    Object.keys(inputs)
      .filter(isOnDisk)
      .sort(byText)
      .map((input) => [input, realFileOf(context, input)]),
  );
  const ownFiles = new Set([...files].filter(([input]) => isOwn(input)).map(([, file]) => file));
  // Our own files may lie anywhere, but not when the project reaches them by a path.
  const uses: (Import & { fromOwn: boolean })[] = context.styleAssets.map((use) => ({ ...use, fromOwn: ownFiles.has(use.importer) }));
  for (const [input, importer] of files) {
    for (const { path, original } of inputs[input]?.imports ?? []) {
      const file = files.get(path);
      if (file !== undefined && !(isOwn(path) && !isOwn(input))) uses.push({ file, importer, specifier: original ?? path, fromOwn: isOwn(input) });
    }
  }
  return { files, uses, origins: new Origins(context.root, context.readable, context.entry, uses) };
}

/** The last check on everything that goes into the output folder. It looks at real files, however they were reached. */
function originProblems({ root }: Context, { files, uses, origins }: ReturnType<typeof originsOf>, publicFiles: readonly string[]): Diagnostic[] {
  const check = (file: string, fromOwn: boolean, feature: string, at: SourcePosition | null, use: Import | null): Diagnostic[] => {
    const written = use && writtenPath(use);
    const remotion = origins.remotion(file, written);
    if (remotion !== null) {
      return [problem("remotionNpmPackage", feature, `this leads to the package "${remotion}", which must not be bundled`, `Import "${remotion}" by its name, not through an alias, a link or a file path.`, at)];
    }
    if (!fromOwn && origins.isReactDom(file)) {
      return [problem("needsBrowser", feature, `this leads to the package "react-dom", which needs a browser`, "Import it by its name, not through an alias, a link or a file path. Then what needs no browser works.", at)];
    }
    return !fromOwn && origins.isOutside(file, written, use && use.importer) ? [outsideRoot(root, dirname(file), feature, at)] : [];
  };
  const start = (file: string): SourcePosition => ({ file: toPosix(relative(root, file)), line: 1, column: 1 });

  const bad = new Map<string, Diagnostic>();
  for (const [input, file] of files) for (const found of check(file, isOwn(input), start(file).file, start(file), null)) bad.set(file, found);
  for (const use of uses) for (const found of check(use.file, use.fromOwn, start(use.file).file, start(use.file), use)) bad.set(use.file, found);

  const problems: Diagnostic[] = [];
  for (const use of uses) {
    const { file, importer, specifier, fromOwn } = use;
    // Only the imports that lead into a bad package or folder, not the hundreds inside it.
    if (!bad.has(file) || bad.has(importer)) continue;
    const pattern = new RegExp(`(url\\(\\s*["']?|["'])${literal(specifier)}`);
    const { file: name } = start(importer);
    problems.push(...check(file, fromOwn, specifier, fromOwn ? null : (locate(name, readFileSync(importer, "utf8"), pattern)?.at ?? start(importer)), use));
  }
  // An import with a pattern does not say which files it brought in.
  if (problems.length === 0) problems.push(...bad.values());
  for (const file of publicFiles) problems.push(...check(realPath(file), false, start(file).file, start(file), { file, importer: file, specifier: file }));
  return problems;
}

/** Has esbuild say where each import of an address or a data: URL is. Its own way with them stays the same. */
const ADDRESS = /^((https?:)?\/\/|data:)/;
const ADDRESS_NOTES = "blood-video-address-notes";
interface AddressNote extends Explanation {
  path: string;
  kind: esbuild.ImportKind;
}
const addressNotes: esbuild.Plugin = {
  name: ADDRESS_NOTES,
  setup(build) {
    build.onResolve({ filter: ADDRESS }, ({ path, kind }) => {
      if (kind !== "import-statement" && kind !== "require-call" && kind !== "dynamic-import") return undefined;
      // A data: URL can be very long, so only its kind is shown.
      const feature = /^data:[^,;]*/.exec(path)?.[0] ?? path;
      const detail: AddressNote = { code: "notFound", feature, message: "an import from an address is not supported", fix: "Import a file of the project or an installed package instead.", path, kind };
      return { warnings: [{ text: detail.message, detail }] };
    });
  },
};

/**
 * An `import` of an address that is still in the script, where nothing can load it. Only the finished bundle can tell: esbuild drops
 * what nobody uses. An import() or a require() may never run. That includes a data: URL of a kind that esbuild leaves alone.
 */
function addressProblems(root: string, messages: readonly esbuild.Message[], inputs: esbuild.Metafile["inputs"], { sizes, addresses }: Output): Diagnostic[] {
  const notes = messages.map((message) => ({ file: message.location?.file ?? "", note: message.detail as AddressNote, found: fromEsbuild(withoutMark(root, message), "error", true) }));
  // A data: URL has no file. The place is then the import in a file that leads to it.
  const placesOf = (file: string): (SourcePosition | null)[] =>
    Object.keys(inputs).flatMap((input) => {
      const urls = new Set(inputs[input]?.imports.filter(({ path }) => path === file).map(({ original }) => original));
      return notes.filter((one) => one.file === input && urls.has(one.note.path)).flatMap(({ found }) => (isOnDisk(input) ? [found.source] : placesOf(input)));
    });
  const problems = notes
    .filter(({ file, note }) => note.kind === "import-statement" && addresses.has(note.path) && (sizes.get(file) ?? 0) > 0)
    .map(({ file, note, found }) => ({ path: note.path, found: isOnDisk(file) ? [found] : placesOf(file).map((source) => ({ ...found, source })) }));
  // One that is left is never passed over, even if nobody can say where it is. It may come from settings, so it is not shown.
  const known = new Set([...problems.filter(({ found }) => found.length > 0).map(({ path }) => path), ...notes.filter(({ note }) => note.kind === "require-call").map(({ note }) => note.path)]);
  const unknown = [...addresses].some((path) => !known.has(path)) ? [problem("notFound", "an address", "an import from an address is not supported", "Look for an import from an address in the project and its packages.", null)] : [];
  const place = ({ source }: Diagnostic) => (source === null ? "" : `${source.file}\n${String(source.line).padStart(9)}${String(source.column).padStart(9)}`);
  return [...problems.flatMap(({ found }) => found).sort((a, b) => byText(place(a), place(b))), ...unknown];
}

/** Compiled packages often keep the comment after their JSX is gone. Without JSX it does nothing. */
async function hasJsx(path: string, code: string): Promise<boolean> {
  if (/\.[jt]sx$/.test(path)) return true;
  if (!path.endsWith(".js")) return false;
  // The file is known to be valid with JSX allowed, so failing without means that it has some.
  return esbuild.transform(code, { loader: "js", logLevel: "silent" }).then(() => false, () => true);
}

/** The first place in a stylesheet that only Tailwind understands. */
function tailwindSource({ root, tailwind }: Context, input: string): Diagnostic[] {
  if (tailwind.has(realPath(resolve(root, input)))) return [];
  const css = readFileSync(resolve(root, input), "utf8").replace(/\/\*[^]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  const directive = locate(input, css, /@(tailwind|theme|apply|source|utility|variant|custom-variant|plugin|config|reference)\b/);
  return directive ? [problem(TAILWIND.code, directive.found, TAILWIND.message, TAILWIND.fix, directive.at)] : [];
}

/** Tailwind and its plugins accept more than CSS. So a file for Tailwind is not reported as wrong CSS: it has to be compiled first. */
function withTailwindErrors(context: Context, errors: readonly Diagnostic[]): Diagnostic[] {
  const files = new Set(errors.flatMap(({ code, source }) => (code === CODES.invalidCode && source?.file.endsWith(".css") && isOnDisk(source.file) ? [source.file] : [])));
  const found = new Map([...files].flatMap((file) => tailwindSource(context, file).map((one): [string, Diagnostic] => [file, one])));
  return [...errors.filter(({ code, source }) => code !== CODES.invalidCode || !found.has(source?.file ?? "")), ...found.values()];
}

/** Things esbuild accepts in silence and that would change or break the video. */
async function silentProblems(context: Context, inputs: esbuild.Metafile["inputs"]): Promise<Diagnostic[]> {
  const { root } = context;
  const problems: Diagnostic[] = [];
  for (const input of Object.keys(inputs).sort(byText)) {
    if (input.startsWith(`${OWN}:`) || !isOnDisk(input)) continue;
    const file = resolve(root, input);

    if (input.endsWith(".css")) {
      problems.push(...tailwindSource(context, input));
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

/** A dependency is made for pages without a window too, and mostly does the right thing there. */
const inDependency = (input: string) => /(^|\/)node_modules\/|^blood-video:/.test(input);

async function variableProblems(root: string, inputs: readonly string[], { sizes }: Output, location: SetValue<string> | null): Promise<Diagnostic[]> {
  const files = inputs.filter((input) => (sizes.get(input) ?? 0) > 0 && isOnDisk(input) && !isOwn(input) && /\.[cm]?[jt]sx?$/.test(input));
  return envProblems(root, files.map((file) => ({ file, isOwn: !inDependency(file) })), location);
}

const ASKED: Record<Question["form"], (name: string) => [feature: string, answer: string]> = {
  typeof: (name) => [`typeof ${name}`, 'this gives "undefined" and the code for a browser does not run'],
  in: (name) => [`"${name}" in globalThis`, "this gives false and the code for a browser does not run"],
  read: (name) => [`globalThis.${name}`, "this gives undefined, and the code for a browser does not run or stops with an error"],
};
/** The project's own files that are in the output and ask for something that only a browser has. One warning for each file and name. */
async function browserProblems(root: string, inputs: readonly string[], { sizes }: Output): Promise<Diagnostic[]> {
  const files = inputs.filter((input) => (sizes.get(input) ?? 0) > 0 && isOnDisk(input) && !inDependency(input) && /\.[cm]?[jt]sx?$/.test(input));
  const checks = await Promise.all(files.map((input) => browserChecks(input, readable(readFileSync(resolve(root, input), "utf8")))));
  // The project may bring its own.
  const own = new Set(checks.flatMap(({ sets }) => sets));
  return checks.flatMap(({ asks }) => asks).filter(({ name }) => !own.has(name)).map(({ name, form, at }) => {
    const [feature, answer] = ASKED[form](name);
    const fix = `Remove the check and keep the code that the video needs${name === "window" ? ". FontFace and document.fonts.add() work without a window." : ", or pass the value in as a prop."}`;
    return { ...problem("browserCheck", feature, `there is no ${name} here, so ${answer}`, fix, at), severity: "warning" as const };
  });
}

function installedReact(root: string): string | null {
  try {
    const { version } = readJson(createRequire(join(root, "package.json")).resolve("react/package.json"));
    return typeof version === "string" ? version : "";
  } catch {
    return null;
  }
}

const listed = (path: string, contents: Uint8Array) => ({ path, bytes: contents.length, sha256: createHash("sha256").update(contents).digest("hex") });

/** Named by content, so any file name works and equal files are stored once. */
const copyPath = ({ path, sha256 }: Asset) => `assets/${sha256}${(/\.[a-z0-9]+$/i.exec(path)?.[0] ?? "").toLowerCase()}`;

/** bundle.json, version 0: docs/contracts/bundle.md. The key order is part of the format. */
function manifest(script: Uint8Array, map: Uint8Array, styles: Uint8Array, stylesMap: Uint8Array, assets: readonly Asset[]): Uint8Array {
  // Equal files with the same name share one URL.
  const byUrl = new Map(assets.map((asset) => [asset.url, { url: asset.url, file: { path: copyPath(asset), bytes: asset.size, sha256: asset.sha256 } }]));
  return Buffer.from(
    JSON.stringify({
      version: 0,
      script: listed("bundle.js", script),
      source_map: listed("bundle.js.map", map),
      stylesheets: [{ file: listed("styles.css", styles), source_map: listed("styles.css.map", stylesMap) }],
      // URLs are ASCII, so this is also their byte order.
      assets: [...byUrl.values()].sort((a, b) => byText(a.url, b.url)),
    }),
  );
}

type Built = esbuild.BuildResult<{ write: false; metafile: true }>;
type Build = (stdin: { contents: string; sourcefile: string }, frame: { banner: string; footer: string }, plugins: esbuild.Plugin[]) => Promise<Built>;

interface Output {
  script: string;
  map: string;
  styles: Buffer;
  stylesMap: string;
  /** The lines of the script, from 0, where the output of a build starts. */
  starts: number[];
  /** By input, how many bytes of the script or the styles come from it. */
  sizes: Map<string, number>;
  /** The inputs that have a part of the styles. One that is only in the script, as an empty module, is not among them. */
  styled: Set<string>;
  /** The addresses that the script still imports from. */
  addresses: Set<string>;
}

/** The map of a project without style sheets. */
const NO_STYLES = '{"version":3,"sources":[],"names":[],"mappings":""}';

/** Whether it is a small module that we put between two files. */
const isBetween = (input: string) => isNodeImport(input) || isCssMark(input);

function outputOf({ outputFiles, metafile }: Built): Output {
  const contents = (name: string) => Buffer.from(outputFiles.find((file) => file.path.endsWith(name))?.contents ?? []);
  const sizes = new Map<string, number>();
  for (const { inputs } of Object.values(metafile.outputs)) for (const [input, { bytesInOutput }] of Object.entries(inputs)) sizes.set(input, (sizes.get(input) ?? 0) + bytesInOutput);
  const styled = new Set(Object.entries(metafile.outputs).flatMap(([file, { inputs }]) => (CSS.test(file) ? Object.entries(inputs).filter(([, { bytesInOutput }]) => bytesInOutput > 0).map(([input]) => input) : [])));
  const script = contents("bundle.js").toString();
  let map = contents("bundle.js.map").toString();
  if (Object.keys(metafile.inputs).some((input) => isBetween(input) || input.startsWith(`${OFF}:`))) map = JSON.stringify(joinMaps([{ script, map: JSON.parse(map) as SourceMapPayload }], new Set([NODE_IMPORT, CSS_MARK, TURNED_OFF])));
  // In the script, an `import` has become a require().
  const imports = Object.values(metafile.outputs).flatMap((output) => output.imports);
  const addresses = new Set(imports.filter(({ external, kind, path }) => external && kind === "require-call" && ADDRESS.test(path)).map(({ path }) => path));
  return { script, map, styles: contents("bundle.css"), stylesMap: contents("bundle.css.map").toString() || NO_STYLES, starts: [0], sizes, styled, addresses };
}

const GAP = /\s+|\/\/.*|\/\*[^]*?\*\//y;
// The whole name: `env$foo` is another property, and so is one with an escape.
const META_ENV = [/import/y, /\./y, /meta/y, /\??\./y, /env(?![\p{ID_Continue}$\u200c\u200d\\])/uy];

/** Whether `import.meta.env` starts at this place, also with spaces, line breaks and comments in it. */
function isMetaEnv(code: string, at: number): boolean {
  const skip = (pattern: RegExp) => {
    pattern.lastIndex = at;
    if (!pattern.test(code)) return false;
    at = pattern.lastIndex;
    return true;
  };
  return META_ENV.every((part) => {
    while (skip(GAP));
    return skip(part);
  });
}

type Lines = (file: string) => { code: string; starts: number[] } | null;

/** The code of a file, as our own loader gives it, and where its lines start. Each file is read once. */
function linesIn(root: string): Lines {
  const known = new Map<string, ReturnType<Lines>>();
  return (file) => {
    let found = known.get(file);
    if (found === undefined) {
      const path = resolve(root, file);
      const code = existsSync(path) ? readable(readFileSync(path, "utf8")) : null;
      found = code === null ? null : { code, starts: [...code.matchAll(/(?<=^|\r\n|[\n\u2028\u2029]|\r(?!\n))/g)].map(({ index }) => index) };
      known.set(file, found);
    }
    return found;
  };
}

/** A place where a package reads `import.meta.env`. The file and the folder of the package are the real ones. */
interface EnvPlace {
  name: string;
  folder: string;
  file: string;
}

/** The package that reads `import.meta.env` here, or null. Some bundlers set it, and without them it is undefined, as here. */
function readsEnv(context: Context, linesOf: Lines, message: esbuild.Message): EnvPlace | null {
  const { id, location } = message;
  if (id !== "empty-import-meta" || location === null || !isOnDisk(location.file)) return null;
  const file = toPosix(realFileOf(context, location.file));
  const name = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(isOwn(location.file) ? file : location.file)?.[1];
  if (name === undefined) return null;
  const place = { name, folder: `${file.slice(0, file.lastIndexOf(`/node_modules/${name}/`))}/node_modules/${name}`, file };
  // The message has one line, and the code may go on in the next one. Columns are counted in bytes.
  const text = Buffer.from(location.lineText).subarray(location.column).toString();
  if (isMetaEnv(text, 0)) return place;
  // Mostly the line has another whole name, and the file need not be read.
  if (/^import\.meta\.\w/.test(text)) return null;
  const lines = linesOf(file);
  if (lines === null) return null;
  const { code, starts } = lines;
  const line = starts[location.line - 1] ?? code.length;
  const column = withoutMark(context.root, message).location?.column ?? 0;
  return isMetaEnv(code, line + Buffer.from(code.slice(line, line + column)).subarray(0, column).toString().length) ? place : null;
}

/** A build that failed has its other findings too. Of these, only import.meta is an error. */
function withMetaErrors(context: Context, linesOf: Lines, error: unknown): unknown {
  const { errors, warnings } = error as Partial<esbuild.BuildFailure>;
  errors?.push(...(warnings ?? []).filter((message) => message.id === "empty-import-meta" && readsEnv(context, linesOf, message) === null));
  return error;
}

const isBefore = (a: SourcePosition, b: SourcePosition) => (byText(a.file, b.file) || a.line - b.line || a.column - b.column) < 0;

/** One warning for each installed package that reads `import.meta.env`, at the first place. */
function envWarnings(places: Iterable<EnvPlace & { source: SourcePosition }>): Diagnostic[] {
  const packages = new Map<string, { first: EnvPlace & { source: SourcePosition }; count: number }>();
  for (const place of places) {
    const { first, count } = packages.get(place.folder) ?? { first: place, count: 0 };
    packages.set(place.folder, { first: isBefore(place.source, first.source) ? place : first, count: count + 1 });
  }
  const all = [...packages.values()].sort(({ first: a }, { first: b }) => byText(a.name, b.name) || byText(a.folder, b.folder));
  return all.map(({ first: { name, folder, file, source: first }, count }, index) => {
    const hasTwin = [all[index - 1], all[index + 1]].some((other) => other?.first.name === name);
    const shown = first.file.slice(0, folder.length - file.length);
    return {
      ...problem("importMeta", "import.meta.env", `the package "${name}"${hasTwin ? ` in ${shown}` : ""} reads this${count > 1 ? ` in ${count} places` : ""}, and here it is undefined, so the package may fail or take another way`, "Check what the package draws. If it is wrong, use a version of this package that does not need it, or import another of its files.", first),
      severity: "warning",
    };
  });
}

/** Whether a message is about a file of the bundle, and not about settings. JSON may hold the same as those, so it counts as them. */
function isAboutCode({ root, loaded }: Context, { id, location }: esbuild.Message): boolean {
  // Sometimes the namespace is only in the name.
  if (location === null || !["", "file"].includes(location.namespace) || location.file.startsWith(`${OWN}:`) || !isOnDisk(location.file)) return true;
  return !/^(tsconfig|package)\.json/.test(id) && !/\.json$/i.test(location.file) && loaded.has(resolve(root, location.file));
}

/** esbuild gives the place in the CSS that Tailwind made. The author has another file. */
function diagnosticOf(context: Context, message: esbuild.Message, severity: Diagnostic["severity"]): Diagnostic {
  const found = fromEsbuild(message, severity, isAboutCode(context, message));
  return found.source === null || message.pluginName === TAILWIND_PLUGIN ? found : { ...found, source: context.tailwind.placeOf(found.source) };
}

/** The diagnostics of a build that failed. Any other error is a fault of this program. */
function failures(context: Context, error: unknown, correct = (message: esbuild.Message) => message): Diagnostic[] {
  const { errors } = error as Partial<esbuild.BuildFailure>;
  if (!Array.isArray(errors) || errors.length === 0) throw error;
  return errors.map((message) => diagnosticOf(context, correct(message), "error"));
}

/** Whether the tsconfig asks for strict mode. It may do so through a file that it extends, so esbuild has to say. */
async function isAlwaysStrict(tsconfig: string): Promise<boolean> {
  if (!existsSync(tsconfig)) return false;
  const { outputFiles } = await esbuild.build({ stdin: { contents: "0" }, tsconfig, format: "iife", write: false, logLevel: "silent" });
  return outputFiles[0]?.text.startsWith('"use strict";') ?? false;
}

/** The files that are in the output and run in loose mode. */
async function looseFiles({ root, own }: Context, inputs: esbuild.Metafile["inputs"], { sizes }: Output, strictProject: boolean): Promise<Set<string>> {
  const loose = new Set<string>();
  for (const input of Object.keys(inputs).sort(byText)) {
    if ((sizes.get(input) ?? 0) === 0 || !isOnDisk(input) || !/\.[cm]?[jt]sx?$/.test(input)) continue;
    const isOwn = input.startsWith(`${OWN}:`);
    const code = readFileSync(isOwn ? own.file(input.slice(OWN.length + 1)) : resolve(root, input), "utf8");
    // As in Remotion, the tsconfig is for the project, without its .cjs and .cts files, and never for packages.
    const followsTsconfig = !isOwn && /\.[jt]sx?$/.test(input) && !/(^|\/)node_modules\//.test(input);
    if (await isLoose(input, inputs[input]?.format, code, strictProject && followsTsconfig)) loose.add(input);
  }
  return loose;
}

/** What a file is for a package that turns it off for browsers. */
const TURNED_OFF = `module.exports = {}; // ${OFF}\n`;

/**
 * Gives esbuild the readable() text of the files where that is another one. Not in the first build: that build says which
 * files a package turns off for browsers. A plugin is not told, and the file would get its contents back. So here the
 * import that turns it off leads to an empty module, and all others to the file.
 */
function readableFiles(context: Context, inputs: esbuild.Metafile["inputs"]): esbuild.Plugin | null {
  const { root } = context;
  const { nameOf } = inputNamesOf(context);
  const files = new Map<string, string>();
  const turnedOff = new Set<string>();
  const urls = new Map<string, string>();
  for (const [input, { imports }] of Object.entries(inputs)) {
    for (const { original = "" } of imports) {
      const kind = TEXT_URL.exec(original)?.[1];
      if (kind === undefined) continue;
      const code = readDataText(original);
      const text = kind === "css" ? readableCss(code) : readable(code);
      if (text !== code) urls.set(original, text);
    }
    if (isOwn(input) || !isOnDisk(input) || !(CODE.test(input) || CSS.test(input))) continue;
    const code = readFileSync(resolve(root, input), "utf8");
    const text = CSS.test(input) ? readableCss(code) : readable(code);
    if (text === code) continue;
    files.set(resolve(root, input), text);
    if (Object.hasOwn(inputs, `(disabled):${input}`)) turnedOff.add(`(disabled):${input}`);
  }
  if (files.size === 0 && urls.size === 0) return null;
  return {
    name: "blood-video-readable",
    setup(build) {
      if (turnedOff.size > 0) {
        build.onResolve({ filter: /.*/ }, ({ path, kind, importer, namespace }) => {
          const found = inputs[nameOf(namespace, importer)]?.imports.find((one) => one.original === path && one.kind === kind);
          return found !== undefined && turnedOff.has(found.path) ? { path: `${found.path}.cjs`, namespace: OFF, pluginData: kind } : undefined;
        });
        build.onLoad({ filter: /.*/, namespace: OFF }, ({ pluginData }) => (pluginData === "import-rule" ? { contents: "", loader: "css" } : { contents: TURNED_OFF, loader: "js" }));
      }
      build.onLoad({ filter: /\.(?:[cm]?[jt]sx?|css)$/, namespace: "file" }, ({ path }) => {
        const contents = files.get(path);
        return contents === undefined ? undefined : { contents, loader: CSS.test(path) ? cssLoaderOf(path) : loaderOf(path) };
      });
      build.onLoad({ filter: TEXT_URL, namespace: "dataurl" }, ({ path }) => {
        const contents = urls.get(path);
        return contents === undefined ? undefined : { contents, loader: TEXT_URL.exec(path)?.[1] === "css" ? "css" : "js" };
      });
    },
  };
}

/** esbuild counts a byte order mark as three columns of the first line. Editors do not count it. */
function withoutMark(root: string, message: esbuild.Message): esbuild.Message {
  const { location } = message;
  if (location?.line !== 1 || !["", "file"].includes(location.namespace) || !existsSync(resolve(root, location.file))) return message;
  const marked = readFileSync(resolve(root, location.file), "utf8").startsWith("\uFEFF");
  return marked ? { ...message, location: { ...location, column: Math.max(0, location.column - 3) } } : message;
}

/** esbuild names an input by its path from the root, or by its namespace and path. */
const inputNamesOf = ({ root, own }: Context) => ({
  nameOf: (namespace: string, path: string) => (namespace === "file" ? toPosix(relative(root, path)) : `${namespace}:${path}`),
  placeOf: (input: string): Place => {
    if (!input.startsWith(`${OWN}:`)) return { path: resolve(root, input), namespace: "file", folder: dirname(resolve(root, input)) };
    const path = input.slice(OWN.length + 1);
    return { path, namespace: OWN, folder: dirname(own.file(path)) };
  },
});

/** Bundles the loose files and all others apart, and puts both into one script. See strict-mode.ts. */
async function bundleApart(context: Context, inputs: esbuild.Metafile["inputs"], { styles }: Output, loose: ReadonlySet<string>, entry: { contents: string; sourcefile: string }, build: Build): Promise<Output | Diagnostic[]> {
  const { nameOf, placeOf } = inputNamesOf(context);
  const sides = new Sides(inputs, loose, nameOf, placeOf);
  const buildLoose = (refused: Map<string, Explanation>) => build({ contents: sides.looseEntry(), sourcefile: LOOSE_ENTRY }, FRAME.loose(SHARED_NAMES), [sides.loosePlugin(refused)]);
  try {
    const [looseBuilt, strictBuilt] = await Promise.all([buildLoose(new Map()), build(entry, FRAME.strict, [sides.strictPlugin()])]);
    const refused = sides.unusable(looseBuilt.metafile.inputs);
    if (refused.length > 0) {
      const why = (file: string): Explanation => ({
        code: "computedImport",
        feature: file,
        message: "a CommonJS file cannot load this ES module through a computed path",
        fix: "Write out the path of the file, or make the file that loads it an ES module.",
      });
      // This build fails, and esbuild adds the position of the path.
      await buildLoose(new Map(refused.map((input) => [input, why(input)])));
    }
    const parts = [outputOf(looseBuilt), outputOf(strictBuilt)] as const;
    const unknown = [looseBuilt, strictBuilt].flatMap(({ metafile }) => sides.unknown(metafile.inputs)).filter((input) => !isBetween(input));
    if (unknown.length > 0) return [fault(`the builds have different files: ${unknown.join(", ")}`)];
    if (!styles.equals(parts[1].styles)) return [OTHER_STYLES];
    const [looseSide, strictSide] = parts;
    const map = joinMaps(parts.map(({ script, map }) => ({ script, map: JSON.parse(map) as SourceMapPayload })), sides.made);
    const sizes = new Map(Object.keys(inputs).map((input) => [input, (loose.has(input) ? looseSide : strictSide).sizes.get(input) ?? 0]));
    return { script: looseSide.script + strictSide.script, map: JSON.stringify(map), styles, stylesMap: strictSide.stylesMap, starts: [0, looseSide.script.split("\n").length - 1], sizes, styled: strictSide.styled, addresses: new Set([...looseSide.addresses, ...strictSide.addresses]) };
  } catch (error) {
    return failures(context, error);
  }
}

const fault = (message: string) => problem("bundlerFault", "development bundler", message, "This is a fault of the bundler. Please report it with the project.");

const OTHER_STYLES = fault("the builds have different styles");

/** The place in the project for a line and a column of the script, both from 0. */
function sourceAt(map: string, line: number, column: number): SourcePosition | null {
  const entry = new SourceMap(JSON.parse(map) as SourceMapPayload).findEntry(line, column);
  const file = "originalSource" in entry && entry.originalSource ? sourcePath(entry.originalSource) : null;
  return "originalSource" in entry && file !== null ? { file, line: entry.originalLine + 1, column: entry.originalColumn + 1 } : null;
}

/** esbuild accepts some code that no engine does, and code in a file that the tsconfig makes strict may not be valid there. */
function syntaxProblem(script: string, map: string): Diagnostic | null {
  try {
    new Script(script, { filename: "bundle.js" });
    return null;
  } catch (error) {
    const { message, stack = "" } = error as SyntaxError;
    const [, line, column] = /^bundle\.js:(\d+)\n.*\n( *)\^/.exec(stack) ?? [];
    const at = line === undefined ? null : sourceAt(map, Number(line) - 1, column?.length ?? 0);
    return problem("invalidCode", "code", message, "Correct the code at this position. An ES module is always strict, and so is every file of a project whose tsconfig.json has \"strict\" or \"alwaysStrict\".", at);
  }
}

/** The path of a file of this build that has this name in a source map, or null. */
function inputPath(source: string, inputs: esbuild.Metafile["inputs"]): string | null {
  try {
    const path = sourcePath(source);
    return path !== null && (Object.hasOwn(inputs, path) || Object.hasOwn(inputs, `(disabled):${path}`)) ? path : null;
  } catch {
    return null; // Not a name that esbuild has written.
  }
}

/**
 * A second look, in case esbuild has followed a source map that readableFiles() should have cut off. Such a map can bring
 * in any path and any text, also under the name of a file that is in the bundle. So the texts are compared as well.
 * The name of a data: URL is its whole text, so it goes too.
 * What is not from this build becomes null, and its code has no known place. The project itself is fine, so this is no error.
 */
function withoutForeignSources({ root, assets, tailwind }: Context, map: string, inputs: esbuild.Metafile["inputs"]): string {
  const payload = JSON.parse(map) as SourceMapPayload;
  const { sources, sourcesContent = [], names } = payload;
  // Programs count the bytes that are not UTF-8 in different ways.
  const plain = (text: string) => text.replace(/^\uFEFF/, "").replace(/\uFFFD+/g, "\uFFFD");
  const isOwn = (source: string | null, index: number) => {
    const text = sourcesContent[index];
    if (source === null || typeof text !== "string") return false;
    // The name of such a source is the whole URL. So one that has a source map in it is left out, name and text.
    if (source.startsWith("dataurl:")) {
      const url = source.slice("dataurl:".length);
      return text === dataText(url) && carriesMap(url) === false;
    }
    const path = inputPath(source, inputs) ?? tailwind.sheet(source);
    if (path === null) return false;
    if (path.startsWith(`${OWN}:`) || (text === "" && Object.hasOwn(inputs, `(disabled):${path}`))) return true;
    const file = resolve(root, path);
    if (isImportableAsset(path)) return text === assets.get(file)?.url;
    const code = readFileSync(file, "utf8");
    return [code, readable(code), readableCss(code)].some((own) => plain(own) === plain(text));
  };
  const own = sources.map(isOwn);
  if (own.every(Boolean)) return map;
  const kept = <T>(list: readonly T[]) => list.map((one, index) => (own[index] ? one : null));
  // The list does not say which source a name is from.
  return JSON.stringify({ ...payload, sources: kept(sources), sourcesContent: kept(sourcesContent), names: names.map(() => "") });
}

/** The map of the style sheet has no texts and no names. A place in the map can have the number of a name, so the list keeps its length. */
function withoutTexts(outside: OutsideNames, map: string): string {
  const { version, sources, names, mappings } = JSON.parse(map) as SourceMapPayload;
  const inProject = sources.map((source) => {
    const shown = source === null || sourcePath(source) === null ? null : outside.source(source);
    // Whoever reads it takes no path that leads out of the project.
    return shown?.startsWith("../") ? null : shown;
  });
  return JSON.stringify({ version, sources: inProject, names: names.map(() => ""), mappings });
}

const major = (version: string) => version.split(".")[0];
const PLAIN_VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}(-(canary|beta|alpha|rc|next|experimental)(\.\d{1,9})*)?$/;
/** What a message may show of an installed version. An odd one could hold a password. */
const shownVersion = (version: string) => (PLAIN_VERSION.test(version) ? version : (/^\d{1,9}(?=\.)/.exec(version)?.[0] ?? "of an unknown version"));

export async function bundle(options: BundleOptions): Promise<BundleResult> {
  const report = (diagnostics: Diagnostic[]): Report => ({
    bundler: { name: "dev-bundler", temporary: true, engine: `esbuild ${esbuild.version}` },
    // esbuild reads some settings twice.
    diagnostics: [...new Map(diagnostics.map((one) => [JSON.stringify(one), one])).values()],
  });
  const fail = (...diagnostics: Diagnostic[]): BundleResult => ({ ...report(diagnostics), ok: false });

  if (options.entry !== undefined && !statSync(options.entry, { throwIfNoEntry: false })?.isFile()) {
    return fail(problem("badOption", options.entry, "this entry file does not exist", "Pass the file that calls registerRoot(), such as src/index.ts."));
  }
  const from = options.entry === undefined ? realPath(".") : dirname(realPath(options.entry));
  const root = options.root === undefined ? nearestPackageFolder(from) : existsSync(options.root) ? realPath(options.root) : null;
  if (root === null) {
    return fail(problem("badOption", options.root ?? "project root", "the project root was not found", "Add a package.json to the project, or pass an existing folder as the root."));
  }
  const config = await readConfig(root);
  const chosen = options.entry ?? usualEntry(root, config);
  if (typeof chosen !== "string") return fail(chosen);
  const entry = realPath(chosen);
  const entryPath = toPosix(relative(root, entry));
  if (entryPath.startsWith("../") || isAbsolute(entryPath)) {
    return fail(problem("badOption", options.entry ?? "setEntryPoint", "this entry file is outside the project root", "Pass a root that contains the entry file.", options.entry === undefined ? (config.entryPoint?.at ?? null) : null));
  }
  // Recorded with Remotion 4.0.550: a relative path starts at the project's folder, wherever the config is.
  const publicPath = resolve(root, config.publicFolder?.path ?? "public");
  const publicName = toPosix(relative(root, publicPath));
  const publicAt = config.publicFolder?.at ?? { file: "public", line: 1, column: 1 };
  if (config.publicFolder !== null && isInside(realLocation(publicPath), root)) {
    return fail(problem("ignoredSettings", "setPublicDir", "this folder has the whole project in it", "Set a folder that only has files for the video.", publicAt));
  }
  const setWarnings: Diagnostic[] = [];
  if (!statSync(publicPath, { throwIfNoEntry: false })?.isDirectory()) {
    if (lstatSync(publicPath, { throwIfNoEntry: false })) {
      return fail(problem("notFound", config.publicFolder === null ? "public" : "setPublicDir", "this is not a folder, or a link that leads nowhere", "Make it a folder, or remove it.", publicAt));
    }
    if (config.publicFolder !== null) setWarnings.push({ ...problem("ignoredSettings", "setPublicDir", "this folder does not exist, so staticFile() finds no file", "Correct the path, or make the folder. A relative path starts at the project's folder.", publicAt), severity: "warning" });
  }
  const readable = [root];
  for (const folder of options.alsoRead ?? []) {
    const path = resolve(root, folder);
    const found = statSync(path, { throwIfNoEntry: false });
    if (!found?.isDirectory()) {
      return fail(problem("badOption", folder, found ? "this path to read from is not a folder" : "this folder to read from does not exist", "Pass an existing folder, as an absolute path or relative to the project root."));
    }
    readable.push(realPath(path));
  }
  const publicFolder = realLocation(publicPath);
  const publicFiles = existsSync(publicFolder) ? walk(readable, publicFolder) : { files: [], folders: [publicFolder], unreadable: [], outside: [] };
  const outFolder = options.outFolder === undefined ? null : realLocation(resolve(options.outFolder));
  if (options.outFolder !== undefined && outFolder !== null && publicFiles.folders.some((folder) => isInside(folder, outFolder))) {
    return fail(problem("badOption", options.outFolder, "the output folder is inside the public folder, so the next run would bundle this one", "Choose an output folder outside the public folder."));
  }
  if (options.outFolder !== undefined && !isReplaceable(options.outFolder)) {
    return fail(problem("badOption", options.outFolder, "this is not a folder that holds a bundle and nothing else", "Choose a new or empty folder, or one with an unchanged earlier bundle."));
  }

  const api = readApiPackage(options.apiPackage ?? resolve(import.meta.dirname, "../../api"));
  // A project can force one version on every package that is installed in it, also on ours. react-reconciler works with one React only.
  const versionForApi = (name: string) => String(readJson(createRequire(join(api.folder, "package.json")).resolve(`${name}/package.json`))["version"]);
  for (const name of ["react", "react-reconciler"]) {
    const needed = api.dependencies[name];
    if (needed === undefined || needed === versionForApi(name)) continue;
    const fix = `If this project sets ${name} in "overrides" (npm, pnpm) or "resolutions" (Yarn), limit that to the packages that need it. Then install again.`;
    return fail(problem("reactVersion", `${name} ${shownVersion(versionForApi(name))}`, `Blood Video needs its own ${name} ${needed}, and this installation gives it another one`, fix));
  }
  const installed = installedReact(root);
  const react = {
    bundled: versionForApi("react"),
    project: installed === null ? null : shownVersion(installed),
  };
  if (installed !== null && major(installed) !== major(react.bundled)) {
    const at = existsSync(join(root, "package.json")) ? (locate("package.json", readFileSync(join(root, "package.json"), "utf8"), /"react"\s*:/)?.at ?? null) : null;
    return fail(problem("reactVersion", `react ${react.project}`, `Blood Video uses React ${react.bundled}`, `Change react to version ${major(react.bundled)} in the dependencies of this project and install it.`, at));
  }

  const tsconfig = options.tsconfig === undefined ? join(root, "tsconfig.json") : resolve(options.tsconfig);
  if (options.tsconfig !== undefined && !existsSync(tsconfig)) {
    return fail(problem("badOption", options.tsconfig, "this tsconfig file does not exist", "Pass an existing tsconfig file."));
  }

  const { ignored, publicFolders, isPublicFolderSure } = config;
  const lock = readFontLock(root);
  const styleAssets: Import[] = [];
  const loaded = new Set<string>();
  const context: Context = { root, readable, entry, publicFolder, isPublicFolderSure, api, own: new OwnFiles(api), assets: new Map(), styleAssets, fonts: lock.families, loaded, tailwind: new Tailwind(root, readable, styleAssets, loaded, TAILWIND.fix, RESOLVING, options.projectTailwind) };
  // Who accepts a missing override may not know that files come from another folder. So that is still said.
  const ofConfig = options.ignoreBundlerSettings ? [...config.settings, ...publicFolders].map((one): Diagnostic => ({ ...one, severity: "warning" })) : [...ignored, ...config.settings, ...publicFolders];
  const uncertain = [["setOutputLocation", config.output], ["setOverwriteOutput", config.overwrite]] as const;
  const settings = [...setWarnings, ...ofConfig, ...uncertain.flatMap(([name, set]) => (set?.value === null ? [uncertainSetting(name, set.at)] : [])), ...lock.problems];
  const linesOf = linesIn(root);
  const build: Build = async (stdin, { banner, footer }, plugins) => {
    const temp = mkdtempSync(join(tmpdir(), "blood-video-bundle-"));
    try {
      // A project tsconfig may select a JSX mode without source positions, and it wins over build options.
      // It may also ask for strict mode, which would reach the packages too. isLoose() asks for it for the right files.
      writeFileSync(
        join(temp, "tsconfig.json"),
        JSON.stringify({ ...(existsSync(tsconfig) && { extends: tsconfig }), compilerOptions: { jsx: "react-jsxdev", alwaysStrict: false } }),
      );
      return await esbuild.build({
        absWorkingDir: root,
        stdin: { ...stdin, resolveDir: root },
        // Never written. Source paths in the map are relative to this file.
        outfile: join(root, "bundle.js"),
        write: false,
        bundle: true,
        metafile: true,
        sourcemap: "external",
        format: "iife",
        platform: "browser",
        // In a package that lists several builds, the first that fits is used. Not the one for "worker": in a package that
        // makes styles this is often the one for servers, which gives each rule only once, so later frames would lose it
        // without an error. The one for browsers may ask for a page that is not there, but that is reported.
        // "module" is esbuild's own default, which a list replaces. "browser" comes from the platform.
        conditions: ["module"],
        target: "es2023",
        jsx: "automatic",
        jsxDev: true,
        tsconfig: join(temp, "tsconfig.json"),
        loader: { ".js": "jsx" },
        define: { "process.env.NODE_ENV": '"production"', ...definesFor(api.window.names) },
        banner: { js: `${BANNER}${banner}` },
        footer: { js: footer },
        logLevel: "silent",
        logLimit: 0,
        logOverride: {
          "unsupported-dynamic-import": "warning",
          "unsupported-require-call": "warning",
          "indirect-require": "warning",
          // esbuild hides this one for dependencies.
          "import-is-undefined": "warning",
          "empty-import-meta": "warning",
          "css-syntax-error": "error",
          "unsupported-jsx-comment": "error",
        },
        plugins: [
          // Before the others, which read the file as it is on disk.
          { name: TAILWIND_PLUGIN, setup: (build) => build.onLoad({ filter: /\.css$/i, namespace: "file" }, ({ path, suffix }) => {
              context.loaded.add(path);
              return suffix === "" ? context.tailwind.load(build, path) : undefined;
            }) },
          ...plugins,
          {
            name: "blood-video-setup",
            setup(build) {
              build.onResolve({ filter: new RegExp(`^${OWN}:keyed-jsx$`) }, () => ({ path: "keyed-jsx", namespace: OWN }));
              build.onResolve({ filter: new RegExp(`^${OWN}:page-window$`) }, () => ({ path: "page-window", namespace: OWN }));
              build.onResolve({ filter: new RegExp(`^${OWN}:setup$`) }, () => ({ path: context.own.name(api.setup), namespace: OWN }));
              // The entry always runs. "sideEffects" in the project's package.json would drop it, because our start uses nothing from it.
              build.onResolve({ filter: new RegExp(`^${OWN}:project$`) }, async ({ kind, resolveDir }) => ({ ...(await build.resolve(`./${entryPath}`, { kind, resolveDir })), sideEffects: true }));
              build.onResolve({ filter: new RegExp(`^${OWN}:window$`) }, () => ({ path: context.own.name(api.window.file), namespace: OWN }));
            },
          },
          redirects(context),
        ],
      });
    } catch (error) {
      throw withMetaErrors(context, linesOf, error);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  };

  const start = {
    contents: [`${OWN}:setup`, `${OWN}:keyed-jsx`, `${OWN}:page-window`, `${OWN}:project`].map((path) => `import ${JSON.stringify(path)};\n`).join(""),
    sourcefile: `${OWN}:entry`,
  };
  let built: Built;
  // What the checks below ask. Every later build has the plugins in `always` too, so it keeps the same files.
  let first: Output;
  let always: esbuild.Plugin[] = [];
  try {
    built = await build(start, FRAME.onlyStrict(SHARED_NAMES), [addressNotes]);
    first = outputOf(built);
    const { nameOf, placeOf } = inputNamesOf(context);
    const inputs = withNodeImports(built.metafile.inputs, placeOf);
    const leading = leadToLazyFiles(inputs);
    const kept = new Set([...leading].filter(isOnDisk));
    always = [nodeImports(inputs, nameOf), keepFiles(kept, inputs, nameOf, placeOf)];
    if (leading.size > 0) {
      const second = await build(start, FRAME.onlyStrict(SHARED_NAMES), always);
      const unknown = Object.keys(second.metafile.inputs).filter((input) => !isNodeImport(input) && !Object.hasOwn(built.metafile.inputs, input));
      if (unknown.length > 0) return fail(fault(`the builds have different files: ${unknown.join(", ")}`));
      first = outputOf(second);
    }
  } catch (error) {
    return fail(...withTailwindErrors(context, failures(context, error, (message) => withoutMark(root, message))).map((found) => explainMissing(root, found)), ...settings);
  }

  // The parts of react-dom are made up here.
  const inputNames = Object.keys(built.metafile.inputs).filter((path) => !path.startsWith(`${OWN}:`) || !isPartOfReactDom(path.slice(OWN.length + 1))).sort(byText);
  // A dependency may never reach a computed import or a missing export. In the project they are errors.
  const envPlaces = new Map<string, EnvPlace & { source: SourcePosition }>();
  const messages = built.warnings.flatMap((message) => {
    if (message.pluginName === ADDRESS_NOTES) return [];
    if (message.id === "empty-import-meta") {
      const [place, found] = [readsEnv(context, linesOf, message), fromEsbuild(withoutMark(root, message), "error", true)];
      if (place === null || found.source === null) return found;
      // The project and our own package can both load this file. It counts once, with our own name for it.
      const key = `${place.file}:${found.source.line}:${found.source.column}`;
      if (!envPlaces.has(key) || isOwn(found.source.file)) envPlaces.set(key, { ...place, source: found.source });
      return [];
    }
    const diagnostic = diagnosticOf(context, withoutMark(root, message), "warning");
    // Dependencies often look whether another package has some function.
    const fromDependency = inDependency(diagnostic.source?.file ?? "");
    if (fromDependency && message.id === "import-is-undefined" && diagnostic.code === CODES.suspiciousCode) return [];
    const breaks = diagnostic.code === CODES.computedImport || diagnostic.code === CODES.remotionExport;
    return (breaks && !fromDependency) || diagnostic.code === CODES.needsBrowser ? { ...diagnostic, severity: "error" as const } : diagnostic;
  });
  const nameOf = (file: string) => (file === publicFolder ? publicName : toPosix(relative(root, file)));
  const publicProblems = [
    ...publicFiles.unreadable.map(nameOf).map((file) => problem("notFound", file, "this is a link that leads nowhere, or not a file", "Remove it from the public folder or correct the link.", { file, line: 1, column: 1 })),
    ...publicFiles.outside.map((folder) => outsideRoot(root, realPath(folder), nameOf(folder), folder === publicFolder ? publicAt : { file: nameOf(folder), line: 1, column: 1 })),
  ];
  const origins = originsOf(context, built.metafile.inputs);
  const diagnostics = [
    ...messages,
    ...publicProblems,
    ...originProblems(context, origins, publicFiles.files),
    ...envWarnings(envPlaces.values()),
    ...(await silentProblems(context, built.metafile.inputs)),
    ...(await pageProblems(root, OWN, { inputs: built.metafile.inputs, sizes: first.sizes }, async (plugin) => {
      const apart = await build(start, FRAME.onlyStrict(SHARED_NAMES), [plugin, ...always]);
      return { inputs: apart.metafile.inputs, sizes: outputOf(apart).sizes };
    })),
    ...(await browserProblems(root, inputNames, first)),
    ...(await variableProblems(root, inputNames, first, config.envLocation)),
    ...oldReactIs(root, built.metafile.inputs, first.sizes),
    ...settings,
  ];

  if (diagnostics.some((d) => d.severity === "error")) return fail(...diagnostics);

  for (const file of publicFiles.files) context.assets.set(file, describeAsset(root, publicFolder, file));
  for (const path of missingLicenses(lock.families, context.assets.values())) {
    const file = realPath(join(root, path));
    context.assets.set(file, describeAsset(root, publicFolder, file));
  }
  const assets = [...context.assets.values()].sort((a, b) => byText(a.path, b.path));

  const loose = await looseFiles(context, built.metafile.inputs, first, await isAlwaysStrict(tsconfig));
  const cleaner = readableFiles(context, built.metafile.inputs);
  const sheets = markedSheets(built.metafile.inputs, first.styled);
  const last = [...(sheets.size === 0 ? [] : [cssMarks(sheets, built.metafile.inputs, inputNamesOf(context).nameOf, RESOLVING)]), ...always, ...(cleaner === null ? [] : [cleaner])];
  const again: Build = (stdin, frame, plugins) => build(stdin, frame, [...plugins, ...last]);
  const once = async () => {
    if (cleaner === null && sheets.size === 0) return first;
    const output = await again(start, FRAME.onlyStrict(SHARED_NAMES), []).then(outputOf, (error: unknown) => failures(context, error));
    return Array.isArray(output) || output.styles.equals(first.styles) ? output : [OTHER_STYLES];
  };
  const output = loose.size === 0 ? await once() : await bundleApart(context, built.metafile.inputs, first, loose, start, again);
  if (Array.isArray(output)) return fail(...diagnostics, ...output);
  const { script: code, starts, sizes } = output;
  const outside = new OutsideNames(root, readable, origins.origins, Object.keys(built.metafile.inputs));
  const styles = outside.inStyles(output.styles);
  const stylesMap = withoutTexts(outside, withoutForeignSources(context, output.stylesMap, built.metafile.inputs));
  const map = withoutForeignSources(context, output.map, built.metafile.inputs);
  const inputs = inputNames.map((path) => ({ path, size: built.metafile.inputs[path]?.bytes ?? 0, sizeInOutput: sizes.get(path) ?? 0 }));
  // Each build may keep or drop other files, so only the last one can say what the script imports.
  const addresses = addressProblems(root, built.warnings.filter(({ pluginName }) => pluginName === ADDRESS_NOTES), built.metafile.inputs, output);
  if (addresses.length > 0) return fail(...diagnostics, ...addresses);
  // Our own files and React are in a namespace.
  const fileOf = (path: string) => (path.startsWith(`${OWN}:`) ? null : isOnDisk(path) && Object.hasOwn(built.metafile.inputs, path) ? resolve(root, path) : undefined);
  const table = packageLines(JSON.parse(map) as SourceMapPayload, starts, fileOf, entry);
  // Last, so that no other line moves. Unlike an assignment, this always throws if the project has frozen the object. The name is from FRAME.
  const lines = `bloodVideoDefine(globalThis, "__bloodVideoLines", { value: ${JSON.stringify(table)}, configurable: true });`;
  // The writing API can say more about an error in a module if it has the table, so the table is also set then.
  const script = Buffer.from(`${addKeyedPositions(outside.inScript(code), map, (path) => outside.nameOf(path))}} finally {\n${lines}\n} } catch (error) { globalThis.__bloodVideoLoadFailed?.(error); throw error; } })(Object.defineProperty);\n//# sourceMappingURL=bundle.js.map\n`);
  const invalid = syntaxProblem(script.toString(), map);
  if (invalid) return fail(...diagnostics, invalid);
  const inputOf = (source: string) => inputPath(source, built.metafile.inputs);
  const { map: textMap, leftOut } = await withoutInlineMaps(map, (source) => built.metafile.inputs[inputOf(source) ?? ""]?.imports ?? []);
  const cleanMap = outside.inMap(textMap);
  for (const { source, why } of leftOut.sort((a, b) => byText(a.source, b.source))) {
    const file = inputOf(source) ?? source;
    diagnostics.push({
      ...problem("sourceTextLeftOut", file, `the source map has no text for this file: ${why}`, "Nothing has to change for the video. For the text, use a build of this file without source maps in it.", { file, line: 1, column: 1 }),
      severity: "warning",
    });
  }
  diagnostics.push(...context.tailwind.warnings);
  return {
    ...report(diagnostics),
    ok: true,
    files: {
      "bundle.json": manifest(script, Buffer.from(cleanMap), styles, Buffer.from(stylesMap), assets),
      "bundle.js": script,
      "bundle.js.map": Buffer.from(cleanMap),
      "styles.css": styles,
      "styles.css.map": Buffer.from(stylesMap),
    },
    copies: new Map(assets.map((asset) => [copyPath(asset), join(root, asset.path)])),
    inputs,
    assets,
    react,
    tailwind: context.tailwind.used,
    entry: entryPath,
    command: { output: config.output?.value ?? null, overwrite: config.overwrite?.value ?? null },
  };
}
