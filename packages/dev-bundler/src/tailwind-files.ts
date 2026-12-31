// The files in which Tailwind 4 looks for classes. The rules are recorded from the output of its command, version 4.3.5.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isImportableAsset, isInside, toPosix } from "./assets.ts";
import { realPath } from "./real-path.ts";

/** What Tailwind gives for `@source`, and for the text after `source(`. */
export interface Source {
  base: string;
  pattern: string;
  negated?: boolean;
}

/** Files that Tailwind never searches, also not if `@source` names them: styles, lists of packages and secrets. */
const NEVER = /(\.(css|scss|sass|less|styl|lock|log|pdf|wasm|zip)|^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|\.env(\..*)?|\.gitignore))$/i;
/** Whether the file can hold words. Pictures, fonts, sound and video cannot, but an .svg is text. */
const isText = (path: string) => /\.svg$/i.test(path) || !isImportableAsset(path);

/** Whether a segment of a pattern can stand for more than one name. */
const OPEN = /[*?[\]{}]/;

/** `exact` is false if the expression also fits names that the pattern does not. */
export function patternOf(glob: string): { fits: RegExp; exact: boolean } {
  let exact = true;
  let depth = 0;
  const parts = glob.match(/\*\*\/|\*+|\[[^\]]*\]|\{-?\w+\.\.[^}]*\}|\\.|[^]/g) ?? [];
  const text = parts.map((part) => {
    if (part === "**/") return "(?:.*/)?";
    if (part === "**") return ".*";
    if (part.startsWith("*")) return "[^/]*";
    if (part === "?") return "[^/]";
    if (part.length > 1 && /^[[{]/.test(part)) {
      exact = false;
      return "[^/]*";
    }
    if (part === "{") depth += 1;
    if (part === "{") return "(?:";
    if (part === "}" && depth > 0) {
      depth -= 1;
      return ")";
    }
    if (part === "," && depth > 0) return "|";
    return (part.length > 1 ? part[1]! : part).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  });
  if (depth > 0) return { fits: /[^]*/, exact: false };
  return { fits: new RegExp(`^${text.join("")}$`), exact };
}

/** The folder or file that a pattern starts at, and the rest of it. */
function split({ base, pattern }: Source): { start: string; glob: string } {
  const names = toPosix(pattern).split("/");
  const open = names.findIndex((name) => OPEN.test(name));
  // A name with such a sign can be a real one, as [id].tsx is.
  if (open === -1 || existsSync(resolve(base, pattern))) return { start: resolve(base, pattern), glob: "" };
  return { start: resolve(base, names.slice(0, open).join("/") || (pattern.startsWith("/") ? "/" : ".")), glob: names.slice(open).join("/") };
}

/**
 * What the .gitignore of the project leaves out by a plain name, a plain path or an ending. Tailwind follows all of that file and
 * of others in folders below. Here other lines are not followed, so more files are searched, never fewer.
 */
function ignoredBy(root: string): (path: string, isFolder: boolean) => boolean {
  const file = join(root, ".gitignore");
  const lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
  if (lines.some((line) => line.startsWith("!"))) return () => false;
  const names = new Map<string, boolean>();
  const endings: string[] = [];
  for (const line of lines) {
    const [, slash, name, folder] = /^(\/?)([\w.-]+(?:\/[\w.-]+)*)(\/?)\s*$/.exec(line) ?? [];
    // Without a slash before its end, it means every file or folder of this name.
    if (name !== undefined) {
      const key = slash === "" && !name.includes("/") ? name : join(root, name);
      names.set(key, folder !== "" && names.get(key) !== false);
    }
    const ending = /^\*(\.[\w.]+)\s*$/.exec(line)?.[1];
    if (ending !== undefined) endings.push(ending);
  }
  return (path, isFolder) => [path, basename(path)].some((name) => names.has(name) && (isFolder || names.get(name) === false)) || endings.some((ending) => path.endsWith(ending));
}

/** `root` is the project's folder, where Tailwind starts if the stylesheet names no other place. */
export function searchedFiles(root: string, start: Source | "none" | null, sources: readonly Source[], readable: readonly string[]): { files: string[]; outside: { source: Source; folder: string }[] } {
  const files = new Set<string>();
  const outside: { source: Source; folder: string }[] = [];
  const not = sources.filter(({ negated }) => negated).map((source) => {
    const { start, glob } = split(source);
    return { start, ...(glob === "" ? { fits: null, exact: true } : patternOf(glob)) };
  });
  const isLeftOut = (path: string) => not.some(({ start, fits, exact }) => exact && isInside(start, path) && (fits === null || fits.test(toPosix(path.slice(start.length + 1)))));

  const isPackages = (path: string) => /^(node_modules|\.git)$/.test(basename(path));
  const walk = (folder: string, isSkipped: (path: string, isFolder: boolean) => boolean, take: (path: string) => void, parents: readonly string[] = []) => {
    const real = realPath(folder);
    if (parents.includes(real) || !readable.some((one) => isInside(one, real))) return;
    for (const name of readdirSync(folder)) {
      const path = join(folder, name);
      const found = statSync(path, { throwIfNoEntry: false });
      if (found === undefined || isSkipped(path, found.isDirectory())) continue;
      if (found.isDirectory()) walk(path, isSkipped, take, [...parents, real]);
      else if (found.isFile()) take(path);
    }
  };
  const add = (path: string) => void (!NEVER.test(basename(path)) && !isLeftOut(path) && files.add(path));
  const search = (source: Source, isSkipped: (path: string, isFolder: boolean) => boolean, take = add) => {
    const { start, glob } = split(source);
    const found = statSync(start, { throwIfNoEntry: false });
    if (found === undefined) return;
    const real = realPath(start);
    if (!readable.some((one) => isInside(one, real))) return void outside.push({ source, folder: found.isDirectory() ? real : dirname(real) });
    if (!found.isDirectory()) return take(start);
    const fits = glob === "" ? null : patternOf(glob).fits;
    walk(start, isSkipped, (path) => (fits === null || fits.test(toPosix(path.slice(start.length + 1))) ? take(path) : undefined));
  };

  const named = sources.filter(({ negated }) => !negated);
  const wanted = named.map(split).map(({ start, glob }) => ({ start, fits: glob === "" || glob.includes("**") ? null : patternOf(glob).fits }));
  const isWanted = (path: string) => wanted.some(({ start, fits }) => isInside(path, start) || (fits !== null && isInside(start, path) && fits.test(toPosix(path.slice(start.length + 1)))));
  // A line that names something in a folder that is left out brings the whole folder back.
  const back = named.flatMap((source) => (/(^|\/)(node_modules|\.git)(\/|$)/.test(toPosix(source.pattern)) ? [split(source).start] : []));
  const skips = (isIgnored: (path: string, isFolder: boolean) => boolean) => (path: string, isFolder: boolean) => {
    if (!((isFolder && isPackages(path)) || isIgnored(path, isFolder)) || back.some((folder) => isInside(folder, path))) return false;
    if (!isWanted(path)) return true;
    back.push(path);
    return false;
  };
  if (start !== "none") {
    const isIgnored = ignoredBy(root);
    const from = start ?? { base: root, pattern: "." };
    // So does a start in such a folder.
    back.push(...[split(from).start].filter((path) => [path, dirname(path)].some((one) => one !== root && isIgnored(one, true))));
    search(from, skips(isIgnored), (path) => (isText(path) ? add(path) : undefined));
  }
  for (const source of named) search(source, skips(() => false));
  return { files: [...files], outside };
}
