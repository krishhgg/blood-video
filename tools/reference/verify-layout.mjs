// Captures every layout page twice and fails unless both runs give the same bytes.
//
//   node tools/reference/verify-layout.mjs [--out DIR] [--against DIR]
//
// --against also compares the first run with committed references. environment.json is left out of
// that comparison, because it names the machine's OS and Node versions.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { differences } from "./lib/files.mjs";

const { values: args } = parseArgs({ options: { out: { type: "string" }, against: { type: "string" } } });
const out = resolve(args.out ?? "out/layout-verify");
const runs = ["run-1", "run-2"].map((name) => join(out, name));
for (const run of runs) {
  rmSync(run, { recursive: true, force: true });
  execFileSync(process.execPath, [join(import.meta.dirname, "capture-layout.mjs"), "--out", run], { stdio: ["ignore", "ignore", "inherit"] });
}

const report = (title, found) => {
  console.log(`${title}: ${found.length === 0 ? "identical" : `${found.length} files differ`}`);
  for (const line of found) console.log(`  ${line}`);
  if (found.length > 0) process.exitCode = 1;
};
const files = readFileSync(join(runs[0], "SHA256SUMS"), "utf8").trim().split("\n").length;
console.log(`${files} files per run`);
report("Run 1 and run 2", differences(...runs));
if (args.against) {
  if (!existsSync(args.against)) throw new Error(`No references at ${args.against}`);
  report(`Run 1 and ${args.against}`, differences(runs[0], resolve(args.against), ["environment.json", "SHA256SUMS"]));
}
