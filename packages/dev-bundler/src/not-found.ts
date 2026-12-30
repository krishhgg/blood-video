// Why a package was not found, and what to do about it.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { toPosix } from "./assets.ts";
import { CODES, type Diagnostic } from "./diagnostics.ts";
import { realPath } from "./real-path.ts";

export const packageName = (specifier: string) => specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");

/** The folder of an installed package, as code in `from` sees it. */
function installed(name: string, from: string): string | null {
  for (let folder = from; ; folder = dirname(folder)) {
    const found = join(folder, "node_modules", name);
    if (existsSync(join(found, "package.json"))) return realPath(found);
    if (folder === dirname(folder)) return null;
  }
}

/** Every file that a value in package.json names, except types. Patterns with a `*` name no single file. */
function filesIn(value: unknown): string[] {
  if (typeof value === "string") return value.includes("*") ? [] : [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => (key.startsWith("types") ? [] : filesIn(inner)));
}

/** The files that package.json names for this import. */
function targets(manifest: Record<string, unknown>, subpath: string): string[] {
  const { exports, main, module } = manifest;
  if (exports === undefined || exports === null) return subpath === "." ? filesIn([module, main]) : [subpath];
  const bySubpath = typeof exports === "object" && Object.keys(exports).some((key) => key.startsWith("."));
  return filesIn(bySubpath ? (exports as Record<string, unknown>)[subpath] : subpath === "." ? exports : undefined);
}

/** Says more about a package that is installed and still was not found. All other diagnostics stay as they are. */
export function explainMissing(root: string, diagnostic: Diagnostic): Diagnostic {
  const { code, feature, source } = diagnostic;
  if (code !== CODES.notFound || source === null || /^[./#]/.test(feature)) return diagnostic;
  const name = packageName(feature);
  const folder = installed(name, dirname(resolve(root, source.file)));
  if (folder === null) return diagnostic;
  const path = join(folder, "package.json");
  const shown = toPosix(relative(root, path));
  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return { ...diagnostic, message: "this package is installed, but its package.json cannot be read", fix: `Correct ${shown}.` };
  }
  const gone = targets(manifest, `.${feature.slice(name.length)}`).find((file) => !existsSync(join(folder, file)));
  if (gone === undefined) {
    return { ...diagnostic, message: "this package is installed, but it does not offer this import", fix: `See "exports" and "main" in ${shown} for what it offers.` };
  }
  const own = !toPosix(folder).includes("/node_modules/");
  return {
    ...diagnostic,
    message: `this package is installed, but its file ${gone} does not exist`,
    fix: own ? `Build ${name} first, or correct the path in ${shown}.` : `Install ${name} again. If the file is still missing, use another version.`,
  };
}
