// Where a file really comes from: the npm packages `remotion` and `@remotion/*`, or a place outside the project.
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isInside, realLocation, toPosix } from "./assets.ts";
import { realPath } from "./real-path.ts";

/** A file that goes into the bundle, and the import that asked for it. Both paths are real paths. */
export interface Import {
  file: string;
  importer: string;
  /** As written in the importer. */
  specifier: string;
}

// Without regard to case, because macOS and Windows find `remotion` under any spelling.
const NAME = /^(remotion|@remotion\/[^/]+)$/i;
const FOLDER = /\/node_modules\/(remotion|@remotion\/[^/]+)$/i;
const ON_THE_WAY = /^.*?\/node_modules\/(remotion|@remotion\/[^/]+)(?=\/|$)/i;
const IN_NODE_MODULES = /\/node_modules\/(@[^/]+\/)?[^@/][^/]*$/;

const above = (folder: string): string[] => [folder, ...(folder === dirname(folder) ? [] : above(dirname(folder)))];

/** `path`, and what it becomes each time a link in it is followed. */
function trail(path: string): string[] {
  const link = above(path).findLast((step) => lstatSync(step, { throwIfNoEntry: false })?.isSymbolicLink());
  return link === undefined ? [path] : [path, ...trail(join(resolve(dirname(link), readlinkSync(link)), relative(link, path)))];
}

function namesIn(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch {
    return []; // Missing, or not a folder.
  }
}

function manifestName(folder: string): string {
  try {
    return String((JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown }).name);
  } catch {
    return ""; // Missing, or not JSON. The other checks still apply.
  }
}

export class Origins {
  readonly #readable: readonly string[];
  readonly #entry: string;
  /** Packages that code in this bundle can import by name: the real folder, and the paths that lead there. */
  readonly #installed = new Map<string, string[]>();

  constructor(root: string, readable: readonly string[], entry: string, imports: readonly Import[]) {
    this.#readable = readable;
    this.#entry = entry;
    for (const folder of new Set([root, ...imports.map(({ importer }) => dirname(importer))].flatMap(above))) {
      const modules = join(folder, "node_modules");
      const names = namesIn(modules).flatMap((name) => (name.startsWith("@") ? namesIn(join(modules, name)).map((inner) => join(name, inner)) : [name]));
      for (const path of names.filter((name) => !name.startsWith(".")).map((name) => join(modules, name))) {
        if (!existsSync(path)) continue;
        const real = realPath(path);
        this.#installed.set(real, [...(this.#installed.get(real) ?? []), ...trail(path).map(toPosix)]);
      }
    }
  }

  /** The npm remotion package that `file` belongs to. `written` is the path that led to it, before links are followed. */
  remotion(file: string, written: string | null): string | null {
    for (const path of written === null ? [] : trail(written)) {
      const [folder, name] = ON_THE_WAY.exec(toPosix(path)) ?? [];
      if (folder !== undefined && name !== undefined && !isInside(folder, this.#entry)) return name.toLowerCase();
    }
    // Up to the folder of the package. A manifest on the way may only say {"type": "module"}.
    let named: string | null = null;
    for (const folder of above(dirname(file))) {
      // The project, and folders around it, may have any name.
      if (isInside(folder, this.#entry)) return null;
      const paths = [toPosix(folder), ...(this.#installed.get(folder) ?? [])];
      const name = paths.map((path) => FOLDER.exec(path)?.[1]).find((found) => found !== undefined);
      if (name !== undefined) return name.toLowerCase();
      const manifest = manifestName(folder);
      if (NAME.test(manifest)) named ??= manifest.toLowerCase();
      if (paths.some((path) => IN_NODE_MODULES.test(path))) return named;
    }
    return null;
  }

  /** Whether the file is part of the npm package react-dom, under whatever name or path it was found. */
  isReactDom(file: string): boolean {
    for (const folder of above(dirname(file))) {
      if (isInside(folder, this.#entry)) return false;
      const name = manifestName(folder);
      // A manifest inside a package may only say {"type": "module"}.
      if (name !== "" && name !== "undefined") return name === "react-dom";
    }
    return false;
  }

  /** The readable folders are the limit, except for installed packages that are not reached by a file path. */
  isOutside(file: string, written: string | null, importer: string | null): boolean {
    if (this.#readable.some((folder) => isInside(folder, file))) return false;
    if (this.#package(file) === undefined) return true;
    if (written === null || importer === null) return false;
    // The "browser" field of a package can put another package in place of one of its own files.
    const target = realLocation(written);
    return ![...this.#readable, this.#package(importer)].some((folder) => folder !== undefined && isInside(folder, target));
  }

  /** The paths that lead to a file through a package that can be imported by name, the nearest package first. */
  installedPaths(file: string): string[] {
    return above(dirname(file)).flatMap((folder) => (this.#installed.get(folder) ?? []).map((path) => join(path, relative(folder, file))));
  }

  #package(file: string): string | undefined {
    return above(dirname(file)).find((folder) => this.#installed.has(folder));
  }
}

/** The path that an import names, or null if it names a package or an alias. */
export const writtenPath = ({ importer, specifier }: Import): string | null =>
  /^\.\.?(\/|$)/.test(specifier) || isAbsolute(specifier) ? resolve(dirname(importer), specifier) : null;
