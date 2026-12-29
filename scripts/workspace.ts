// Shared by the workspace scripts: which TypeScript packages exist, and the rules each must meet.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Folders under packages/ that hold a package.json, in name order. */
export function packageFolders(root: string): string[] {
  const packages = join(root, "packages");
  if (!existsSync(packages)) return [];
  return readdirSync(packages)
    .filter((name) => existsSync(join(packages, name, "package.json")))
    .sort()
    .map((name) => join("packages", name));
}

const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
// Peer dependencies are left out: a range is the correct form there.
const PINNED_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"];

/** Lists every rule the package in `folder` breaks. An empty list means it is fine. */
export function workspaceProblems(root: string, folder: string): string[] {
  const problems: string[] = [];
  const manifestPath = join(folder, "package.json");
  const manifest = JSON.parse(readFileSync(join(root, manifestPath), "utf8")) as Record<string, unknown>;
  for (const field of PINNED_FIELDS) {
    for (const [name, version] of Object.entries((manifest[field] ?? {}) as Record<string, string>)) {
      if (!EXACT_VERSION.test(version)) {
        problems.push(`${manifestPath}: ${field}.${name} is "${version}". Pin an exact version such as "1.2.3".`);
      }
    }
  }
  const tsconfigPath = join(folder, "tsconfig.json");
  if (!existsSync(join(root, tsconfigPath))) {
    problems.push(`${tsconfigPath}: missing. Add one that extends tsconfig.base.json.`);
  }
  return problems;
}
