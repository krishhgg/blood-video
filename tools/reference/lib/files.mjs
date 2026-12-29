import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export const REPO = resolve(import.meta.dirname, "../../..");
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function save(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === "string" || Buffer.isBuffer(content) ? content : toJson(content));
}

/** Pretty JSON, with small flat objects and arrays kept on one line so that diffs stay readable. */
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
      if (line.length <= 160) return line;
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
