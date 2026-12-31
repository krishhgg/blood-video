// Without an entry file, it is found as the documentation of Remotion says.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../src/bundle.ts";
import { project } from "./run-bundle.ts";

const apiPackage = join(import.meta.dirname, "api-double");
const config = (text: string) => ({ "remotion.config.ts": `import { Config } from "@remotion/cli/config";\n${text}\n` });
const CODE = "console.log(1);\n";

async function chosen(t: TestContext, files: Record<string, string>) {
  const root = project(t, { "package.json": "{}", ...files });
  const result = await bundle({ root, apiPackage });
  return result.ok ? result.entry : result.diagnostics.map(({ code, feature, message, source }) => `${code} ${feature}: ${message} ${source?.line ?? "-"}`);
}

test("the first usual entry file that exists is taken", async (t) => {
  const order = ["src", "remotion", "src/remotion"].flatMap((folder) => (folder === "src" ? ["ts", "tsx", "js", "mjs"] : ["tsx", "ts", "js", "mjs"]).map((ending) => `${folder}/index.${ending}`));
  for (let index = 0; index < order.length; index += 1) assert.equal(await chosen(t, Object.fromEntries(order.slice(index).map((path) => [path, CODE]))), order[index]);
  assert.deepEqual(await chosen(t, { "index.ts": CODE }), ["BV1018 entry file: none is given, and the project has none at a usual place -"]);
});

test("setEntryPoint comes first, but not before an entry that is given", async (t) => {
  const files = { "src/index.ts": CODE, "film/a.ts": CODE };
  assert.equal(await chosen(t, { ...files, ...config('Config.setEntryPoint("./film/a.ts");') }), "film/a.ts");
  assert.deepEqual(await chosen(t, { ...files, ...config('Config.setEntryPoint("film/b.ts");') }), ["BV1018 setEntryPoint: this entry file does not exist 2"]);
  assert.deepEqual(await chosen(t, { ...files, ...config('if (x) Config.setEntryPoint("film/a.ts");') }), ["BV1018 setEntryPoint: it cannot be told which entry file this sets 2"]);
  assert.deepEqual(await chosen(t, { ...files, ...config('Config.setEntryPoint("../a.ts");') }), ["BV1018 setEntryPoint: this entry file does not exist 2"]);
  const root = project(t, { "package.json": "{}", ...files, ...config('Config.setEntryPoint("film/a.ts");') });
  const given = await bundle({ entry: join(root, "src/index.ts"), apiPackage });
  assert.ok(given.ok);
  assert.equal(given.entry, "src/index.ts");
});

test("setEntryPoint is found with require(), and a way to it that is not followed asks for the entry", async (t) => {
  const from = 'require("@remotion/cli/config")';
  const files = (start: string) => ({ "src/index.ts": CODE, "film/a.ts": CODE, "remotion.config.js": `${start}Config.setEntryPoint("film/a.ts");\n` });
  assert.equal(await chosen(t, files(`const { Config } = ${from}; `)), "film/a.ts");
  assert.equal(await chosen(t, files(`const x = ${from}; x.`)), "film/a.ts");
  const hidden = files(`const Config = ${from}.Config;\n`);
  assert.deepEqual(await chosen(t, hidden), ["BV1018 setEntryPoint: it cannot be told which entry file this sets 1"]);
  // Also if another call is seen.
  assert.deepEqual(await chosen(t, files(`import { Config } from "@remotion/cli/config";\nimport("@remotion/cli/config").then(f);\n`)), ["BV1018 setEntryPoint: it cannot be told which entry file this sets 3"]);
  const given = await bundle({ entry: join(project(t, { "package.json": "{}", ...hidden }), "src/index.ts"), apiPackage });
  assert.ok(given.ok);
  assert.deepEqual([given.entry, given.diagnostics.map(({ severity, feature }) => `${severity} ${feature}`)], ["src/index.ts", ["warning Config"]]);
});

test("the command hears what the config sets for its output", async (t) => {
  const heard = async (text: string) => {
    const result = await bundle({ root: project(t, { "package.json": "{}", "src/index.ts": CODE, ...config(text) }), apiPackage });
    assert.ok(result.ok);
    return [result.command, result.diagnostics.map(({ severity, feature }) => `${severity} ${feature}`)];
  };
  assert.deepEqual(await heard(""), [{ output: null, overwrite: null }, []]);
  assert.deepEqual(await heard('Config.setOutputLocation("a/b.mp4"); Config.setOverwriteOutput(false);'), [{ output: "a/b.mp4", overwrite: false }, []]);
  assert.deepEqual(await heard("Config.setOutputLocation(x); if (x) Config.setOverwriteOutput(false);"), [{ output: null, overwrite: null }, ["warning setOutputLocation", "warning setOverwriteOutput"]]);
});

test("the program finds the project above the current folder", (t) => {
  const root = project(t, { "package.json": "{}", "src/index.ts": CODE, "src/deep/a.txt": "" });
  const { status, stdout, stderr } = spawnSync(process.execPath, [resolve(import.meta.dirname, "../src/cli.ts"), "--out", join(root, "out"), "--api", apiPackage], { cwd: join(root, "src/deep"), encoding: "utf8" });
  assert.deepEqual([status, stderr, stdout.split("\n")[0]], [0, "", "Entry file: src/index.ts"]);
});
