// React 19 gives its elements another mark than React 18 and older. A react-is of those versions looks for the old mark, so
// it says of every element that it is none, without an error. Many packages choose the version that they get themselves.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Metafile } from "esbuild";
import { byText, toPosix } from "./assets.ts";
import { type Diagnostic, problem } from "./diagnostics.ts";
import { isPackageName, isPlainVersion } from "./not-found.ts";

export interface Installed {
  folder: string;
  name: unknown;
  version: unknown;
}

/**
 * hoist-non-react-statics 3.3.2 copies the same with each of these versions of react-is as with 19.3.1. Compared on React
 * 19.3.1, for all pairs of a class, a function, memo, forwardRef and memo(forwardRef()). Its older versions do not all pass.
 */
const COMPARED = new Set(
  "16.7.0 16.8.0 16.8.1 16.8.2 16.8.3 16.8.4 16.8.5 16.8.6 16.9.0 16.10.0 16.10.1 16.10.2 16.11.0 16.12.0 16.13.0 16.13.1 17.0.0 17.0.1 17.0.2 18.0.0 18.1.0 18.2.0 18.3.0 18.3.1".split(" "),
);
const isUnharmed = (user: Installed | null, reactIs: string) => user?.name === "hoist-non-react-statics" && user.version === "3.3.2" && COMPARED.has(reactIs);

/** The installed package that an input of the bundle belongs to, or null for the project's own files. */
export function packagesIn(root: string): (input: string) => Installed | null {
  const known = new Map<string, Installed>();
  return (input) => {
    const folder = /^.*\/node_modules\/(@[^/]+\/)?[^/]+(?=\/)/.exec(toPosix(resolve(root, input)))?.[0];
    if (folder === undefined || /^[\w-]+:|^\(/.test(input)) return null;
    let found = known.get(folder);
    if (found === undefined) {
      let manifest: { name?: unknown; version?: unknown } = {};
      try {
        manifest = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) ?? {};
      } catch {
        // Missing, or not JSON. Then nobody knows its version.
      }
      found = { folder, name: manifest.name, version: manifest.version };
      known.set(folder, found);
    }
    return found;
  };
}

/** One warning for the whole project, if an older react-is is in the output. */
export function oldReactIs(root: string, inputs: Metafile["inputs"], sizes: ReadonlyMap<string, number>): Diagnostic[] {
  const packageOf = packagesIn(root);
  const oldVersion = (input: string): string | null => {
    const found = packageOf(input);
    if (found?.name !== "react-is" || typeof found.version !== "string") return null;
    // A version 0 is a trial version of any age.
    return /^(1[0-8]|[1-9])\./.test(found.version) ? found.version : null;
  };

  const versions = new Set<string>();
  const importers = new Set<string>();
  for (const input of Object.keys(inputs)) {
    // An import says that the file is there, not that the bundle still has the code that needed it.
    for (const { path } of inputs[input]?.imports ?? []) {
      const version = (sizes.get(path) ?? 0) > 0 && (sizes.get(input) ?? 0) > 0 ? oldVersion(path) : null;
      const importer = version === null ? null : packageOf(input);
      // Its files also load each other.
      if (version === null || importer?.name === "react-is" || isUnharmed(importer, version)) continue;
      const [major = ""] = version.split(".");
      versions.add(isPlainVersion(version) ? version : major);
      importers.add(importer === null ? "this project" : isPackageName(importer.name) ? importer.name : importer.folder.slice(importer.folder.lastIndexOf("/node_modules/") + "/node_modules/".length));
    }
  }
  if (versions.size === 0) return [];
  const list = (all: Iterable<string>) => [...all].sort(byText).join(", ");
  return [
    {
      ...problem(
        "oldReactIs",
        `react-is ${list(versions)}`,
        `imported in the bundle by files of ${list(importers)}. Versions before 19 take no element of React 19 for an element, so what depends on it can be missing or look different, such as the colours of a chart`,
        'Let package.json override react-is with version 19 and install again: "overrides" for npm, pnpm and Bun, "resolutions" for Yarn. If the project lists react-is itself, change the version there too.',
        null,
      ),
      severity: "warning",
    },
  ];
}
