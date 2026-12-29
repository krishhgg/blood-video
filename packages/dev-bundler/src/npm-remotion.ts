// Finds files of the npm packages `remotion` and `@remotion/*`, whichever way they were reached.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { isInside, toPosix } from "./assets.ts";

export interface NpmRemotion {
  name: string;
  folder: string;
}

const NAME = /^(remotion|@remotion\/[^/]+)$/i;

function manifestName(folder: string): string | null {
  try {
    const { name } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown };
    return typeof name === "string" ? name : null;
  } catch {
    return null; // Missing, or not JSON. The other checks still apply.
  }
}

/** Only for one build: it remembers what it finds. Files are real paths, as esbuild reports them. */
export class NpmRemotionFinder {
  readonly #root: string;
  readonly #installed = new Map<string, NpmRemotion[]>();

  constructor(root: string) {
    this.#root = root;
  }

  find(file: string): NpmRemotion | null {
    // Its own package folder. The last node_modules counts, because remotion's dependencies are not remotion.
    const parts = toPosix(relative(this.#root, file)).split("/");
    const index = parts.lastIndexOf("node_modules");
    const packageFolder = index === -1 ? null : join(this.#root, ...parts.slice(0, index + (parts[index + 1]?.startsWith("@") ? 3 : 2)));

    for (let folder = dirname(file); ; folder = dirname(folder)) {
      // The project, and folders around it, may have any name.
      if (isInside(folder, this.#root)) break;
      // 1. Every manifest up to the package's own. A nested one may only say {"type": "module"}.
      const name = manifestName(folder);
      if (name !== null && NAME.test(name)) return { name, folder };
      if (folder === packageFolder || folder === dirname(folder)) break;
    }

    // 2. The folders installed as remotion, wherever they really are and whatever their manifest says.
    const isPartOf = (folder: string) => isInside(folder, file) && !toPosix(relative(folder, file)).split("/").includes("node_modules");
    return [...this.#installedAbove(this.#root), ...this.#installedAbove(dirname(file))].find(({ folder }) => isPartOf(folder)) ?? null;
  }

  /** Where `remotion` and `@remotion/*` in the node_modules of `start` and the folders above it really are. */
  #installedAbove(start: string): NpmRemotion[] {
    const known = this.#installed.get(start);
    if (known) return known;
    const modules = join(start, "node_modules");
    const scope = join(modules, "@remotion");
    const names = ["remotion", ...(existsSync(scope) ? readdirSync(scope).map((name) => `@remotion/${name}`) : [])];
    const here = names
      .filter((name) => existsSync(join(modules, name)))
      .map((name) => ({ name, folder: realpathSync(join(modules, name)) }))
      .filter(({ folder }) => !isInside(folder, this.#root));
    const all = start === dirname(start) ? here : [...here, ...this.#installedAbove(dirname(start))];
    this.#installed.set(start, all);
    return all;
  }
}
