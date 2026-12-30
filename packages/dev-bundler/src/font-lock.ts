// The font lock file, version 0: docs/contracts/font-lock.md.
import { lstatSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { hashFile, isInside } from "./assets.ts";
import { type Diagnostic, problem } from "./diagnostics.ts";
import { realPath } from "./real-path.ts";

export const FONT_LOCK = "blood-video.fonts.json";

export interface LockedFile {
  /** Relative to the project root, with forward slashes. */
  path: string;
  bytes: number;
  sha256: string;
}

export interface LockedFont extends LockedFile {
  style: "normal" | "italic";
  weight: number;
  subset: string;
  unicode_range: string;
  source: string | null;
}

/** Everything that the family has, also what the project has no files for. */
export interface Available {
  /** The weights of each style. */
  styles: Partial<Record<"normal" | "italic", number[]>>;
  subsets: string[];
}

export interface LockedFamily {
  family: string;
  available?: Available;
  license: LockedFile;
  /** In the order in which they count: a later file wins. */
  files: LockedFont[];
}

type Problems = (where: string, message: string) => void;
type Check = (value: unknown, where: string, wrong: Problems) => void;

const text = (pattern: RegExp, rule: string): Check => (value, where, wrong) => {
  if (typeof value !== "string" || !pattern.test(value)) wrong(where, `must be ${rule}`);
};

const wholeNumber = (first: number, last: number, rule: string): Check => (value, where, wrong) => {
  if (!Number.isInteger(value) || (value as number) < first || (value as number) > last) wrong(where, `must be ${rule}`);
};

/** An object with exactly these keys, and maybe some of the others. */
const object = (keys: Record<string, Check>, others: Record<string, Check> = {}): Check => (value, where, wrong) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return wrong(where, "must be an object");
  for (const key of Object.keys(value)) if (!Object.hasOwn(keys, key) && !Object.hasOwn(others, key)) wrong(`${where}.${key}`, "is not known");
  for (const [key, check] of Object.entries(keys)) {
    if (Object.hasOwn(value, key)) check((value as Record<string, unknown>)[key], `${where}.${key}`, wrong);
    else wrong(`${where}.${key}`, "is missing");
  }
  for (const [key, check] of Object.entries(others)) if (Object.hasOwn(value, key)) check((value as Record<string, unknown>)[key], `${where}.${key}`, wrong);
};

const list = (item: Check): Check => (value, where, wrong) => {
  if (!Array.isArray(value)) return wrong(where, "must be a list");
  if (value.length === 0) wrong(where, "must not be empty");
  for (const [index, one] of value.entries()) item(one, `${where}[${index}]`, wrong);
};

const LAST_CHARACTER = 0x10ffff;
const unicodeRange: Check = (value, where, wrong) => {
  const parts = typeof value === "string" ? value.split(/, ?/) : [];
  const isRange = (part: string) => {
    const [, first, last] = /^U\+([0-9a-f]{1,6})(?:-([0-9a-f]{1,6}))?$/i.exec(part) ?? [];
    if (first === undefined) return false;
    const [from, to] = [parseInt(first, 16), parseInt(last ?? first, 16)];
    return from <= to && to <= LAST_CHARACTER;
  };
  if (parts.length === 0 || !parts.every(isRange)) wrong(where, 'must be ranges such as "U+0000-00FF, U+20AC"');
};

const FILE = {
  // The rules of docs/contracts/bundle.md for a path.
  path: text(/^(?!\.{0,2}(\/|$))(?!.*\/\.{0,2}(\/|$))[^:\\\0-\x1f\x7f-\x9f]+$/, 'a path below the lock file, with "/" and without "..", ":" and "\\"'),
  bytes: wholeNumber(0, Number.MAX_SAFE_INTEGER, "a whole number"),
  sha256: text(/^[0-9a-f]{64}$/, "64 lowercase hexadecimal digits"),
};

const WEIGHT = wholeNumber(1, 1000, "a whole number from 1 to 1000");
const SUBSET = text(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'a name such as "latin-ext"');

const LOCK = object({
  version: wholeNumber(0, 0, "0. Another version needs another Blood Video"),
  families: list(
    object({
      family: text(/^[A-Za-z0-9]+( [A-Za-z0-9]+)*$/, "words of ASCII letters and digits, with one space between them"),
      license: object(FILE),
      files: list(
        object({
          style: text(/^(normal|italic)$/, '"normal" or "italic"'),
          weight: WEIGHT,
          subset: SUBSET,
          unicode_range: unicodeRange,
          ...FILE,
          source: (value, where, wrong) => {
            if (value !== null && !(typeof value === "string" && value.startsWith("https://") && URL.canParse(value))) wrong(where, 'must be an "https:" address or null');
          },
        }),
      ),
    }, {
      available: object({ styles: object({}, { normal: list(WEIGHT), italic: list(WEIGHT) }), subsets: list(SUBSET) }),
    }),
  ),
});

