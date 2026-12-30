// Why a package was not found, and what to do about it. An install is only advised for what the project's own package.json
// lists. Any other name may be a mistake, an alias or a folder of someone else, and npm may have a package of a stranger under it.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { isInside, toPosix } from "./assets.ts";
import { CODES, type Diagnostic } from "./diagnostics.ts";
import { realPath } from "./real-path.ts";

type Manifest = Record<string, unknown>;

const packageName = (specifier: string) => specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");
const isObject = (value: unknown): value is Manifest => typeof value === "object" && value !== null && !Array.isArray(value);
const above = (folder: string): string[] => [folder, ...(folder === dirname(folder) ? [] : above(dirname(folder)))];

function manifestIn(folder: string): Manifest | null {
  try {
    const found: unknown = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    return isObject(found) ? found : null;
  } catch {
    return null;
  }
}

/** The folder of an installed package, as code in `from` sees it. */
function installed(name: string, from: string): string | null {
  const found = above(from).map((folder) => join(folder, "node_modules", name)).find((folder) => existsSync(join(folder, "package.json")));
  return found === undefined ? null : realPath(found);
}

/** The patterns that name the packages of a workspace. pnpm has them in a file of its own. */
function workspacePatterns(folder: string): string[] {
  const workspaces = manifestIn(folder)?.["workspaces"];
  const listed: unknown = isObject(workspaces) ? workspaces["packages"] : workspaces;
  let pnpm = "";
  try {
    pnpm = readFileSync(join(folder, "pnpm-workspace.yaml"), "utf8");
  } catch {
    // Not there, or not readable. Then nobody knows of a workspace here.
  }
  // Only the plain list that pnpm documents: `packages:` and lines that start with a dash.
  const lines = /^packages:[^\S\n]*\n((?:[^\S\n]*(?:-.*|#.*)?\n?)*)/m.exec(pnpm)?.[1] ?? "";
  const fromPnpm = [...lines.matchAll(/^\s*-\s*(?:"([^"]*)"|'([^']*)'|([^#\s]+))/gm)].map((found) => found[1] ?? found[2] ?? found[3] ?? "");
  return [...(Array.isArray(listed) ? listed.filter((one) => typeof one === "string") : []), ...fromPnpm];
}

function foldersIn(folder: string): string[] {
  try {
    return readdirSync(folder, { withFileTypes: true }).filter((one) => one.isDirectory() && one.name !== "node_modules" && !one.name.startsWith(".")).map((one) => join(folder, one.name));
  } catch {
    return []; // Not there.
  }
}

/** The folders that a pattern such as `packages/*` or `apps/**` names. */
function matching(folder: string, parts: readonly string[]): string[] {
  const [part, ...rest] = parts;
  if (part === undefined) return [folder];
  if (part === "" || part === ".") return matching(folder, rest);
  if (part === "**") return [...matching(folder, rest), ...foldersIn(folder).flatMap((one) => matching(one, parts))];
  if (!part.includes("*")) return matching(join(folder, part), rest);
  const pattern = new RegExp(`^${part.split("*").map((text) => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
  return foldersIn(folder).filter((one) => pattern.test(toPosix(relative(folder, one)))).flatMap((one) => matching(one, rest));
}

/** The folder of a package with this name in the workspace around `from`. */
function inWorkspace(name: string, from: string): string | null {
  for (const folder of above(from)) {
    const patterns = workspacePatterns(folder).filter((pattern) => !pattern.startsWith("!"));
    const found = patterns.flatMap((pattern) => matching(folder, pattern.split("/"))).find((one) => manifestIn(one)?.["name"] === name);
    if (found !== undefined) return found;
  }
  return null;
}

const inInstalled = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)$/;

// A value from a package.json can be an address with a password or a token in it, and a message ends up in logs. So a message
// names the file and the field, and shows only values of these forms.
const PART = /(?:\d{1,9}|[x*])/.source;
const VERSION = `(?:[~^=]|[<>]=?)? ?v?${PART}(?:\\.${PART}){0,2}(?:-[a-z]{1,10}(?:\\.\\d{1,9})*)?`;
const RANGE = `${VERSION}(?:(?: | - | ?\\|\\| ?)${VERSION})*`;
const PLAIN_VERSION = new RegExp(`^(?:(?:workspace:|npm:(?:@[\\w.-]+/)?[\\w.-]+@)?${RANGE}|workspace:[~^])$`);
/** A relative path without a sign that an address or a password would have. */
export const isPlainPath = (path: string): boolean => /^(?:[\w.-]+\/)*[\w.-]+$/.test(path);

export const isPackageName = (value: unknown): value is string => typeof value === "string" && /^(@[\w.~-]+\/)?[\w.~-]+$/.test(value);
export const isPlainVersion = (value: unknown): value is string => typeof value === "string" && value.length <= 100 && PLAIN_VERSION.test(value);

/** Where the nearest package.json lists the package, for an import in `from`. Above the root, only that of a workspace or of an installed package counts. */
function listedIn(name: string, from: string, root: string): { folder: string; key: string; value: unknown } | null {
  for (const folder of above(from)) {
    if (!isInside(root, folder) && !inInstalled.test(toPosix(folder)) && workspacePatterns(folder).length === 0) continue;
    for (const key of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      const list = manifestIn(folder)?.[key];
      if (isObject(list) && Object.hasOwn(list, name)) return { folder, key, value: list[name] };
    }
  }
  return null;
}

/** Every file that a value in package.json names, except types. Patterns with a `*` name no single file. */
function filesIn(value: unknown): string[] {
  if (typeof value === "string") return value.includes("*") ? [] : [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => (key.startsWith("types") ? [] : filesIn(inner)));
}

/** The files that package.json names for this import, under any condition, and the field that does. Without "exports", an import can name a file itself. */
function targets(manifest: Manifest, subpath: string): { file: string; field: string | null }[] {
  const { exports, main, module } = manifest;
  const named = (field: string, value: unknown) => filesIn(value).map((file) => ({ file, field }));
  if (exports === undefined || exports === null) return subpath === "." ? [...named("module", module), ...named("main", main)] : [{ file: subpath, field: null }];
  const bySubpath = typeof exports === "object" && Object.keys(exports).some((key) => key.startsWith("."));
  return named("exports", bySubpath ? (exports as Manifest)[subpath] : subpath === "." ? exports : undefined);
}

function explainInstalled(diagnostic: Diagnostic, name: string, folder: string, root: string): Diagnostic {
  const shown = toPosix(relative(root, join(folder, "package.json")));
  const manifest = manifestIn(folder);
  if (manifest === null) return { ...diagnostic, message: "this package is installed, but its package.json cannot be read", fix: `Correct ${shown}.` };
  const named = [...new Map(targets(manifest, `.${diagnostic.feature.slice(name.length)}`).map((one) => [one.file, one])).values()];
  const gone = named.filter(({ file }) => !existsSync(join(folder, file)));
  const [first] = gone;
  if (first === undefined) {
    return { ...diagnostic, message: "this package is installed, but it does not offer this import", fix: `See "exports" and "main" in ${shown} for what it offers.` };
  }
  const own = !toPosix(folder).includes("/node_modules/");
  const { file, field } = first;
  const missing = field === null || isPlainPath(file) ? `its file ${file}` : `the file that "${field}" in ${shown} names`;
  return {
    ...diagnostic,
    // With more than one file, only esbuild knows which of them it wanted.
    message: named.length === 1 ? `this package is installed, but ${missing} does not exist` : `this package is installed, but not all files that its package.json names for this import exist`,
    fix: own ? `Build ${name} first, or correct the path in ${shown}.` : `Install ${name} again. If the file is still missing, use another version.`,
  };
}

/** Says more about a package or a "#name" that was not found. All other diagnostics stay as they are. */
export function explainMissing(root: string, diagnostic: Diagnostic): Diagnostic {
  const { code, feature, source } = diagnostic;
  if (code !== CODES.notFound || source === null || /^[./]/.test(feature)) return diagnostic;
  const from = dirname(resolve(root, source.file));
  const shown = (folder: string) => toPosix(relative(root, join(folder, "package.json")));
  if (feature.startsWith("#")) {
    const nearest = above(from).find((folder) => existsSync(join(folder, "package.json")));
    return { ...diagnostic, fix: `A name with # is one of the package itself. Check "imports" in ${nearest === undefined ? "package.json" : shown(nearest)} and that the file exists.` };
  }
  const name = packageName(feature);
  const folder = installed(name, from);
  if (folder !== null) return explainInstalled(diagnostic, name, folder, root);
  const linkable = inWorkspace(name, from);
  if (linkable !== null) {
    return { ...diagnostic, message: `this package of the workspace is not linked. It is in ${toPosix(relative(root, linkable)) || "the project root"}`, fix: `List ${name} in the package.json of the package that imports it, as a package of the workspace, and install the workspace again.` };
  }
  const listed = listedIn(name, from, root);
  if (listed === null) return diagnostic;
  const inPackage = inInstalled.exec(toPosix(listed.folder))?.[1];
  const value = isPlainVersion(listed.value) ? `: ${JSON.stringify(listed.value)}` : ". It is not a plain version, and is not shown here because it could hold a password";
  return {
    ...diagnostic,
    message: `this package is in ${shown(listed.folder)}, but it is not installed`,
    fix: inPackage === undefined ? "Install the dependencies of this project." : `${inPackage} asks for it. Look at how it does: "${listed.key}" in ${shown(listed.folder)} has ${JSON.stringify(name)}${value}.`,
  };
}
