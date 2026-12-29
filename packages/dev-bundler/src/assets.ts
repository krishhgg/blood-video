import { createHash } from "node:crypto";
import { closeSync, openSync, readdirSync, readSync, realpathSync, statSync } from "node:fs";
import { basename, extname, join, relative, sep } from "node:path";

export interface Asset {
  /** Relative to the project root, with forward slashes. */
  path: string;
  /** What the running code sees: the value of an import, or the result of staticFile(). */
  url: string;
  origin: "import" | "public";
  size: number;
  sha256: string;
  mediaType: string;
}

const IMPORTABLE: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".m4a": "audio/mp4",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".otf": "font/otf",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject",
};

// Files in public/ are never parsed here, so more types are known than can be imported.
const MEDIA_TYPES: Record<string, string> = {
  ...IMPORTABLE,
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".mkv": "video/x-matroska",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".flac": "audio/flac",
  ".json": "application/json",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".srt": "application/x-subrip",
  ".vtt": "text/vtt",
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
};

export const isImportableAsset = (path: string) => extname(path).toLowerCase() in IMPORTABLE;
export const toPosix = (path: string) => (sep === "/" ? path : path.split(sep).join("/"));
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
  const inPublic = toPosix(relative(publicFolder, file));
  const isPublic = !inPublic.startsWith("../") && !inPublic.startsWith("/") && !/^[a-z]:/i.test(inPublic);
  const { size, sha256 } = hashFile(file);
  return {
    path: toPosix(relative(root, file)),
    url: isPublic
      ? `/public/${inPublic.split("/").map(encodeSegment).join("/")}`
      : `/imported/${sha256.slice(0, 16)}/${encodeSegment(basename(file))}`,
    origin: isPublic ? "public" : "import",
    size,
    sha256,
    mediaType: MEDIA_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
  };
}

/** Every file below `folder`. Links are followed, except back into a folder that contains them. */
export function filesBelow(folder: string, parents: readonly string[] = []): string[] {
  const real = realpathSync(folder);
  if (parents.includes(real)) return [];
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesBelow(path, [...parents, real]) : [path];
  });
}
