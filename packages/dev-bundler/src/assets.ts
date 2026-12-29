import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readdirSync, readSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, sep } from "node:path";

export interface Asset {
  /** Relative to the project root, with forward slashes. */
  path: string;
  /** What the running code sees: the value of an import, or the result of staticFile(). */
  url: string;
  origin: "import" | "public";
  size: number;
  sha256: string;
}

const IMPORTABLE = new Set([
  ...[".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"],
  ...[".webm", ".mov", ".mp4", ".mp3", ".wav", ".aac", ".m4a"],
  ...[".woff", ".woff2", ".otf", ".ttf", ".eot"],
]);

export const isImportableAsset = (path: string) => IMPORTABLE.has(extname(path).toLowerCase());
export const toPosix = (path: string) => (sep === "/" ? path : path.split(sep).join("/"));
/** Whether `path` is `folder` or below it. */
export const isInside = (folder: string, path: string) => {
  const steps = toPosix(relative(folder, path));
  return steps !== ".." && !steps.startsWith("../") && !isAbsolute(steps);
};
export const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Reads in pieces, because a video in public/ can be larger than memory. */
function hashFile(path: string): { size: number; sha256: string } {
  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(1 << 20);
  const file = openSync(path, "r");
  let size = 0;
  try {
    for (;;) {
      const count = readSync(file, buffer);
      if (count === 0) return { size, sha256: hash.digest("hex") };
      hash.update(buffer.subarray(0, count));
      size += count;
    }
  } finally {
    closeSync(file);
  }
}

// Parentheses and quotes would end an unquoted CSS url().
const encodeSegment = (name: string) =>
  encodeURIComponent(name).replace(/[()'!*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Describes one file. An imported file that lies in public/ gets the same URL as staticFile() gives it. */
export function describeAsset(root: string, publicFolder: string, file: string): Asset {
  const isPublic = isInside(publicFolder, file);
  const { size, sha256 } = hashFile(file);
  return {
    path: toPosix(relative(root, file)),
    url: isPublic
      ? `/public/${toPosix(relative(publicFolder, file)).split("/").map(encodeSegment).join("/")}`
      : `/imported/${sha256.slice(0, 16)}/${encodeSegment(basename(file))}`,
    origin: isPublic ? "public" : "import",
    size,
    sha256,
  };
}

/** Every file below `folder`, and the real location of every folder read. Links are followed, except back into a folder that contains them. */
export function walk(folder: string, parents: readonly string[] = []): { files: string[]; folders: string[] } {
  const real = realpathSync(folder);
  if (parents.includes(real)) return { files: [], folders: [] };
  const found = { files: [] as string[], folders: [real] };
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) {
      const below = walk(path, [...parents, real]);
      found.files.push(...below.files);
      found.folders.push(...below.folders);
    } else {
      found.files.push(path);
    }
  }
  return found;
}

/** The real location of a path that may not exist yet. */
export const realLocation = (path: string): string => (existsSync(path) || path === dirname(path) ? realpathSync(path) : join(realLocation(dirname(path)), basename(path)));
