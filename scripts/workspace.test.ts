import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { packageFolders, workspaceProblems } from "./workspace.ts";

const root = resolve(import.meta.dirname, "..");

test("the root manifest and every package pin exact versions and have a tsconfig", () => {
  for (const folder of [".", ...packageFolders(root)]) {
    assert.deepEqual(workspaceProblems(root, folder), []);
  }
});

test("a version range and a missing tsconfig are reported", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "blood-video-workspace-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  mkdirSync(join(temp, "packages", "loose"), { recursive: true });
  mkdirSync(join(temp, "packages", "not-a-package"));
  writeFileSync(
    join(temp, "packages", "loose", "package.json"),
    JSON.stringify({ dependencies: { a: "^1.0.0", b: "1.0.0" }, devDependencies: { c: "latest" } }),
  );

  assert.deepEqual(packageFolders(temp), [join("packages", "loose")]);
  assert.deepEqual(workspaceProblems(temp, join("packages", "loose")), [
    'packages/loose/package.json: dependencies.a is "^1.0.0". Pin an exact version such as "1.2.3".',
    'packages/loose/package.json: devDependencies.c is "latest". Pin an exact version such as "1.2.3".',
    "packages/loose/tsconfig.json: missing. Add one that extends tsconfig.base.json.",
  ]);
});
