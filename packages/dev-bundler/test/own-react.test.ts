import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../src/bundle.ts";

const modules = resolve(import.meta.dirname, "../../../node_modules");

/** What the bundler says if the installation gives the API package these versions. `needs` is what the API package asks for. */
async function said(t: TestContext, given: Record<string, string>, needs: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-own-react-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const api = join(folder, "api");
  cpSync(join(import.meta.dirname, "api-double"), api, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(api, "package.json"), "utf8")) as object;
  writeFileSync(join(api, "package.json"), JSON.stringify({ ...manifest, dependencies: needs }));
  mkdirSync(join(api, "node_modules"));
  for (const name of readdirSync(modules)) if (!(name in given)) symlinkSync(join(modules, name), join(api, "node_modules", name));
  for (const [name, version] of Object.entries(given)) {
    const at = join(api, "node_modules", name);
    cpSync(join(modules, name), at, { recursive: true, dereference: true });
    writeFileSync(join(at, "package.json"), JSON.stringify({ ...(JSON.parse(readFileSync(join(at, "package.json"), "utf8")) as object), version }));
  }
  const entry = join(folder, "project/src/index.js");
  mkdirSync(dirname(entry), { recursive: true });
  writeFileSync(join(folder, "project/package.json"), "{}");
  writeFileSync(entry, "globalThis.loaded = true;\n");
  const { ok, diagnostics } = await bundle({ entry, apiPackage: api });
  return { ok, said: diagnostics.map(({ code, severity, feature, message }) => `${code} ${severity} ${feature}: ${message}`), fix: diagnostics[0]?.fix };
}

test("a React that the project forces on our package stops the bundle", async (t) => {
  const needs = { react: "19.3.1", "react-reconciler": "0.34.0" };
  const message = (name: "react" | "react-reconciler", version: string) => `BV1015 error ${name} ${version}: Blood Video needs its own ${name} ${needs[name]}, and this installation gives it another one`;
  assert.deepEqual(await said(t, needs, needs), { ok: true, said: [], fix: undefined });
  for (const version of ["18.3.1", "19.2.0"]) {
    const { ok, said: list, fix } = await said(t, { react: version }, needs);
    assert.deepEqual([ok, list], [false, [message("react", version)]]);
    assert.match(fix!, /"overrides" \(npm, pnpm\) or "resolutions" \(Yarn\)/);
  }
  assert.deepEqual((await said(t, { "react-reconciler": "0.33.0" }, needs)).said, [message("react-reconciler", "0.33.0")]);
});

test("our React has the same name wherever the installation puts it", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-own-react-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  // Our API package, its React, and a link to that if there is one.
  const places: Record<string, [api: string, react: string, link?: string]> = {
    "beside it": ["film/api", "react"],
    "npm, if the project has another React": ["film/api", "film/node_modules/react"],
    pnpm: [".pnpm/film@1.0.0/node_modules/film/api", ".pnpm/react@19.3.1/node_modules/react", ".pnpm/film@1.0.0/node_modules/react"],
  };
  for (const [name, [api, react, link]] of Object.entries(places)) {
    const project = join(folder, name);
    const installed = join(project, "node_modules");
    cpSync(join(import.meta.dirname, "api-double"), join(installed, api), { recursive: true });
    cpSync(join(modules, "react"), join(installed, react), { recursive: true, dereference: true });
    if (link !== undefined) symlinkSync(join(installed, react), join(installed, link));
    mkdirSync(join(project, "src"));
    writeFileSync(join(project, "package.json"), "{}");
    writeFileSync(join(project, "src/index.js"), "globalThis.loaded = true;\n");
    const result = await bundle({ entry: join(project, "src/index.js"), apiPackage: join(installed, api) });
    assert.ok(result.ok, JSON.stringify(result.diagnostics));
    const names = result.inputs.map(({ path }) => path).filter((path) => path.startsWith("blood-video:npm/"));
    assert.ok(names.includes("blood-video:npm/react/jsx-runtime.js"), `${name}: ${names.join(" ")}`);
  }
});
