// window.X for the names that the API answers. test/api-double has `size`, `add` and `fail`.
import assert from "node:assert/strict";
import { SourceMap, type SourceMapPayload } from "node:module";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../src/bundle.ts";
import { engines, project } from "./run-bundle.ts";

async function build(t: TestContext, files: Record<string, string>) {
  const root = project(t, { "package.json": "{}", ...files });
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage: join(import.meta.dirname, "api-double") });
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  return { script: Buffer.from(result.files["bundle.js"]).toString(), map: Buffer.from(result.files["bundle.js.map"]).toString() };
}
const BEFORE = "globalThis.out = [];";
async function outOf(script: string, wanted: unknown): Promise<void> {
  for (const [name, run] of Object.entries(engines)) assert.deepEqual(JSON.parse(await run(BEFORE, script, "JSON.stringify(out)")), wanted, name);
}
const attempt = "const attempt = (run) => { try { return run(); } catch (error) { return error.name; } };\n";

test("window.X is the answer of the API, however it is written", async (t) => {
  const { script } = await build(t, {
    "src/index.js": 'out.push(window.add(), window?.add(), window["add"](), globalThis.add(), self.add(), globalThis.window.add(), window.add?.(), window.size, typeof window.add);\n',
  });
  await outOf(script, [1, 2, 3, 4, 5, 6, 7, 7, "function"]);
});

test("everything else about window stays as it is without one", async (t) => {
  const uses = ["typeof window", "typeof size", "window", "size", '"size" in window', "(({ size }) => size)(window)", "window.other", "((window) => window.size)({ size: 9 })", "((self) => self.size)({ size: 8 })", "({ window: { size: 7 } }).window.size", "[1].size"];
  const { script } = await build(t, { "src/index.js": `${attempt}out.push(${uses.map((use) => `attempt(() => ${use})`).join(", ")});\n` });
  const none = "ReferenceError";
  await outOf(script, ["undefined", "undefined", none, none, none, none, none, 9, 8, 7, null]);
});

test("a package, a loose file and a module get the same window", async (t) => {
  const { script } = await build(t, {
    "node_modules/loose/package.json": '{ "name": "loose", "main": "index.js" }',
    "node_modules/loose/index.js": "with ({}) {}\nexports.first = window.add();\nexports.add = function () { return window.add(); };\n",
    "src/loose.cjs": "exports.second = window.add();\n",
    "src/index.js": 'import { first, add } from "loose"; import { second } from "./loose.cjs"; out.push(first, second, window.add(), add(), window.size);\n',
  });
  assert.match(script, /bloodVideoModes/, "there must be two bundles");
  await outOf(script, [1, 2, 3, 4, 4]);
});

test("an error in the answer has the place of the call in the package", async (t) => {
  for (const loose of ["", "with ({}) {}\n"]) {
    const { script, map } = await build(t, {
      "node_modules/fails/package.json": '{ "name": "fails", "main": "index.js" }',
      "node_modules/fails/index.js": `${loose}exports.run = function () {\n  return [1, window.fail()];\n};\n`,
      "src/index.js": 'import { run } from "fails"; try { run(); } catch (error) { out.push(error.stack); }\n',
    });
    const positions = new SourceMap(JSON.parse(map) as SourceMapPayload);
    for (const run of Object.values(engines)) {
      const [stack] = JSON.parse(await run(BEFORE, script, "JSON.stringify(out)")) as [string];
      const places = [...stack.matchAll(/bundle\.js:(\d+):(\d+)/g)].map(([, line, column]) => {
        const entry = positions.findEntry(Number(line) - 1, Number(column) - 1);
        return "originalSource" in entry ? `${entry.originalSource}:${entry.originalLine + 1}` : "none";
      });
      const table = JSON.parse(/"__bloodVideoLines", \{ value: (\[.*?\]\]|\[\]), configurable/.exec(script)![1]!) as [number, number, string | null][];
      const line = Number([...stack.matchAll(/bundle\.js:(\d+):/g)][1]![1]);
      assert.equal(places[1], `node_modules/fails/index.js:${loose === "" ? 2 : 3}`, stack);
      assert.equal(table.find(([first, last]) => first <= line && line <= last)?.[2], "fails");
    }
  }
});
