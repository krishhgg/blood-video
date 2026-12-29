// Type checks the workspace scripts, then each package. Usage: node scripts/typecheck.ts [workspace root]
// tsconfig.json covers a package's src/. An optional tsconfig.test.json covers its tests, so that they can use Node
// types when the source must not. Projects in test/fixtures/ are input for tests and are not checked.
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { filesBelow, packageFolders } from "./workspace.ts";

const root = realpathSync(process.argv[2] ?? resolve(import.meta.dirname, ".."));
const tsc = join(dirname(createRequire(import.meta.url).resolve("typescript/package.json")), "bin", "tsc");

function run(config: string, option: string, stdout: "inherit" | "pipe") {
  const result = spawnSync(process.execPath, [tsc, "-p", config, option], { cwd: root, stdio: ["ignore", stdout, "inherit"], encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

let failed = false;
for (const folder of [".", ...packageFolders(root)]) {
  const covered = { main: new Set<string>(), test: new Set<string>() };
  for (const [kind, name] of [["main", "tsconfig.json"], ["test", "tsconfig.test.json"]] as const) {
    const config = join(folder, name);
    if (kind === "test" && !existsSync(join(root, config))) continue;
    console.log(`typecheck ${config}`);
    if (run(config, "--noEmit", "inherit").status !== 0) failed = true;
    for (const file of run(config, "--listFilesOnly", "pipe").stdout.split("\n")) covered[kind].add(resolve(root, file));
  }
  for (const file of filesBelow(root, folder === "." ? "scripts" : folder)) {
    if (!/\.[cm]?tsx?$/.test(file) || file.startsWith(`${folder}/test/fixtures/`)) continue;
    const path = join(root, file);
    // Source that only the test config covers would be checked with the wrong globals.
    if (covered.main.has(path) || (covered.test.has(path) && !file.startsWith(`${folder}/src/`))) continue;
    console.error(`${file}: no tsconfig checks this file. Source belongs in tsconfig.json, tests in tsconfig.json or tsconfig.test.json.`);
    failed = true;
  }
}
process.exitCode = failed ? 1 : 0;
