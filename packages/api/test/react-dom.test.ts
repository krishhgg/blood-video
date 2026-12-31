// react-dom without a page: what is only imported does no harm, and what is used is reported.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { bundle } from "@blood-video/dev-bundler";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/react-dom/src/index.tsx"));

const attempt = (run: () => unknown) => {
  try {
    return run();
  } catch (error) {
    return error;
  }
};

async function inBoth(run: (show: (composition: string, frame?: number) => Promise<unknown[]>) => Promise<void>) {
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const host = await load(realm, script);
      const replayer = new Replayer();
      await run(async (composition, frame = 0) => {
        const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
        const node = result.status === "frame" ? replayer.apply(result.bytes).tree()[0]?.children?.[0] : undefined;
        const text = node?.text ?? node?.children?.map((child) => child.text).join("") ?? null;
        return [text, ...result.diagnostics.map(({ severity, code, feature, message, source }) => {
          const place = source ? `${source.file}:${source.line}:${source.column} ` : "";
          return `${place}${severity} ${code} ${feature}${/ The npm package ".*" calls it$/.exec(message)?.[0] ?? ""}`;
        })];
      });
    }
  } finally {
    quickjs.dispose();
  }
}

test("a package that imports createPortal and createRoot works while it does not call them", () =>
  inBoth(async (show) => {
    for (const frame of [3, 0]) assert.deepEqual(await show("Unused", frame), [`frame ${frame}`]);
    assert.deepEqual(await show("Hints"), [",,,"]);
    assert.deepEqual(await show("Version"), ["true"]);
    assert.deepEqual(await show("Dropped"), ["still here"]);
  }));

test("a portal is an error with the nearest place that the project has written, also if the project catches it", () =>
  inBoth(async (show) => {
    const portal = "error BV1006 react-dom: createPortal";
    for (let count = 0; count < 2; count++) {
      assert.deepEqual(await show("Own"), [null, `src/index.tsx:13:3 ${portal}`]);
      assert.deepEqual(await show("OwnText"), [null, `src/index.tsx:24:7 ${portal}`]);
      assert.deepEqual(await show("OfPackage"), [null, `src/index.tsx:28:5 ${portal} The npm package "test-portal" calls it`]);
      assert.equal((await show("Caught")).at(-1), `src/index.tsx:13:3 ${portal}`);
      assert.deepEqual(await show("Unused"), ["frame 0"]);
    }
  }));

test("another part that needs a page is an error when it is called", () =>
  inBoth(async (show) => {
    assert.deepEqual(await show("Form"), [null, 'error BV1006 react-dom: requestFormReset The npm package "test-portal" calls it']);
    assert.deepEqual(await show("Root"), [null, 'error BV1006 react-dom/client: createRoot The npm package "test-portal" calls it']);
    assert.deepEqual(await show("Preinit"), [null, "error BV1006 react-dom: preinit"]);
  }));

