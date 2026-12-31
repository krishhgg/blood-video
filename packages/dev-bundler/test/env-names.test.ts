// Remotion gives a video the variables of .env and REMOTION_… of the shell. Here they are missing, so the project is told.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle, formatDiagnostic } from "../src/bundle.ts";
import { envReads } from "../src/env-names.ts";
import { readable } from "../src/loader.ts";
import { project } from "./run-bundle.ts";

const apiPackage = join(import.meta.dirname, "api-double");
const ENV = "API_KEY=SECRET\nexport OTHER='SECRET'\nNODE_ENV=SECRET\n";

async function bundled(t: TestContext, files: Record<string, string>) {
  const root = project(t, { "package.json": "{}", ...files });
  const result = await bundle({ entry: join(root, "src/index.ts"), root, apiPackage });
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  // No value is anywhere, whatever the project does with it.
  assert.ok(!JSON.stringify(result.diagnostics).includes("SECRET"));
  for (const [name, contents] of Object.entries(result.files)) assert.ok(!Buffer.from(contents).includes("SECRET"), name);
  return result.diagnostics;
}
const found = async (t: TestContext, files: Record<string, string>) => (await bundled(t, files)).map(({ code, severity, feature, source }) => `${severity} ${code} ${feature} ${source?.file}:${source?.line}:${source?.column}`);
const line = (text: string, file = "src/index.ts") => ({ [file]: text });

test("a variable of .env that the film reads is named, without its value", async (t) => {
  assert.deepEqual((await bundled(t, { ".env": ENV, ...line("const a = 1;\nconsole.log(a, process.env.API_KEY, process.env.API_KEY);") })).map(formatDiagnostic), [
    "src/index.ts:2:16: warning[BV1024]: process.env.API_KEY: this variable is set in .env, but it does not reach the video, so it is undefined here\n" +
      "  fix: Pass it to the composition as an input prop, or write it in the code if it is no secret.",
  ]);
  // Remotion does not have these either, and NODE_ENV has its own value.
  assert.deepEqual(await found(t, { ".env": ENV, ...line("console.log(process.env.MISSING, process.env.NODE_ENV);") }), []);
  assert.deepEqual(await found(t, line("console.log(process.env.API_KEY);")), []);
  // Recorded: with a byte order mark the first name still counts.
  assert.deepEqual(await found(t, { ".env": `\uFEFF${ENV}`, ...line("console.log(process.env.API_KEY);") }), ["warning BV1024 process.env.API_KEY src/index.ts:1:13"]);
});

test("only the first of the files counts", async (t) => {
  const reads = line("console.log(process.env.API_KEY, process.env.LOCAL);");
  assert.deepEqual(await found(t, { ".env.local": "LOCAL=SECRET", ...reads }), ["warning BV1024 process.env.LOCAL src/index.ts:1:34"]);
  assert.deepEqual(await found(t, { ".env": ENV, ".env.local": "LOCAL=SECRET", ...reads }), ["warning BV1024 process.env.API_KEY src/index.ts:1:13"]);
});

test("the file that the config sets is used", async (t) => {
  const config = (text: string) => ({ "remotion.config.ts": `import { Config } from "@remotion/cli/config";\n${text}\n` });
  const reads = line("console.log(process.env.API_KEY, process.env.LOCAL);");
  assert.deepEqual(await found(t, { ".env": ENV, "env/a": "LOCAL=SECRET", ...config('Config.setDotEnvLocation("env/a");'), ...reads }), ["warning BV1024 process.env.LOCAL src/index.ts:1:34"]);
  for (const call of ['if (x) Config.setDotEnvLocation("env/a");', "Config.setDotEnvLocation(x);", 'Config.setDotEnvLocation("../outside");']) {
    assert.deepEqual(await found(t, { ".env": ENV, "env/a": "LOCAL=SECRET", ...config(call), ...reads }), [`warning BV1016 setDotEnvLocation remotion.config.ts:2:${call.startsWith("if") ? 8 : 1}`], call);
    assert.deepEqual(await found(t, { ...config(call), ...line("console.log(1);") }), [], call);
  }
});

