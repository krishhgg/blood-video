import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { toPosix } from "./assets.ts";
import { realPath } from "./real-path.ts";

/**
 * What the bundler needs from the package that implements the writing API.
 * It is the "bloodVideo" field of that package's package.json. Paths are relative to that file.
 */
export interface ApiManifest {
  /** Runs before any project code. Installs the globals that the engine does not have, such as `process.env`. */
  setup: string;
  /** Exports `Fragment` and `jsxDEV(type, props, key, isStatic, source, self)`. `source` is `{fileName, lineNumber, columnNumber}`. */
  jsxRuntime: string;
  /** Exact import name to file, such as {"remotion": "./src/index.ts"}. */
  provides: Record<string, string>;
  /** What code gets that imports `react-dom`, also as the default export. */
  reactDom: string;
  /** The same for `react-dom/client`. */
  reactDomClient: string;
  /** For `react-dom` and `react-dom/client`: the exports that need a page, and whose absence could change a picture. */
  needsPage: Record<string, string[]>;
  /** Exports `googleFont(name, family, files)`, which gives what a module of @remotion/google-fonts exports. Without it, those imports are errors. */
  googleFont?: string;
  /** `file` exports `pageWindow`. In project code and in packages, `window.X` means `pageWindow.X` for each X in `names`. */
  window: { file: string; names: readonly string[] };
}

export interface ApiPackage extends ApiManifest {
  folder: string;
  /** The packages that it needs, with their exact versions. */
  dependencies: Record<string, string>;
}

/** Throws on a bad manifest: that is a mistake in this repository, not in the user's project. */
export function readApiPackage(path: string): ApiPackage {
  const manifestPath = join(path, "package.json");
  if (!existsSync(manifestPath)) throw new Error(`No API package at ${path}: package.json is missing.`);
  const folder = realPath(path);
  const { bloodVideo: manifest, dependencies = {} } = JSON.parse(readFileSync(manifestPath, "utf8")) as { bloodVideo?: Partial<ApiManifest>; dependencies?: Record<string, string> };
  if (!manifest?.setup || !manifest.jsxRuntime || !manifest.reactDom || !manifest.reactDomClient || !manifest.needsPage || !manifest.window || !manifest.provides?.["remotion"]) {
    throw new Error(`${manifestPath}: "bloodVideo" needs "setup", "jsxRuntime", "reactDom", "reactDomClient", "needsPage", "window" and "provides" with an entry for "remotion".`);
  }
  const absolute = (file: string) => {
    const target = join(folder, file);
    if (!existsSync(target)) throw new Error(`${manifestPath}: "bloodVideo" names ${file}, which does not exist.`);
    return realPath(target);
  };
  return {
    folder,
    dependencies,
    setup: absolute(manifest.setup),
    jsxRuntime: absolute(manifest.jsxRuntime),
    reactDom: absolute(manifest.reactDom),
    reactDomClient: absolute(manifest.reactDomClient),
    needsPage: manifest.needsPage,
    ...(manifest.googleFont !== undefined && { googleFont: absolute(manifest.googleFont) }),
    window: { file: absolute(manifest.window.file), names: manifest.window.names },
    provides: Object.fromEntries(Object.entries(manifest.provides).map(([name, file]) => [name, absolute(file)])),
  };
}

/** How a module that is made up here imports a file of the API package. Its text is in the source map, so it has no full path. */
export const importOf = (api: ApiPackage, file: string): string => JSON.stringify(`./${toPosix(relative(api.folder, file))}`);
