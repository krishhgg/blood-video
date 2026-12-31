import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export const REPO = resolve(import.meta.dirname, "../../..");
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function save(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === "string" || Buffer.isBuffer(content) ? content : toJson(content));
}

const CLAIM = ".in-use";
const releases = new Map(); // For each folder that this process has claimed, what to do when it ends.
/** Runs `make`, which creates something. Returns false if that is already there. */
function creates(make) {
  try {
    make();
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
}

/**
 * Takes the folder that a script may fill, before anything starts. Of several scripts at the same time only one gets it. A given
 * folder must be new or empty, because nothing that is there is ever deleted. Without one it is a new one: `usual`, or `usual-2`,
 * `usual-3` and so on if that is taken. Call `finishFolder` or `saveHashList` when all files are there.
 */
export function outputFolder(given, usual) {
  let dir = resolve(given ?? usual);
  mkdirSync(dirname(dir), { recursive: true });
  for (let n = 2; !creates(() => mkdirSync(dir)); n++) {
    if (given === undefined) {
      dir = resolve(`${usual}-${n}`);
      continue;
    }
    if (!statSync(dir).isDirectory() || readdirSync(dir).length > 0) throw new Error(inUse(dir));
    break;
  }
  // Also in a new folder: until the first file is there, another script could take it for an empty one.
  if (!creates(() => writeFileSync(join(dir, CLAIM), "", { flag: "wx" }))) {
    if (given === undefined) return outputFolder(given, usual);
    throw new Error(inUse(dir));
  }
  const release = () => finishFolder(dir);
  releases.set(dir, release);
  process.once("exit", release);
  // Another script may have filled it and gone since we looked.
  if (readdirSync(dir).length > 1) {
    finishFolder(dir);
    throw new Error(inUse(dir));
  }
  return dir;
}
const inUse = (dir) => `${dir} already exists and is not an empty folder, or another script is using it. Choose a new one, or leave out --out`;

/** Releases a folder that this process has claimed, once. After that, a mark there belongs to another script. */
export function finishFolder(dir) {
  const release = releases.get(dir);
  if (!release) return;
  releases.delete(dir);
  process.off("exit", release);
  rmSync(join(dir, CLAIM), { force: true });
}

/** Writes SHA256SUMS for a claimed folder and only then releases it. Returns how many files the list has. */
export function saveHashList(dir) {
  const files = listFiles(dir).filter((file) => file !== CLAIM);
  save(join(dir, "SHA256SUMS"), hashList(dir, files));
  finishFolder(dir);
  return files.length;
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