/** Where the same thing is there twice. Ranges are compared as they are written. */
function repeated(families: readonly LockedFamily[], wrong: Problems): void {
  const names = new Map<string, string>();
  for (const [index, { family, files, available }] of families.entries()) {
    const at = `families[${index}]`;
    const name = family.replaceAll(" ", "").toLowerCase();
    const known = names.get(name);
    if (known !== undefined) wrong(`${at}.family`, known === family ? `"${family}" is there twice` : `"${family}" and "${known}" are too much alike`);
    names.set(name, family);
    const fonts = new Set<string>();
    for (const [number, { style, weight, subset, unicode_range }] of files.entries()) {
      const key = `${style} ${weight} ${subset} ${unicode_range}`;
      if (fonts.has(key)) wrong(`${at}.files[${number}]`, "has the same style, weight, subset and unicode_range as one before it");
      fonts.add(key);
      if (available === undefined) continue;
      if (available.styles[style]?.includes(weight) !== true) wrong(`${at}.files[${number}]`, `has the weight ${weight} in style ${style}, which "available" does not name`);
      if (!available.subsets.includes(subset)) wrong(`${at}.files[${number}]`, `has the subset ${subset}, which "available" does not name`);
    }
  }
}

/** What the system says, without the message of Node, which has the full path in it. Any other error is a fault of ours. */
function systemCode(error: unknown): string {
  const code = error instanceof Error && "syscall" in error ? (error as NodeJS.ErrnoException).code : undefined;
  if (code === undefined) throw error;
  return code;
}

function fileProblem(root: string, { path, bytes, sha256 }: LockedFile): Diagnostic | null {
  const wrong = (message: string, fix: string) => problem("lockedFile", path, `${message} (listed in ${FONT_LOCK})`, fix);
  const file = join(root, path);
  let found: { size: number; sha256: string };
  try {
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return wrong("this file is missing", "Put it back from where the project is stored, such as its Git repository.");
    if (!isInside(root, realPath(file))) return wrong("this is a link to a file outside the project", "Put the file itself into the project.");
    found = hashFile(file);
  } catch (error) {
    return wrong(`this file cannot be read (${systemCode(error)})`, "Check the file, its permissions, and any links on the way to it.");
  }
  if (found.size === bytes && found.sha256 === sha256) return null;
  const difference = found.size === bytes ? `the SHA-256 is ${found.sha256}, not ${sha256}` : `it has ${found.size} bytes, not ${bytes}`;
  return wrong(`this file has changed: ${difference}`, `Put the old file back. If the new one is right, write its size and SHA-256 into ${FONT_LOCK}.`);
}

/** Without the rest of the message of Node, which quotes the file. An address in it could hold a password. */
function notJson({ message }: SyntaxError): string {
  const at = /\bat position \d+/.exec(message)?.[0];
  return at === undefined ? "is not JSON" : `is not JSON ${at}`;
}

/** Reads the lock file of a project and checks every file in it. No lock file means no fonts. */
export function readFontLock(projectRoot: string): { families: LockedFamily[]; problems: Diagnostic[] } {
  const root = realPath(projectRoot);
  const problems: Diagnostic[] = [];
  const wrong = (where: string, message: string) =>
    void problems.push(problem("fontLock", where === "" ? FONT_LOCK : `${FONT_LOCK}: ${where}`, message, "The format is in docs/contracts/font-lock.md."));
  const failed = () => ({ families: [], problems });

  const path = join(root, FONT_LOCK);
  let contents: Buffer;
  try {
    // The link itself, because one that leads nowhere is a mistake and not a project without fonts.
    if (lstatSync(path, { throwIfNoEntry: false }) === undefined) return failed();
    const target = statSync(path, { throwIfNoEntry: false });
    if (!target?.isFile()) {
      wrong("", target === undefined ? "is a link to a file that is not there" : "must be a file");
      return failed();
    }
    contents = readFileSync(path);
  } catch (error) {
    wrong("", `cannot be read (${systemCode(error)})`);
    return failed();
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(contents));
  } catch (error) {
    wrong("", error instanceof SyntaxError ? notJson(error) : "is not UTF-8");
    return failed();
  }
  // Paths start at the top of the file, such as "families[0].family".
  LOCK(value, "", (where, message) => wrong(where.replace(/^\./, ""), message));
  if (problems.length > 0) return failed();
  const { families } = value as { families: LockedFamily[] };
  repeated(families, wrong);
  if (problems.length > 0) return failed();

  for (const { license, files } of families) {
    for (const file of [license, ...files]) {
      const found = fileProblem(root, file);
      if (found !== null) problems.push(found);
    }
  }
  return problems.length > 0 ? failed() : { families, problems };
}

/** The licence texts that are missing among the files of a bundle: a font may only be passed on together with its licence. */
export function missingLicenses(families: readonly LockedFamily[], bundled: Iterable<{ sha256: string }>): string[] {
  // By content, so it does not matter how a font got there: through loadFont(), an import, a url() or public/.
  const known = new Set(Array.from(bundled, ({ sha256 }) => sha256));
  const missing = families.filter(({ files }) => files.some(({ sha256 }) => known.has(sha256))).map(({ license }) => license).filter(({ sha256 }) => !known.has(sha256));
  return [...new Map(missing.map(({ sha256, path }) => [sha256, path])).values()];
}
