import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const FILES = ["bundle.json", "bundle.js", "bundle.js.map", "styles.css"] as const;
export type BundleFile = (typeof FILES)[number];

const isFolder = (path: string) => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

/**
 * The files of the bundle in `folder` that a new one replaces, or null if the folder holds something else.
 * bundle.json is only believed about names that this bundler gives, so it cannot point at anything else.
 */
export function replaceableFiles(folder: string): string[] | null {
  if (!existsSync(folder)) return [];
  try {
    const names = readdirSync(folder);
    if (names.length === 0) return [];
    if (names.includes("assets") && !isFolder(join(folder, "assets"))) return null;
    const { version, script, source_map, assets } = JSON.parse(readFileSync(join(folder, "bundle.json"), "utf8")) as {
      version: number;
      script: { path: string };
      source_map: { path: string };
      assets: { file: { path: string } }[];
    };
    if (version !== 0 || script.path !== "bundle.js" || source_map.path !== "bundle.js.map") return null;
    return [...FILES, ...assets.map(({ file }) => file.path).filter((path) => /^assets\/[0-9a-f]{64}(\.[a-z0-9]+)?$/.test(path))];
  } catch {
    return null; // Not a folder, no bundle.json, or not one of ours.
  }
}

export function writeBundle({ files, copies }: { files: Record<BundleFile, Uint8Array>; copies: ReadonlyMap<string, string> }, folder: string): void {
  const old = replaceableFiles(folder);
  if (old === null) throw new Error(`${folder} holds something other than a bundle.`);
  // bundle.json goes last and comes back first, so that a run that stops halfway can be repeated.
  for (const path of old.toReversed()) rmSync(join(folder, path), { force: true });
  mkdirSync(join(folder, "assets"), { recursive: true });
  // Readers check every file against bundle.json, so they notice one that is missing.
  for (const name of FILES) writeFileSync(join(folder, name), files[name]);
  // Shares the data instead of duplicating it where the file system can.
  for (const [to, from] of copies) copyFileSync(from, join(folder, to), constants.COPYFILE_FICLONE);
}
