import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { filesBelow, findTests, packageFolders, workspaceProblems } from "./workspace.ts";

const root = resolve(import.meta.dirname, "..");

const good = {
  "packages/a/package.json": '{ "type": "module" }',
  "packages/a/tsconfig.json": '{ "extends": "../../tsconfig.base.json", "include": ["src"] }',
  "packages/a/tsconfig.test.json": '{ "extends": "./tsconfig.json", "compilerOptions": { "types": ["node"] }, "include": ["test"], "exclude": ["test/fixtures"] }',
  "packages/a/src/a.ts": "export const a: number = 1;\n",
  "packages/a/test/a.test.ts": 'import { test } from "node:test";\nimport { a } from "../src/a.ts";\ntest("a", () => void a);\n',
  "packages/a/test/fixtures/project/index.tsx": 'import "not-installed";\n',
};

/** A small workspace with one correct package, plus `changes`. */
function workspace(t: TestContext, changes: Record<string, string> = {}): string {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), "blood-video-workspace-")));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  for (const file of ["package.json", "tsconfig.base.json", "tsconfig.json", "scripts/workspace.ts"]) cpSync(join(root, file), join(temp, file));
  symlinkSync(join(root, "node_modules"), join(temp, "node_modules"));
  for (const [file, contents] of Object.entries({ ...good, ...changes })) {
    mkdirSync(dirname(join(temp, file)), { recursive: true });
    writeFileSync(join(temp, file), contents);
  }
  return temp;
}

test("this workspace follows its own rules", () => {
  for (const folder of [".", ...packageFolders(root)]) assert.deepEqual(workspaceProblems(root, folder), []);
});

test("only node_modules itself is left out", (t) => {
  const temp = workspace(t, { "packages/a/src/my_node_modules/b.ts": "", "packages/a/node_modules/c/c.ts": "" });
  assert.deepEqual(filesBelow(temp, "packages/a/src"), ["packages/a/src/a.ts", "packages/a/src/my_node_modules/b.ts"]);
  assert.ok(!filesBelow(temp, "packages/a").some((file) => file.endsWith("c.ts")));
});

test("package mistakes are reported", (t) => {
  const manifest = {
    dependencies: { a: "^1.0.0", b: "1.0.0" },
    devDependencies: { c: "latest" },
    overrides: { d: { e: "~2.0.0" }, b: "$b" },
    scripts: { test: "node --test" },
  };
  const temp = workspace(t, {
    "packages/b/package.json": JSON.stringify(manifest),
    "packages/c/package.json": '{ "type": "module" }',
    "packages/c/tsconfig.json": '{ "include": ["src"] }',
    "packages/d/src/d.ts": "",
  });
  assert.deepEqual(packageFolders(temp), ["packages/a", "packages/b", "packages/c", "packages/d"]);
  assert.deepEqual(workspaceProblems(temp, "packages/a"), []);
  assert.deepEqual(workspaceProblems(temp, "packages/b"), [
    'packages/b/package.json: dependencies.a is "^1.0.0". Pin an exact version such as "1.2.3".',
    'packages/b/package.json: devDependencies.c is "latest". Pin an exact version such as "1.2.3".',
    'packages/b/package.json: overrides.d.e is "~2.0.0". Pin an exact version such as "1.2.3".',
    'packages/b/package.json: add "type": "module".',
    'packages/b/package.json: remove the "test" script. Nothing runs it. Put tests in packages/b/test/ and use "npm test" in the root.',
    "packages/b/tsconfig.json: missing. Add one that extends ../../tsconfig.base.json.",
  ]);
  assert.deepEqual(workspaceProblems(temp, "packages/c"), ['packages/c/tsconfig.json: "extends" must be "../../tsconfig.base.json".']);
  assert.deepEqual(workspaceProblems(temp, "packages/d"), ["packages/d/package.json: missing."]);

  const commented = workspace(t, { "packages/a/tsconfig.json": '{\n  // why\n  "extends": "../../tsconfig.base.json"\n}' });
  assert.deepEqual(workspaceProblems(commented, "packages/a"), ["packages/a/tsconfig.json: must be plain JSON, without comments or trailing commas."]);
});

