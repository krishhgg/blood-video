// Runs every test in the workspace, and fails if one would be left out. Options go to node --test.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { findTests } from "./workspace.ts";

const root = resolve(import.meta.dirname, "..");
const { files, problems } = findTests(root);
for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exitCode = 1;
// Without files, node --test would search on its own and exit 0.
if (files.length > 0) {
  const result = spawnSync(process.execPath, ["--test", ...process.argv.slice(2), ...files], { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}
