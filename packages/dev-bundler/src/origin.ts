// Where a file really comes from: the npm packages `remotion` and `@remotion/*`, or a place outside the project.
// All paths are real paths.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { isInside, toPosix } from "./assets.ts";

export interface NpmRemotion {
  name: string;
  folder: string;
}

/** A file that goes into the bundle, and the import that asked for it. */
export interface Import {
  file: string;
  importer: string;
  /** As written in the importer. */
  specifier: string;
}

/** Without regard to case, because macOS and Windows find `remotion` under any spelling. */
export const REMOTION = /^(remotion|@remotion\/[^/]+)$/i;

const above = (folder: string): string[] => [folder, ...(folder === dirname(folder) ? [] : above(dirname(folder)))];

function manifestName(folder: string): string {
  try {
    return String((JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown }).name);
  } catch {
    return ""; // Missing, or not JSON. The other checks still apply.
  }
}

export class Origins {
  readonly #root: string;
  /** Real folders of installed packages that code in this bundle can import by name. */
  readonly #packages = new Set<string>();
  /** Folders installed as remotion, whatever their manifest says. */
  readonly #installed: NpmRemotion[] = [];

  constructor(root: string, files: readonly string[], imports: readonly Import[]) {
    this.#root = root;
    const folders = new Set([root, ...[...files, ...imports.map(({ importer }) => importer)].map(dirname)].flatMap(above));
    for (const folder of folders) {
      const modules = join(folder, "node_modules");
      if (!existsSync(modules)) continue;
      const names = readdirSync(modules).flatMap((name) => (/^@remotion$/i.test(name) ? readdirSync(join(modules, name)).map((inner) => `${name}/${inner}`) : [name]));
      for (const name of names.filter((name) => REMOTION.test(name) && existsSync(join(modules, name)))) {
        this.#installed.push({ name: name.toLowerCase(), folder: realpathSync(join(modules, name)) });
      }
    }
    for (const { file, importer, specifier } of imports) {
      const name = /^(@[^/]+\/)?[^@./#][^/]*/.exec(specifier)?.[0];
      if (name === undefined) continue;
      const modules = above(dirname(importer)).map((folder) => join(folder, "node_modules"));
      const found = modules.map((folder) => join(folder, name)).find((folder) => existsSync(folder));
      if (found !== undefined) this.#packages.add(realpathSync(found));
      // The "browser" field of a package can put another package in place of the one it names.
      const installed = /^.*\/node_modules\/(@[^/]+\/)?[^/]+(?=\/)/.exec(toPosix(file))?.[0];
      if (installed !== undefined && modules.some((folder) => isInside(folder, file))) this.#packages.add(installed);
    }
  }

  remotion(file: string): NpmRemotion | null {
    // Every manifest up to the package's own. A nested one may only say {"type": "module"}.
    for (const folder of above(dirname(file))) {
      // The project, and folders around it, may have any name.
      if (isInside(folder, this.#root)) break;
      const name = manifestName(folder);
      if (REMOTION.test(name)) return { name: name.toLowerCase(), folder };
      if (/(^|\/)node_modules(\/@[^/]+)?$/.test(toPosix(dirname(folder)))) break;
    }
    // The packages that remotion depends on are not remotion.
    const isPartOf = (folder: string) => isInside(folder, file) && !toPosix(relative(folder, file)).split("/").includes("node_modules");
    return this.#installed.find(({ folder }) => !isInside(folder, this.#root) && isPartOf(folder)) ?? null;
  }

  /** The project root is the limit, except for packages that normal module resolution finds. */
  isOutside(file: string): boolean {
    return ![this.#root, ...this.#packages].some((folder) => isInside(folder, file));
  }
}
