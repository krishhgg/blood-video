// Type checks the workspace scripts, then each package with its own tsconfig.json.
// Packages differ in which globals exist (Node, or a plain JavaScript engine), so one shared program would be wrong.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { packageFolders } from "./workspace.ts";

const root = resolve(import.meta.dirname, "..");
const manifest = createRequire(import.meta.url).resolve("typescript/package.json");
const tsc = join(dirname(manifest), "bin", "tsc");

let failed = false;
for (const folder of [".", ...packageFolders(root)]) {
  console.log(`typecheck ${folder}`);
  const result = spawnSync(process.execPath, [tsc, "-p", join(folder, "tsconfig.json")], { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
