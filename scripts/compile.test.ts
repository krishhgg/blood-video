import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { compile, PARTS } from "./compile.ts";
import { filesBelow } from "./workspace.ts";

const root = resolve(import.meta.dirname, "..");
const temp = mkdtempSync(join(tmpdir(), "blood-video-compile-"));
test.after(() => rmSync(temp, { recursive: true, force: true }));
const out = join(temp, "package");
compile(out);

test("the package holds the compiled files, the licence and the notices, and nothing else", () => {
  const sources = PARTS.flatMap((part) => filesBelow(root, `packages/${part}/src`)).map((file) => file.replace(/^packages\/(.*)\.ts$/, "$1.js"));
  const wanted = ["LICENSE", "THIRD-PARTY-NOTICES.md", "package.json", ...PARTS.map((part) => `${part}/package.json`), ...sources.filter((file) => !file.endsWith(".d.js"))].sort();
  // As npm would pack it. This writes and sends nothing.
  const { stdout, stderr, status } = spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: out, encoding: "utf8" });
  assert.equal(status, 0, stderr);
  const [packed] = JSON.parse(stdout) as [{ files: { path: string }[] }];
  assert.deepEqual(packed.files.map(({ path }) => path).sort(), wanted);
});

test("no file names a folder of this computer or a source map", () => {
  for (const file of filesBelow(temp, "package")) {
    const text = readFileSync(join(temp, file), "utf8");
    for (const path of [root, homedir(), temp]) assert.ok(!text.includes(path), `${file} has ${path}`);
    assert.doesNotMatch(text, /^\/\/# sourceMappingURL=/m, file);
  }
});

test("the parts find each other without a package of that name", () => {
  for (const file of filesBelow(temp, "package")) {
    const text = readFileSync(join(temp, file), "utf8");
    if (file.endsWith("package.json")) assert.doesNotMatch(text, /"@blood-video\//, file);
    else if (file.endsWith(".js")) assert.doesNotMatch(text, /(\bfrom|\bimport\(?|\brequire\()\s*"@blood-video\//, file);
  }
});

test("it cannot be published by accident", () => {
  const manifest = JSON.parse(readFileSync(join(out, "package.json"), "utf8")) as Record<string, unknown>;
  assert.deepEqual([manifest["private"], manifest["scripts"]], [true, undefined]);
});

test("Node runs it below node_modules, where it takes no TypeScript", () => {
  const project = join(temp, "project");
  mkdirSync(join(project, "node_modules"), { recursive: true });
  for (const name of ["react", "react-reconciler", "scheduler", "esbuild", "@esbuild"]) symlinkSync(join(root, "node_modules", name), join(project, "node_modules", name));
  compile(join(project, "node_modules/film"));
  mkdirSync(join(project, "src"));
  writeFileSync(join(project, "package.json"), "{}");
  writeFileSync(join(project, "src/index.jsx"), 'import { registerRoot, Composition } from "remotion";\nregisterRoot(() => <Composition id="Main" component={() => null} width={16} height={9} fps={30} durationInFrames={1} />);\n');
  const { stdout, stderr, status } = spawnSync(process.execPath, ["node_modules/film/dev-bundler/src/cli.js", "src/index.jsx", "--out", "out", "--json"], { cwd: project, encoding: "utf8" });
  assert.equal(status, 0, stdout + stderr);
  assert.ok(existsSync(join(project, "out/bundle.js")));
});