test("the file that the config sets is found with require(), and a way to it that is not followed is a warning", async (t) => {
  const files = { ".env": ENV, "env/a": "LOCAL=SECRET" };
  const reads = line("console.log(process.env.API_KEY, process.env.LOCAL);");
  const config = (text: string) => ({ "remotion.config.js": `${text}\nConfig.setDotEnvLocation("env/a");\n` });
  const from = 'require("@remotion/cli/config")';
  assert.deepEqual(await found(t, { ...files, ...config(`const { Config } = ${from};`), ...reads }), ["warning BV1024 process.env.LOCAL src/index.ts:1:34"]);
  const hidden = config(`const Config = ${from}.Config;`);
  assert.deepEqual(await found(t, { ...files, ...hidden, ...reads }), ["warning BV1016 setDotEnvLocation remotion.config.js:1:24", "warning BV1016 Config remotion.config.js:1:24"]);
  // Nothing in the film asks for a variable.
  assert.deepEqual(await found(t, { ...files, ...hidden, ...line("console.log(1);") }), ["warning BV1016 Config remotion.config.js:1:24"]);
});

test("a REMOTION_ variable of the shell counts, and no other", async (t) => {
  process.env["REMOTION_TEST_NAME"] = "SECRET";
  process.env["BLOOD_VIDEO_TEST_NAME"] = "SECRET";
  t.after(() => {
    delete process.env["REMOTION_TEST_NAME"];
    delete process.env["BLOOD_VIDEO_TEST_NAME"];
  });
  assert.deepEqual(await found(t, line("console.log(process.env.REMOTION_TEST_NAME, process.env.BLOOD_VIDEO_TEST_NAME);")), ["warning BV1024 process.env.REMOTION_TEST_NAME src/index.ts:1:13"]);
});

test("files outside of the bundle do not count, and packages only by name", async (t) => {
  assert.deepEqual(await found(t, {
    ".env": ENV,
    "src/index.ts": 'import { a } from "./used"; import { b } from "dep"; console.log(a, b);',
    "src/used.ts": 'import { c } from "./unused"; export const a = process.env;',
    "src/unused.ts": "console.log; export const c = process.env.API_KEY;",
    "node_modules/dep/package.json": '{ "name": "dep", "main": "index.js" }',
    "node_modules/dep/index.js": "export const all = process.env; export const b = [all, process.env.OTHER];",
  }), ["warning BV1024 process.env src/used.ts:1:48", "warning BV1024 process.env.OTHER node_modules/dep/index.js:1:56"]);
});

test("every way to read process.env is found", async () => {
  const reads = async (code: string) => (await envReads("a.tsx", readable(code))).map(({ name, at }) => `${name ?? "*"} ${at.line}:${at.column}`);
  assert.deepEqual(await reads("f(process.env.A, process.env['B'], process.env[`C`], process?.env?.D, process.env?.['E-1']);"), ["A 1:3", "B 1:18", "C 1:36", "D 1:54", "E-1 1:71"]);
  assert.deepEqual(await reads("f(globalThis.process.env.A, process /* a */ . env\n  .B);"), ["A 1:3", "B 1:29"]);
  assert.deepEqual(await reads("const { A, B: b, C = 1 } = process.env;"), ["A 1:28", "B 1:28", "C 1:28"]);
  assert.deepEqual(await reads("const { A, ...rest } = process.env; const e = process.env; f(process.env, process.env[k]);"), ["* 1:24", "* 1:47", "* 1:62", "* 1:75"]);
  assert.deepEqual(await reads("process.env.A ??= 1; if (process.env.B == 1) f(<p>{process.env.C}</p>);"), ["A 1:1", "B 1:26", "C 1:52"]);
  for (const code of ["process.env.A = 1;", "process.env = {};", "// process.env.A\nf('process.env.A', <p>process.env.A</p>);", "function f(process: any) { return process.env.A; }", "a.process.env.A;", "type A = typeof process.env.A;"]) assert.deepEqual(await reads(code), [], code);
});
