// Runs every test in the workspace, and fails if one would be left out. Options go to node --test.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { findTests } from "./workspace.ts";

const root = resolve(import.meta.dirname, "..");
const { files, problems } = findTests(root);
for (const problem of problems) console.error(problem);
const result = spawnSync(process.execPath, ["--test", ...process.argv.slice(2), ...files], { cwd: root, stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = problems.length > 0 || result.status !== 0 ? 1 : 0;
