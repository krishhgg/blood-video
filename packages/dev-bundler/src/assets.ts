import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, sep } from "node:path";
import { realPath } from "./real-path.ts";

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
export function hashFile(path: string): { size: number; sha256: string } {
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

export interface PublicFiles {
  files: string[];
  /** The real location of every folder. */
  folders: string[];
  /** Links that lead nowhere, and things that are not files. */
  unreadable: string[];
  /** Folders that are links to a place that may not be read. */
  outside: string[];
}

/** Every file below `folder`. Links are followed, except out of the `readable` folders or back into a folder that contains them. */
export function walk(readable: readonly string[], folder: string, found: PublicFiles = { files: [], folders: [], unreadable: [], outside: [] }, parents: readonly string[] = []): PublicFiles {
  const real = realPath(folder);
  if (parents.includes(real)) return found;
  found.folders.push(real);
  if (!readable.some((one) => isInside(one, real))) {
    found.outside.push(folder);
    return found;
  }
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    const target = statSync(path, { throwIfNoEntry: false });
    if (target?.isDirectory()) walk(readable, path, found, [...parents, real]);
    else if (!target?.isFile()) found.unreadable.push(path);
    else found.files.push(path);
  }
  return found;
}

/** The real location of a path that may not exist yet. */
export const realLocation = (path: string): string => (existsSync(path) || path === dirname(path) ? realPath(path) : join(realLocation(dirname(path)), basename(path)));
