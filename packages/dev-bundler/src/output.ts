import { randomUUID } from "node:crypto";
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { toPosix } from "./assets.ts";

export type BundleFile = "bundle.json" | "bundle.js" | "bundle.js.map" | "styles.css" | "styles.css.map";

/** Whether `path` is missing, an empty folder, or a folder with exactly the files that its bundle.json lists. */
export function isReplaceable(path: string): boolean {
  const folder = resolve(path); // Without a final slash, which would follow a link.
  try {
    const found = lstatSync(folder, { throwIfNoEntry: false });
    if (found === undefined) return true;
    if (!found.isDirectory()) return false;
    if (readdirSync(folder).length === 0) return true;
    const { script, source_map, stylesheets, assets } = JSON.parse(readFileSync(join(folder, "bundle.json"), "utf8")) as Record<"script" | "source_map", { path: string }> & {
      stylesheets: Record<"file" | "source_map", { path: string }>[];
      assets: { file: { path: string } }[];
    };
    const files = new Set(["bundle.json", ...[script, source_map, ...stylesheets.flatMap(({ file, source_map }) => [file, source_map]), ...assets.map(({ file }) => file)].map((file) => file.path)]);
    const folders = new Set([...files].map((file) => dirname(file)));
    const entries = readdirSync(folder, { recursive: true, withFileTypes: true }).map((entry) => ({ entry, name: toPosix(relative(folder, join(entry.parentPath, entry.name))) }));
    // A link is neither a file nor a folder here.
    return entries.every(({ entry, name }) => (entry.isFile() ? files.has(name) : entry.isDirectory() && folders.has(name))) && entries.filter(({ entry }) => entry.isFile()).length === files.size;
  } catch {
    return false; // No bundle.json, not one of ours, or a path below a file.
  }
}

/** Writes a new folder beside `path` and then swaps the two, so nothing is written through an existing name. */
export function writeBundle({ files, copies }: { files: Record<BundleFile, Uint8Array>; copies: ReadonlyMap<string, string> }, path: string): void {
  const folder = resolve(path);
  const refuse = () => new Error(`${path} holds something other than a bundle.`);
  if (!isReplaceable(folder)) throw refuse();
  mkdirSync(dirname(folder), { recursive: true });
  const id = randomUUID();
  const next = `${folder}.new-${id}`;
  const old = `${folder}.old-${id}`;
  try {
    mkdirSync(next);
    for (const [name, contents] of Object.entries(files)) writeFileSync(join(next, name), contents);
    if (copies.size > 0) mkdirSync(join(next, "assets"));
    // Shares the data instead of duplicating it where the file system can.
    for (const [to, from] of copies) copyFileSync(from, join(next, to), constants.COPYFILE_FICLONE);
    if (existsSync(folder)) renameSync(folder, old);
    try {
      // It may have changed while the new one was written.
      if (!isReplaceable(old)) throw refuse();
      renameSync(next, folder);
    } catch (error) {
      if (existsSync(old)) renameSync(old, folder);
      throw error;
    }
  } finally {
    rmSync(next, { recursive: true, force: true });
  }
  rmSync(old, { recursive: true, force: true });
}