test("tests that would not run are reported", (t) => {
  const temp = workspace(t, { "packages/a/test/b.test.tsx": "", "packages/a/src/c.test.ts": "", "packages/a/test/d.spec.ts": "", "packages/b/package.json": "{}" });
  const { files, problems } = findTests(temp);
  assert.deepEqual(files, ["packages/a/test/a.test.ts"]);
  assert.deepEqual(problems.map((problem) => problem.split(": ")[0]), ["packages/a/src/c.test.ts", "packages/a/test/b.test.tsx", "packages/a/test/d.spec.ts", "packages/b"]);
});

test("a test in a fixture project is not a test of the package", (t) => {
  const temp = workspace(t, { "packages/a/test/fixtures/project/x.test.ts": "" });
  assert.deepEqual(findTests(temp), { files: ["packages/a/test/a.test.ts"], problems: [] });

  rmSync(join(temp, "packages/a/test/a.test.ts"));
  assert.deepEqual(findTests(temp).problems, ["No tests found.", "packages/a: no tests in packages/a/test/."]);
});

test("npm test fails when there are no tests", (t) => {
  const temp = workspace(t);
  cpSync(join(root, "scripts/test.ts"), join(temp, "scripts/test.ts"));
  // The outer test run sets this, and an inner node --test would then not run its files.
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const run = () => spawnSync(process.execPath, [join(temp, "scripts/test.ts")], { encoding: "utf8", env });
  assert.equal(run().status, 0);
  rmSync(join(temp, "packages"), { recursive: true });
  const { status, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, /No tests found\./);
});

test("type checking keeps Node out of the source, misses no file and writes nothing", async (t) => {
  const cases: [name: string, changes: Record<string, string>, expected: RegExp | null][] = [
    ["correct package", {}, null],
    ["Node module in src", { "packages/a/src/a.ts": 'import "node:fs";\nexport const a = 1;\n' }, /src\/a\.ts\(1,8\): error TS/],
    ["Node global in src", { "packages/a/src/a.ts": "export const a = process.pid;\n" }, /src\/a\.ts\(1,18\): error TS/],
    ["type error in a test", { "packages/a/test/a.test.ts": 'export const x: number = "";\n' }, /test\/a\.test\.ts\(1,14\): error TS2322/],
    ["tests without a config", { "packages/a/tsconfig.test.json": '{ "extends": "./tsconfig.json", "files": ["src/a.ts"] }' }, /test\/a\.test\.ts: no tsconfig checks/],
    ["source only in the test config", { "packages/a/tsconfig.json": '{ "extends": "../../tsconfig.base.json", "files": ["src/b.ts"] }', "packages/a/src/b.ts": "export {};\n" }, /src\/a\.ts: no tsconfig checks/],
    ["source outside src only in the test config", { "packages/a/lib/l.ts": 'import "node:fs";\n', "packages/a/tsconfig.test.json": good["packages/a/tsconfig.test.json"].replace('["test"]', '["test", "lib"]') }, /lib\/l\.ts: no tsconfig checks/],
    ["file outside src and test", { "packages/a/extra/e.tsx": "export {};\n" }, /extra\/e\.tsx: no tsconfig checks/],
    ["only references", { "packages/a/tsconfig.json": '{ "extends": "../../tsconfig.base.json", "files": [], "references": [{ "path": "./tsconfig.test.json" }] }' }, /src\/a\.ts: no tsconfig checks/],
    ["config that emits", { "packages/a/tsconfig.json": '{ "extends": "../../tsconfig.base.json", "compilerOptions": { "noEmit": false }, "include": ["src"] }' }, null],
  ];
  for (const [name, changes, expected] of cases) {
    await t.test(name, (t) => {
      const temp = workspace(t, changes);
      const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, "scripts/typecheck.ts"), temp], { encoding: "utf8" });
      assert.equal(status, expected ? 1 : 0, stdout + stderr);
      if (expected) assert.match(stdout + stderr, expected);
      assert.deepEqual(filesBelow(temp, "packages").filter((file) => /\.(js|d\.ts)$/.test(file)), [], "nothing is emitted");
    });
  }
});
