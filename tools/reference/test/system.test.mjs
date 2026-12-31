import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO } from "../lib/files.mjs";
import { systemProblem } from "../lib/system.mjs";

const references = ["layout", "motion", "title-card"].map((name) => JSON.parse(readFileSync(join(REPO, "fixtures", name, "reference/linux-x64/environment.json"), "utf8")));
const [stored] = references;

test("all stored references come from one system and one Node", () => {
  for (const one of references) assert.equal(systemProblem(one, stored), null);
});

test("the workflows that record or compare use that system and that Node", () => {
  for (const name of ["reference", "remotion"]) {
    const text = readFileSync(join(REPO, `.github/workflows/${name}.yml`), "utf8");
    const all = (pattern) => [...text.matchAll(pattern)].map(([, value]) => value);
    const systems = all(/runs-on: *(\S+)/g);
    const nodes = all(/node-version: *"?([^"\s]+)/g);
    assert.ok(systems.length > 0 && nodes.length === systems.length);
    for (const one of systems) assert.equal(`Ubuntu ${one.replace("ubuntu-", "")}`, stored.linux.match(/^Ubuntu \d+\.\d+/)[0], name);
    for (const one of nodes) assert.equal(`v${one}`, stored.node, name);
  }
});

test("another Ubuntu or Node is named, a newer image of the same Ubuntu is fine, and other machines are not checked", () => {
  const newer = { ...stored, linux: "Ubuntu 26.04.1 LTS", node: "v22.24.0" };
  assert.match(systemProblem(newer, stored), /come from Ubuntu 24\.04 and Node v22\.23\.5, and this is Ubuntu 26\.04 and Node v22\.24\.0/);
  assert.match(systemProblem({ ...stored, node: "v22.24.0" }, stored), /come from Node v22\.23\.5, and this is Node v22\.24\.0/);
  assert.match(systemProblem({ ...stored, linux: null }, stored), /Ubuntu 24\.04, and this is null/);
  assert.equal(systemProblem({ ...stored, linux: "Ubuntu 24.04.6 LTS" }, stored), null);
  assert.equal(systemProblem({ ...newer, arch: "arm64" }, stored), null);
  assert.equal(systemProblem({ ...newer, platform: "darwin", linux: null }, stored), null);
});
