// React 19 gives its elements another mark than React 18 and older. A react-is of those versions looks for the old mark, so
// it says of every element that it is none, without an error. Many packages choose the version that they get themselves.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Metafile } from "esbuild";
import { byText, toPosix } from "./assets.ts";
import { type Diagnostic, problem } from "./diagnostics.ts";

interface Installed {
  folder: string;
  name: unknown;
  version: unknown;
}

/**
 * hoist-non-react-statics 3.3.2 copies the same with every react-is from 16.7.0 to 18.3.1 as with 19.3.1. Compared on React
 * 19.3.1, for all pairs of a class, a function, memo, forwardRef and memo(forwardRef()). Its older versions do not all pass.
 */
const isUnharmed = (user: Installed | null, reactIs: string) =>
  user?.name === "hoist-non-react-statics" && user.version === "3.3.2" && /^(16\.([7-9]|1[0-3])|17\.0|18\.[0-3])\.\d+$/.test(reactIs);

/** One warning for the whole project, if an older react-is is in the output. */
export function oldReactIs(root: string, inputs: Metafile["inputs"], sizes: ReadonlyMap<string, number>): Diagnostic[] {
  const known = new Map<string, Installed>();
  const packageOf = (input: string): Installed | null => {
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
  const oldVersion = (input: string): string | null => {
    const found = packageOf(input);
    if (found?.name !== "react-is" || typeof found.version !== "string") return null;
    // A version 0 is a trial version of any age.
    return /^(1[0-8]|[1-9])\./.test(found.version) ? found.version : null;
  };

  const versions = new Set<string>();
  const users = new Set<string>();
  for (const input of Object.keys(inputs)) {
    for (const { path } of inputs[input]?.imports ?? []) {
      const version = (sizes.get(path) ?? 0) > 0 && (sizes.get(input) ?? 0) > 0 ? oldVersion(path) : null;
      const user = version === null ? null : packageOf(input);
      // Its files also load each other.
      if (version === null || user?.name === "react-is" || isUnharmed(user, version)) continue;
      versions.add(version);
      users.add(user === null ? "this project" : typeof user.name === "string" ? user.name : user.folder.slice(user.folder.lastIndexOf("/node_modules/") + "/node_modules/".length));
    }
  }
  if (versions.size === 0) return [];
  const list = (all: Iterable<string>) => [...all].sort(byText).join(", ");
  return [
    {
      ...problem(
        "oldReactIs",
        `react-is ${list(versions)}`,
        `used by ${list(users)}. Versions before 19 take no element of React 19 for an element, so what depends on it can be missing or look different, such as the colours of a chart`,
        'Let package.json override react-is with version 19 and install again: "overrides" for npm, pnpm and Bun, "resolutions" for Yarn. If the project lists react-is itself, change the version there too.',
        null,
      ),
      severity: "warning",
    },
  ];
}