test("what a package leaves out without a word because there is no window has a warning from the bundler", async (t) => {
  const none = 'typeof window === "undefined" ? null :';
  const data = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
  const guarded = `import { createPortal } from "react-dom";\nexport default () => ${none} createPortal("hi", document.body);\n`;
  const names = 'the package "silent"';
  const cases: [name: string, files: Record<string, string>, warning: string[]][] = [
    ["another name", { "index.js": `import { p } from "./names.js";\nexport default () => ${none} p("hi", document.body);\n`, "names.js": 'export { createPortal as p } from "react-dom";\n' }, ["react-dom: createPortal", names]],
    ["a namespace through another file", { "index.js": `import { dom } from "./names.js";\nexport default () => ${none} dom.createPortal("hi", document.body);\n`, "names.js": 'import * as dom from "react-dom";\nexport { dom };\n' }, ["react-dom", names]],
    ["a computed name", { "index.js": `import dom from "react-dom";\nexport default () => ${none} dom["create" + "Portal"]("hi", document.body);\n` }, ["react-dom", names]],
    ["a data: URL", { "index.js": `export { default } from ${JSON.stringify(data(guarded))};\n` }, ["react-dom: createPortal", names]],
    ["a data: URL of the project", { "../../src/silent.js": `export { default } from ${JSON.stringify(data(guarded))};\n` }, ["react-dom: createPortal", "a data: URL in this file"]],
    ["a root of its own", { "index.js": 'import { createRoot } from "react-dom/client";\nexport default () => {\n  if (typeof window !== "undefined") createRoot(document.body).render("hi");\n  return null;\n};\n' }, ["react-dom/client: createRoot", names]],
    ["the state of a form", { "index.js": 'import { useFormStatus } from "react-dom";\nconst Status = () => String(useFormStatus().pending);\nexport default typeof window === "undefined" ? () => null : Status;\n' }, ["react-dom: useFormStatus", names]],
    ["a live button beside it", { "index.js": `${guarded.replace("default", "const Dialog =")}export default () => null;\n` }, []],
  ];
  await Promise.all(
    cases.map(async ([name, files, expected]) => {
      const root = realpathSync(mkdtempSync(join(tmpdir(), "blood-video-test-")));
      t.after(() => rmSync(root, { recursive: true, force: true }));
      const own = "../../src/silent.js" in files;
      const all = {
        "package.json": "{}",
        "src/index.js": `import { Composition, registerRoot } from "remotion";\nimport Silent from ${own ? '"./silent.js"' : '"silent"'};\nregisterRoot(() => <Composition id="A" component={() => <p><Silent /></p>} width={6} height={4} fps={30} durationInFrames={1} />);\n`,
        "node_modules/silent/package.json": '{ "name": "silent", "type": "module", "main": "index.js", "sideEffects": false }',
        ...Object.fromEntries(Object.entries(files).map(([path, text]) => [join("node_modules/silent", path), text])),
      };
      for (const [path, text] of Object.entries(all)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
      }
      const result = await bundle({ entry: join(root, "src/index.js"), root });
      assert.ok(result.ok, name);
      const host = await load(bareRealm(), new TextDecoder().decode(result.files["bundle.js"]));
      const frame = await ask(host, { kind: "frame", composition: "A", props: "{}", frame: 0 });
      assert.ok(frame.status === "frame", name);
      // The frame is empty and has no error, so the warning is all that says so.
      assert.deepEqual([new Replayer().apply(frame.bytes).tree()[0]?.children?.[0]?.children ?? [], frame.diagnostics], [[], []], name);
      assert.deepEqual(result.diagnostics.map(({ code, severity }) => `${severity} ${code}`), expected.length === 0 ? [] : ["warning BV1006"], name);
      const [warning] = result.diagnostics;
      if (warning) assert.deepEqual([warning.feature, warning.message.startsWith(expected[1] ?? "?")], [expected[0], true], name);
    }),
  );
});

test("the parts that the bundler is told about are the ones that need a page", async () => {
  const { bloodVideo } = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as { bloodVideo: { needsPage: Record<string, string[]> } };
  const [ours, client] = [await import("../src/react-dom.ts"), await import("../src/react-dom-client.ts")];
  const fails = (from: object) => Object.entries(from).filter(([, value]) => typeof value === "function" && /there is no page here/.test(String(attempt(value as () => unknown)))).map(([name]) => name);
  assert.deepEqual(["createPortal", ...fails(ours.default)], bloodVideo.needsPage["react-dom"]);
  assert.deepEqual(fails(client.default), bloodVideo.needsPage["react-dom/client"]);
});

test("each documented name of the npm package is there, in both forms", async () => {
  const [ours, client] = [await import("../src/react-dom.ts"), await import("../src/react-dom-client.ts")];
  // A new version of React that adds a name fails here. These two are not in its documentation.
  const others = ["__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE", "browser", "default", "module.exports"];
  const names = (from: object) => Object.keys(from).filter((name) => !others.includes(name)).sort();
  assert.deepEqual(names(ours.default), names(ReactDOM));
  assert.deepEqual(names(client.default), names(ReactDOMClient));
  for (const [name, value] of Object.entries(ours.default)) assert.equal(Reflect.get(ours, name), value, name);
  for (const [name, value] of Object.entries(client.default)) assert.equal(Reflect.get(client, name), value, name);
});
