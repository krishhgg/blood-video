// A project that has React 18 installed. fixtures/react-18/recorded.json holds the text that React 18.3.1 and 19.3.1 themselves drew
// for the same cases, both as production builds, with a small renderer of its own.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bundle } from "@blood-video/dev-bundler";
import { bareRealm, load, quickJsRealm } from "./bundle-host.ts";
import { ask, type ReplayedNode, Replayer } from "./engine-host.ts";

const folder = join(import.meta.dirname, "fixtures/react-18");
const { versions, ...recorded } = JSON.parse(readFileSync(join(folder, "recorded.json"), "utf8")) as Record<string, [with18: string, with19: string]>;

async function bundled(root: string) {
  const result = await bundle({ entry: join(root, "src/index.jsx") });
  if (!result.ok) assert.fail(JSON.stringify(result.diagnostics));
  return { script: new TextDecoder().decode(result.files["bundle.js"]), said: result.diagnostics.map(({ code, severity }) => `${severity} ${code}`) };
}
const textOf = (nodes: readonly ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children ?? [])).join("");
async function viewer(script: string, realm = bareRealm()) {
  const host = await load(realm, script);
  const replayer = new Replayer();
  return async (composition: string, frame = 0) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    assert.equal(result.status, "frame", composition);
    const tree = result.status === "frame" ? replayer.apply(result.bytes).tree() : [];
    return { tree, text: textOf(tree), found: result.diagnostics };
  };
}

/** docs/react-18.md names each of these. */
const DIFFERENT: Record<string, [text: string, ...said: string[]]> = {
  Late: ["late undefined", "warning BV3019 <Plain> defaultProps"],
  OldContext: ["undefined", "warning BV3019 <Reads> contextTypes"],
  BigintReturned: ["7"],
  PropsOfInside: ["text,size"],
};
const project = await bundled(folder);

test("createElement is only set and called as React's own, or the renderer would warn about style sheets in every such project", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-react-18-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(folder, root, { recursive: true });
  writeFileSync(join(root, "src/index.jsx"), `import { Composition, registerRoot } from "remotion"; registerRoot(() => <Composition id="A" component={() => <p />} width={6} height={4} fps={30} durationInFrames={9} />);`);
  const { script, said } = await bundled(root);
  assert.deepEqual(said, ["warning BV1015"]);
  assert.match(script, /\bimport_react\d*\.default\.createElement = /);
  // The renderer knows the names that esbuild gives to React: MAKERS in pkg/scene/src/sheet.blood. A name in quotes is not from react-18.ts.
  const other = /(?<!\bimport_react\d*(?:\.default)?\.|\bexports\.|")createElement/;
  assert.deepEqual(script.split("\n").filter((line) => other.test(line)), []);
});

test("a project with React 18 draws what React 18 draws", async () => {
  assert.deepEqual([versions, project.said], [["18.3.1", "19.3.1"], ["warning BV1015"]]);
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const show = await viewer(project.script, realm);
      for (const frame of [0, 3])
        for (const [name, [with18]] of Object.entries(recorded)) {
          const { text, found } = await show(name, frame);
          assert.deepEqual([text, ...found.map(({ severity, code, feature }) => `${severity} ${code} ${feature}`)], DIFFERENT[name] ?? [with18], `${name} in frame ${frame}`);
        }
    }
  } finally {
    quickjs.dispose();
  }
});

test("what is made anew keeps its place in the source", async () => {
  const show = await viewer(project.script);
  const lineOf = (file: string, text: string) => readFileSync(join(folder, "src", file), "utf8").split("\n").findIndex((line) => line.includes(text)) + 1;
  // A tag that lost a bigint, and a component that got a default.
  for (const name of ["Bigint", "BigintAmong"]) assert.equal(String((await show(name)).tree[0]!.source).replace(/:\d+$/, ""), `src/cases.jsx:${lineOf("cases.jsx", `${name}: () =>`)}`);
  const { text, found } = await show("Place");
  assert.deepEqual([text, found.map(({ code, source }) => [code, source?.file, source?.line])], ["default undefined", [["BV3019", "src/index.jsx", lineOf("index.jsx", "<Reports />")]]]);
});

test("the same project with React 19 installed draws what React 19 draws, whatever a package brings itself", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-react-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(folder, root, { recursive: true });
  const install = (version: string, inside = "") => {
    const to = join(root, "node_modules", inside, "react");
    cpSync(join(folder, "node_modules/react"), to, { recursive: true });
    writeFileSync(join(to, "package.json"), JSON.stringify({ name: "react", version }));
  };
  install("19.3.1");
  const with19 = await bundled(root);
  const show = await viewer(with19.script);
  assert.deepEqual(with19.said, []);
  for (const [name, [, expected]] of Object.entries(recorded)) assert.equal((await show(name)).text, expected, name);

  // As with Remotion 4.0.550, every package gets the React of the project. Its own copy is never in the output.
  install("18.3.1", "kept-kit/node_modules");
  assert.deepEqual(await bundled(root), with19);
  install("18.3.1");
  const with18 = await bundled(root);
  install("19.3.1", "kept-kit/node_modules");
  assert.deepEqual(await bundled(root), with18);
  assert.notEqual(with18.script, with19.script);
});
