// Finds third-party parts that no notice names. notices.test.ts runs it over the repository. It knows a part by its name
// or its copyright line, so it cannot see copied code that has neither.
import { posix } from "node:path";

export const NAME = "THIRD-PARTY-NOTICES.md";

/** Files that can hold third-party code or text. Others are only judged by their name. */
export const isText = (file: string): boolean => /\.(blood|[cm]?[jt]sx?|c|h|m|metal|css|html|py|sh|json|txt|md|svg)$|(^|\/)[A-Z-]+$/.test(file);

/** What a Python import is called in a notice. */
const PYTHON_NAMES: Record<string, string> = { PIL: "Pillow" };
const PYTHON_STANDARD = new Set("array base64 collections concurrent fractions hashlib html io json math os pathlib random re struct subprocess sys tempfile unicodedata zlib".split(" "));

/** The third-party parts that a file brings in, by the name or path that a notice must have in it. `has` knows the files of the repository. */
function foreignParts(file: string, text: string, has: (path: string) => boolean): string[] {
  const parts = new Set<string>();
  const name = posix.basename(file);
  const others = text.replace(/Copyright \(c\) \d+ Blood Video Contributors/g, "");
  if (/(^|\/)vendor\//.test(file) || /\.(ttf|otf|ttc|woff2?|a|so|dylib|wasm)$/i.test(name) || /(^|[-_.])(LICEN[CS]E|OFL|COPYING)\b/i.test(name.replaceAll("_", "-")) || /Copyright (\(c\)|©|\d{4})|SPDX-License-Identifier/i.test(others)) {
    if (file !== "LICENSE") parts.add(file);
  }
  if (name === "package.json") {
    const json = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
    for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      for (const dependency of Object.keys(json[field] ?? {})) if (!dependency.startsWith("@blood-video/")) parts.add(dependency);
    }
  }
  if (name === "package.blood") {
    for (const [, dependency] of text.matchAll(/name: "([^"]+)", source: \.Blood\b/g)) parts.add(dependency!);
  }
  if (/\.[cm]?js$/.test(name) && /tools\/reference\/|["']playwright(-core)?["']/.test(text)) parts.add("Chrome Headless Shell");
  if (name.endsWith(".py")) {
    for (const [, module] of text.matchAll(/^\s*(?:import|from) (\w+)/gm)) {
      // Python looks in the folder of the script first, so a file with that name there is what it imports, and that is ours.
      if (!PYTHON_STANDARD.has(module!) && !has(posix.join(posix.dirname(file), `${module}.py`))) parts.add(PYTHON_NAMES[module!] ?? module!);
    }
  }
  return [...parts];
}

/** Whether a notice names a part. A file can be named by itself or through a folder, but `testdata/` is too wide. */
function names(notice: string, part: string, file: string): boolean {
  if (part !== file) {
    if (part.includes(" ")) return notice.includes(part);
    // Ordinary words are also names of packages, so a name must stand as `name` or [name], or before its version.
    const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`[\`[]${escaped}[\`\\]]|(?<![\\w@/-])${escaped} \\d`, "i").test(notice);
  }
  if (notice.includes(`\`${file}\``) || notice.includes(`\`${posix.basename(file)}\``)) return true;
  for (let folder = posix.dirname(file); folder !== "."; folder = posix.dirname(folder)) {
    if (!/(^|\/)testdata$/.test(folder) && (notice.includes(`\`${folder}/\``) || notice.includes(`\`${folder}/*`))) return true;
  }
  return false;
}

/** Problems with the notices of a repository, given its files. Those that are not text can have an empty string. */
export function noticeProblems(files: Map<string, string>): string[] {
  const problems: string[] = [];
  const notices = [...files.keys()].filter((file) => file.endsWith(`/${NAME}`)).sort();
  const index = files.get(NAME) ?? "";
  const links = (file: string): string[] =>
    [...(files.get(file) ?? "").matchAll(/\]\(([^)#:]+)\)/g)].map(([, link]) => posix.join(posix.dirname(file), link!)).filter((link) => link.endsWith(NAME));
  for (const file of notices) if (!links(NAME).includes(file)) problems.push(`${NAME}: ${file} is missing from the list.`);
  for (const file of [NAME, ...notices]) for (const link of links(file)) if (!files.has(link)) problems.push(`${file}: ${link} does not exist.`);
  if (index.includes("```")) problems.push(`${NAME}: licence texts belong next to the code.`);

  for (const [file, text] of files) {
    if (file.endsWith(NAME)) continue;
    const parts = foreignParts(file, text, (path) => files.has(path));
    if (parts.length === 0) continue;
    // The nearest notice counts, and those that it links to. The packages/ one also covers the package.json at the top.
    let folder = file === "package.json" ? "packages" : posix.dirname(file);
    while (folder !== "." && !files.has(`${folder}/${NAME}`)) folder = posix.dirname(folder);
    if (folder === ".") {
      problems.push(`${file}: no ${NAME} next to it or above it.`);
      continue;
    }
    const notice = `${folder}/${NAME}`;
    const covering = [notice, ...links(notice)].map((entry) => files.get(entry) ?? "").join("\n");
    for (const part of parts) if (!names(covering, part, file)) problems.push(`${notice}: does not name ${part === file ? file : `${part}, which ${file} uses`}.`);
  }
  return problems;
}
