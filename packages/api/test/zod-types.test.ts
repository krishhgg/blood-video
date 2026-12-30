// The types of @remotion/zod-types with the zod of the project. observed-zod-types.json holds what version 4.0.550 says to the same values.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "@blood-video/dev-bundler";
import { bareRealm, load, quickJsRealm } from "./bundle-host.ts";
import { frame, type ReplayedNode, Replayer } from "./engine-host.ts";

interface Observed {
  colorMessage: string;
  matrixMessage: string;
  matrixSizesTo36: number[];
  colors: string[];
  notColors: string[];
}
const observed: Observed = JSON.parse(readFileSync(new URL("observed-zod-types.json", import.meta.url), "utf8"));
const zod = dirname(createRequire(import.meta.url).resolve("zod/package.json"));

/** A project with zod 4, with zod 3, which version 4 still brings along as zod/v3, or without. */
function project(t: TestContext, code: string, version: 3 | 4 | null, app = "."): string {
  const root = mkdtempSync(join(tmpdir(), "blood-video-zod-types-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, app, "node_modules/zod");
  mkdirSync(folder, { recursive: true });
  if (version === null) rmSync(folder, { recursive: true });
  else {
    for (const part of version === 4 ? ["index.js", "v4"] : ["v3"]) cpSync(join(zod, part), join(folder, part), { recursive: true });
    writeFileSync(join(folder, "package.json"), JSON.stringify({ name: "zod", type: "module", exports: version === 4 ? "./index.js" : "./v3/index.js" }));
  }
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(
    join(root, app, "index.ts"),
    `// @ts-nocheck
    import { createElement } from "react";
    import { Composition, registerRoot } from "remotion";
    ${code}
    registerRoot(() => createElement(Composition, { id: "Shows", component: Shows, width: 6, height: 4, fps: 30, durationInFrames: 9 }));`,
  );
  return root;
}
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");

/** What the project shows, in V8 and in QuickJS. */
async function shown(root: string, app = "."): Promise<unknown[]> {
  const result = await bundle({ entry: join(root, app, "index.ts"), root });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const text = new TextDecoder().decode(result.files["bundle.js"]);
  const quickjs = await quickJsRealm();
  try {
    const all = [];
    for (const realm of [bareRealm(), quickjs]) {
      const { bytes, diagnostics } = await frame(await load(realm, text), "Shows", 0);
      assert.deepEqual(diagnostics, []);
      all.push(JSON.parse(textOf(new Replayer().apply(bytes).tree())));
    }
    return all;
  } finally {
    quickjs.dispose();
  }
}

/** Members of Object.prototype pass in Remotion, by accident as it seems. They are no colours. */
const NOT_HERE = ["constructor", "toString"];

for (const version of [4, 3] as const) {
  test(`says the same as version 4.0.550 to every recorded value, with zod ${version}`, async (t) => {
    const texts = [...observed.colors, ...observed.notColors];
    const root = project(t, `
      import { z } from "zod";
      import { zColor, zMatrix, zTextarea } from "@remotion/zod-types";
      const say = (schema, value) => { const { success, data, error } = schema.safeParse(value); return success ? [data] : error.issues.map(({ message }) => message).join(); };
      const texts = ${JSON.stringify(texts)};
      const Shows = () => createElement("p", null, JSON.stringify({
        colors: texts.map((text) => say(zColor(), text)),
        sizes: Array.from({ length: 37 }, (_, size) => say(zMatrix(), Array(size).fill(0.5))),
        texts: ["a\\nb", ""].map((text) => say(zTextarea(), text)),
        wrong: [zColor(), zTextarea(), zMatrix()].map((schema) => schema.safeParse(5).success),
        inside: z.object({ a: zColor().optional(), b: zColor().default("red"), c: zMatrix() }).parse({ c: [1] }),
        another: zColor() === zColor(),
      }));`, version);
    const isColor = (text: string) => observed.colors.includes(text) && !NOT_HERE.includes(text);
    const wanted = {
      colors: texts.map((text) => (isColor(text) ? [text] : observed.colorMessage)),
      sizes: Array.from({ length: 37 }, (_, size) => (observed.matrixSizesTo36.includes(size) ? [Array(size).fill(0.5)] : observed.matrixMessage)),
      texts: [["a\nb"], [""]],
      wrong: [false, false, false],
      inside: { b: "red", c: [1] },
      another: false,
    };
    assert.ok(NOT_HERE.every((text) => observed.colors.includes(text)));
    for (const one of await shown(root)) assert.deepEqual(one, wanted);
  });
}

test("takes the zod that the entry file gets, also in a workspace, and there is only one in the bundle", async (t) => {
  const root = project(t, `
    import { z } from "zod";
    import { zColor } from "@remotion/zod-types";
    const Shows = () => createElement("p", null, JSON.stringify([zColor() instanceof z.ZodType, z.string() instanceof z.ZodType]));`, 4, "apps/film");
  // Another one at the root of the workspace, which the film does not use.
  mkdirSync(join(root, "node_modules/zod"), { recursive: true });
  writeFileSync(join(root, "node_modules/zod/index.js"), 'throw new Error("not this one");');
  for (const one of await shown(root, "apps/film")) assert.deepEqual(one, [true, true]);
});

test("without zod, the error is about the import in the project and says what to install", async (t) => {
  const root = project(t, `
    import { zColor } from "@remotion/zod-types";
    const Shows = () => zColor();`, null);
  const result = await bundle({ entry: join(root, "index.ts") });
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.map(({ code, feature, source }) => [code, feature, source?.file, source?.line]), [["BV1004", "@remotion/zod-types", "index.ts", 5]]);
  assert.match(`${result.diagnostics[0]!.message} ${result.diagnostics[0]!.fix}`, /needs the package "zod".*Install "zod" where index\.ts/);
});

test("a zod that is linked from another folder works, also if only our file imports it", async (t) => {
  const folder = project(t, "", 4);
  const elsewhere = join(folder, "zod");
  renameSync(join(folder, "node_modules/zod"), elsewhere);
  const root = project(t, `
    import { zColor } from "@remotion/zod-types";
    const Shows = () => createElement("p", null, JSON.stringify(zColor().safeParse("red").success));`, null);
  mkdirSync(join(root, "node_modules"), { recursive: true });
  symlinkSync(elsewhere, join(root, "node_modules/zod"));
  for (const one of await shown(root)) assert.equal(one, true);
});
