// Shared by the workspace scripts: which TypeScript packages exist, and the rules each must meet.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Files below `folder`, relative to `root` with forward slashes, in name order. */
export function filesBelow(root: string, folder: string): string[] {
  if (!existsSync(join(root, folder))) return [];
  return readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .filter((file) => !/(^|\/)node_modules\//.test(file))
    .sort();
}

/** Folders in packages/ that hold any file, in name order. */
export const packageFolders = (root: string): string[] => [
  ...new Set(filesBelow(root, "packages").flatMap((file) => (file.split("/").length > 2 ? [file.split("/", 2).join("/")] : []))),
];

const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
// Peer dependencies are left out: a range is the correct form there.
const PINNED_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "overrides"];

const readJson = (root: string, file: string) => JSON.parse(readFileSync(join(root, file), "utf8")) as Record<string, unknown>;

/** Every version below a field. Overrides can be nested, and "$name" there means the version pinned for that package. */
const versions = (value: unknown, path: string): [string, string][] =>
  typeof value === "string" ? [[path, value]] : Object.entries(value ?? {}).flatMap(([name, inner]) => versions(inner, `${path}.${name}`));

/** Lists every rule the package in `folder` breaks. An empty list means it is fine. */
export function workspaceProblems(root: string, folder: string): string[] {
  const manifestPath = join(folder, "package.json");
  if (!existsSync(join(root, manifestPath))) return [`${manifestPath}: missing.`];
  const problems: string[] = [];
  const manifest = readJson(root, manifestPath);
  for (const [name, version] of PINNED_FIELDS.flatMap((field) => versions(manifest[field], field))) {
    if (!EXACT_VERSION.test(version) && !(name.startsWith("overrides.") && version.startsWith("$"))) {
      problems.push(`${manifestPath}: ${name} is "${version}". Pin an exact version such as "1.2.3".`);
    }
  }
  if (manifest["type"] !== "module") problems.push(`${manifestPath}: add "type": "module".`);
  if (folder === ".") return problems;

  if ("test" in ((manifest["scripts"] ?? {}) as object)) {
    problems.push(`${manifestPath}: remove the "test" script. Nothing runs it. Put tests in ${folder}/test/ and use "npm test" in the root.`);
  }
  const main = join(folder, "tsconfig.json");
  if (!existsSync(join(root, main))) problems.push(`${main}: missing. Add one that extends ../../tsconfig.base.json.`);
  for (const [file, allowed] of [[main, ["../../tsconfig.base.json"]], [join(folder, "tsconfig.test.json"), ["../../tsconfig.base.json", "./tsconfig.json"]]] as const) {
    if (!existsSync(join(root, file))) continue;
    try {
      if (allowed.some((base) => base === readJson(root, file)["extends"])) continue;
      problems.push(`${file}: "extends" must be ${allowed.map((base) => `"${base}"`).join(" or ")}.`);
    } catch {
      problems.push(`${file}: must be plain JSON, without comments or trailing commas.`);
    }
  }
  return problems;
}

/** Projects in packages/<name>/test/fixtures/ are input for tests. They are neither checked nor run. */
export const isFixture = (file: string): boolean => /^packages\/[^/]+\/test\/fixtures\//.test(file);

/** Sorts test files into those Node can run and mistakes that would leave a test out without a word. */
export function findTests(root: string): { files: string[]; problems: string[] } {
  const folders = packageFolders(root);
  const all = [...filesBelow(root, "scripts"), ...filesBelow(root, "packages")].filter((file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) && !isFixture(file));
  const files = all.filter((file) => /^(scripts|packages\/[^/]+\/test)\/.*\.test\.ts$/.test(file));
  return {
    files,
    problems: [
      ...(files.length === 0 ? ["No tests found."] : []),
      ...all.filter((file) => !files.includes(file)).map((file) => `${file}: this test would not run. Tests are packages/<name>/test/**/*.test.ts. Node cannot run .tsx.`),
      ...folders.filter((folder) => !files.some((file) => file.startsWith(`${folder}/`))).map((folder) => `${folder}: no tests in ${folder}/test/.`),
    ],
  };
}
