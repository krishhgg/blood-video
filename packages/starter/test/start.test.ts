// The starter in the package that users get, with a small script in place of the program.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "../../..");
const temp = realpathSync(mkdtempSync(join(tmpdir(), "blood video starter-")));
test.after(() => rmSync(temp, { recursive: true, force: true }));
const NAME = "blood-video-placeholder";
const starter = join(temp, "node_modules", NAME, "starter/src/start.js");
const made = spawnSync(process.execPath, [join(root, "scripts/compile.ts"), join(temp, "node_modules", NAME)], { encoding: "utf8" });
assert.equal(made.status, 0, made.stderr);

const system = join(temp, "node_modules", `${NAME}-${process.platform}-${process.arch}`);
function program(script: string): void {
  mkdirSync(join(system, "bin"), { recursive: true });
  writeFileSync(join(system, "package.json"), "{}");
  writeFileSync(join(system, "bin/blood-video"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(system, "bin/blood-video"), 0o755);
}
const run = (args: string[], env: NodeJS.ProcessEnv = {}) => spawnSync(process.execPath, [starter, ...args], { cwd: temp, encoding: "utf8", env: { ...process.env, ...env } });

test("the program gets the arguments, our bundler and this Node, and its exit code stays", () => {
  program('printf "%s\\n" "$@"; printf "%s\\n" "$BLOOD_VIDEO_BUNDLER"; node -p process.execPath; echo problem >&2; exit 7');
  const { status, stdout, stderr } = run(["render", "a film.tsx", "", "--props={}"], { PATH: "/usr/bin:/bin", BLOOD_VIDEO_BUNDLER: "another" });
  assert.deepEqual([status, stderr], [7, "problem\n"]);
  const lines = stdout.trimEnd().split("\n");
  assert.deepEqual(lines, ["render", "a film.tsx", "", "--props={}", join(temp, "node_modules", NAME, "dev-bundler/src/cli.js"), process.execPath]);
  assert.ok(existsSync(lines[4] as string));
});

test("without the package for this system it says how to get it", () => {
  rmSync(system, { recursive: true, force: true });
  const { status, stdout, stderr } = run(["render"]);
  assert.deepEqual([status, stdout], [1, ""]);
  assert.match(stderr, new RegExp(`^The package ${NAME}-${process.platform}-${process.arch} is not installed\\..*npm install --include=optional\n$`));
});

test("a program that cannot be started is an error", () => {
  program("exit 0");
  chmodSync(join(system, "bin/blood-video"), 0o644);
  const { status, stderr } = run([]);
  assert.equal(status, 1);
  assert.match(stderr, /cannot start its program: .*EACCES/);
});

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  test(`${signal} ends the program, and the starter ends by it too`, { timeout: 20_000 }, async () => {
    program('echo $$; exec sleep 60');
    const child = spawn(process.execPath, [starter], { stdio: ["ignore", "pipe", "inherit"] });
    const pid = Number(await new Promise<Buffer>((done) => child.stdout.once("data", done)));
    child.kill(signal);
    const [code, ended] = await new Promise<[number | null, string | null]>((done) => child.once("exit", (...how) => done(how)));
    assert.deepEqual([code, ended], [null, signal]);
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
  });
}

test("the package names one program for each system, with its own version", () => {
  const { version, optionalDependencies, bin } = JSON.parse(readFileSync(join(dirname(starter), "../../package.json"), "utf8")) as { version: string; optionalDependencies: object; bin: object };
  assert.deepEqual(optionalDependencies, Object.fromEntries(["linux-x64", "linux-arm64", "darwin-arm64"].map((each) => [`${NAME}-${each}`, version])));
  assert.deepEqual(bin, { [NAME]: "starter/src/start.js" });
  assert.ok(existsSync(starter));
});
