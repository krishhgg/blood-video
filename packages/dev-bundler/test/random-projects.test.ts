// Small projects made at random, against what their script really has and does. They mix what decides whether esbuild keeps a
// file: "sideEffects", files that are loaded later, CommonJS files in both modes, and packages that take parts of react-dom.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../src/bundle.ts";
import { engines, project } from "./run-bundle.ts";

/** Numbers from 0 to 1 that are the same for the same seed (mulberry32). */
const randomFrom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
};

interface Made {
  files: Record<string, string>;
  /** The names that are in the script if this package still uses a part of react-dom that needs a page. */
  uses: Map<string, string>;
}

function make(seed: number): Made {
  const random = randomFrom(seed);
  const chance = (part: number) => random() < part;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)] as T;
  const names = Array.from({ length: 3 + Math.floor(random() * 3) }, (_, index) => `p${index}`);
  const files: Made["files"] = { "package.json": '{ "type": "module" }' };
  const uses: Made["uses"] = new Map();
  for (const name of names) {
    const isCommonJs = chance(0.5);
    const type = isCommonJs || chance(0.4) ? "commonjs" : "module";
    const others = names.filter((other) => other !== name);
    const manifest = { name, type, main: "index.js", module: "index.js", ...(chance(isCommonJs ? 0.3 : 0.9) && { sideEffects: false }) };
    files[`node_modules/${name}/package.json`] = JSON.stringify(manifest);
    const portal = (file: string) => {
      if (!chance(0.2)) return "";
      const used = `USED_${name}_${file}`;
      uses.set(used, name);
      return chance(0.5) ? `import { createPortal } from "react-dom";\nglobalThis.${used} = createPortal;\n` : `import dom from "react-dom";\nglobalThis.${used} = dom;\n`;
    };
    if (isCommonJs) {
      const isStrict = chance(0.3);
      const later = chance(0.3) ? `exports.later = () => require("${pick(others)}");\n` : "";
      files[`node_modules/${name}/index.js`] = `${isStrict ? '"use strict";\n' : ""}(globalThis.modes ??= {}).${name} = [${isStrict}, (function () { return this === undefined; })()];\n${later}exports.${name} = 1;\n`;
    } else {
      const other = pick(others);
      const effect = chance(0.5) ? `import "${pick(others)}";\n` : "";
      const later = chance(0.4) ? `import * as all from "${other}";\nexport const later = [all, () => import("${other}")];\n` : "";
      files[`node_modules/${name}/index.js`] = `${portal("index")}export { ${name} } from "./value.js";\n${effect}${later}`;
      files[`node_modules/${name}/value.js`] = `${portal("value")}export const ${name} = 1;\n`;
    }
  }
  const lines = names.map((name) => pick(["", `import "${name}";\n`, `import "${name}";\n`, `import { ${name} } from "${name}";\nout.push(${name});\n`, `out.push(() => import("${name}"));\n`]));
  files["src/index.js"] = `globalThis.out = [];\n${lines.join("")}`;
  return { files, uses };
}

async function check(t: TestContext, seed: number): Promise<void> {
  const { files, uses } = make(seed);
  const root = project(t, files);
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage: join(import.meta.dirname, "api-double") });
  const about = `seed ${seed}`;
  assert.ok(result.ok, `${about}: ${JSON.stringify(result.diagnostics, null, 2)}`);
  const script = Buffer.from(result.files["bundle.js"]).toString();
  const modes = JSON.parse(await engines.V8("", script, "JSON.stringify(globalThis.modes ?? {})")) as Record<string, [boolean, boolean]>;
  for (const [name, [wanted, found]] of Object.entries(modes)) assert.equal(found, wanted, `${about}: strict mode in ${name}`);
  const users = new Set([...uses].filter(([used]) => script.includes(used)).map(([, name]) => name));
  const named = result.diagnostics.filter(({ code }) => code === "BV1006").flatMap(({ message }) => /^the package "(\w+)" /.exec(message)?.[1] ?? message);
  // Lists, so that a warning that comes twice is found too.
  assert.deepEqual(named.sort(), [...users].sort(), `${about}: who has the warning about react-dom`);
}

test("each file runs in its own mode, and exactly the packages that use a page have a warning", async (t) => {
  // Always the same 40. Among them are projects that failed for both reasons before.
  for (let seed = 20; seed < 60; seed++) await check(t, seed);
});
