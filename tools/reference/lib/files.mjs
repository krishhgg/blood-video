import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export const REPO = resolve(import.meta.dirname, "../../..");
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function save(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === "string" || Buffer.isBuffer(content) ? content : toJson(content));
}

const isFree = (dir) => !existsSync(dir) || (statSync(dir).isDirectory() && readdirSync(dir).length === 0);

/**
 * The folder that a script may fill. A given one must be new or empty, because nothing that is there is ever deleted.
 * Without one it is `usual`, or `usual-2`, `usual-3` and so on if that is taken, so that a second run does not fail.
 */
export function outputFolder(given, usual) {
  if (given !== undefined) {
    const dir = resolve(given);
    if (!isFree(dir)) throw new Error(`${dir} already exists and is not an empty folder. Choose a new one, or leave out --out`);
    return dir;
  }
  for (let n = 1; ; n++) {
    const dir = resolve(n === 1 ? usual : `${usual}-${n}`);
    if (isFree(dir)) return dir;
  }
}

/** Pretty JSON, with lists of numbers and small flat objects kept on one line so that diffs stay readable. */
export function toJson(value) {
  const print = (v, indent) => {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    const isArray = Array.isArray(v);
    const entries = isArray ? v.map((x) => [null, x]) : Object.entries(v).filter(([, x]) => x !== undefined);
    const flat = entries.every(([, x]) => x === null || typeof x !== "object");
    const parts = (inner) => entries.map(([k, x]) => (isArray ? "" : `${JSON.stringify(k)}: `) + print(x, inner));
    const [open, close] = isArray ? "[]" : "{}";
    if (entries.length === 0) return open + close;
    if (flat) {
      const line = `${open}${isArray ? "" : " "}${parts(indent).join(", ")}${isArray ? "" : " "}${close}`;
      if (line.length <= 160 || (isArray && !v.some((x) => typeof x === "string" && x.length > 20))) return line;
    }
    const inner = `${indent}  `;
    return `${open}\n${parts(inner).map((p) => inner + p).join(",\n")}\n${indent}${close}`;
  };
  return `${print(value, "")}\n`;
}

export const listFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .sort();

/** "hash  path" lines, the format that sha256sum -c reads. */
export const hashList = (dir, files) => files.map((f) => `${sha256(readFileSync(join(dir, f)))}  ${f}\n`).join("");

/** Lists every file that is missing on one side or has different bytes. */
export function differences(left, right, ignore = []) {
  const [a, b] = [left, right].map((dir) => new Set(listFiles(dir).filter((f) => !ignore.includes(f))));
  if (a.size === 0 || b.size === 0) throw new Error(`Nothing to compare in ${a.size === 0 ? left : right}`);
  return [...new Set([...a, ...b])].sort().flatMap((file) => {
    if (!a.has(file)) return [`${file}: only on the right`];
    if (!b.has(file)) return [`${file}: only on the left`];
    return readFileSync(join(left, file)).equals(readFileSync(join(right, file))) ? [] : [`${file}: different bytes`];
  });
}

/** Checks a folder against its own SHA256SUMS. Lists wrong hashes, and files that only one side has. */
export function hashListProblems(dir, mayBeMissing = () => false) {
  const listed = new Map();
  for (const line of readFileSync(join(dir, "SHA256SUMS"), "utf8").split("\n").slice(0, -1)) {
    const match = line.match(/^([0-9a-f]{64}) {2}(.+)$/);
    if (!match) return [`SHA256SUMS: cannot read the line "${line}"`];
    if (listed.has(match[2])) return [`SHA256SUMS: ${match[2]} is listed twice`];
    listed.set(match[2], match[1]);
  }
  const present = new Set(listFiles(dir).filter((file) => file !== "SHA256SUMS"));
  if (listed.size === 0) return ["SHA256SUMS: lists no files"];
  return [...new Set([...listed.keys(), ...present])].sort().flatMap((file) => {
    if (!present.has(file)) return mayBeMissing(file) ? [] : [`${file}: listed but missing`];
    if (!listed.has(file)) return [`${file}: not listed`];
    return sha256(readFileSync(join(dir, file))) === listed.get(file) ? [] : [`${file}: hash does not match`];
  });
}
