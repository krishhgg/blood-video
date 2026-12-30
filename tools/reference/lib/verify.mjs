import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { differences, hashListProblems, outputFolder } from "./files.mjs";

const hashes = (dir) =>
  new Map(
    readFileSync(join(dir, "SHA256SUMS"), "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split("  ").reverse())
      .filter(([file]) => file !== "environment.json"),
  );

/** Compares two hash lists. environment.json is left out, because it names the OS and Node versions. */
export function hashDifferences(left, right, include = () => true) {
  const [a, b] = [hashes(left), hashes(right)];
  const files = [...new Set([...a.keys(), ...b.keys()])].filter(include).sort();
  if (files.length === 0) throw new Error("No files to compare");
  return files.flatMap((file) => {
    if (!a.has(file)) return [`${file}: missing from this run`];
    if (!b.has(file)) return [`${file}: not in the references`];
    return a.get(file) === b.get(file) ? [] : [`${file}: different hash`];
  });
}

/**
 * Runs a capture script twice, and fails the process unless both runs give the same bytes. With
 * `against`, it also checks those references against their own SHA256SUMS and compares the first run with
 * them. Without `out` it takes the folder `usual`, or a new one beside it. notInGit says which listed files the references may leave out.
 */
export function verifyTwice({ script, args = [], out, usual, against, include, notInGit }) {
  if (against && !existsSync(against)) throw new Error(`No references at ${against}`);
  const folder = outputFolder(out, usual);
  const runs = ["run-1", "run-2"].map((name) => join(folder, name));
  for (const run of runs) {
    execFileSync(process.execPath, [join(import.meta.dirname, "..", script), "--out", run, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  }
  const report = (title, found) => {
    console.log(`${title}: ${found.length === 0 ? "identical" : `${found.length} problems`}`);
    for (const line of found) console.log(`  ${line}`);
    if (found.length > 0) process.exitCode = 1;
  };
  console.log(`${hashes(runs[0]).size + 1} files per run in ${folder}`);
  report("Run 1 and run 2", differences(...runs));
  if (against) {
    report(`${against} and its SHA256SUMS`, hashListProblems(against, notInGit));
    report(`Run 1 and ${against}`, hashDifferences(runs[0], against, include));
  }
}
