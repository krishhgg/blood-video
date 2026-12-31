// What an <input> shows if React gives it other props, and what has the focus. The cases are in fixtures/fields/cases.mjs, and
// observed-fields.json has what Chrome showed.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer } from "./engine-host.ts";
// @ts-expect-error A plain script, because record.mjs gives it to Chrome too.
import { CASES } from "./fixtures/fields/cases.mjs";

type Case = { name: string; tag?: string; focus?: boolean; steps: [props: object, text: string, inChrome?: string][] };
const cases = CASES as Case[];

const scriptOf = async (body: string): Promise<string> => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, useLayoutEffect, useRef } from "react";
      import { Composition, registerRoot, useCurrentFrame } from "remotion";
      ${body}
      registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 9 })));
    `);
    return await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

async function show(script: string, composition: string, frames: number[]) {
  const host = await load(bareRealm(), script);
  const replayer = new Replayer();
  const out: { text: string; errors: string[] }[] = [];
  for (const frame of frames) {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const top = result.status === "frame" ? replayer.apply(result.bytes).tree()[0] : undefined;
    out.push({ text: new Map(top?.attributes).get("value") ?? "", errors: result.diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature }) => `${code} ${feature}`) });
  }
  return out;
}

test("the recording is of these cases, and Chrome shows what was expected", () => {
  const { seen } = JSON.parse(readFileSync(join(import.meta.dirname, "observed-fields.json"), "utf8")) as { seen: unknown[] };
  assert.deepEqual(seen, cases.map(({ name, focus = false, steps }) => ({ name, focus, texts: steps.map(([, text, inChrome]) => inChrome ?? text) })));
});

test("an <input> has the text that Chrome shows, or is refused", async () => {
  const body = `const scenes = Object.fromEntries(${JSON.stringify(cases)}.map(({ tag = "input", steps }, at) => ["case" + at, () => h(tag, steps[Math.min(useCurrentFrame(), steps.length - 1)][0])]));`;
  // Both ways of telling the time.
  for (const start of ["", `globalThis.bloodVideo = { time: "video" };\n`]) {
    const script = start + await scriptOf(body);
    for (const [at, { name, steps }] of cases.entries()) {
      const shown = await show(script, `case${at}`, [...steps.keys()]);
      for (const [step, [, text]] of steps.entries()) {
        if (text === "refused") assert.match(shown[step]!.errors.join(), /^BV3006 (<input> with another defaultValue|<(input|button) autoFocus>)$/, name);
        else assert.deepEqual(shown[step], { text, errors: [] }, `${name}, step ${step + 1}`);
      }
    }
  }
});

test("what a project does to an <input> through a ref is refused by name", async () => {
  const uses = { focus: "ref.focus()", select: "ref.select()", value: "ref.value = 'b'", read: "String(ref.value)", set: "ref.setAttribute('value', 'b')", remove: "ref.removeAttribute('value')" };
  const scenes = Object.entries(uses).map(([name, use]) => `${name}: () => { const box = useRef(null); useLayoutEffect(() => { const ref = box.current; ${use}; }, []); return h("input", { ref: box, defaultValue: "a" }); }`);
  const script = `globalThis.bloodVideo = { time: "video" };\n${await scriptOf(`const scenes = { ${scenes.join(", ")} };`)}`;
  const wanted: Record<string, string> = { focus: "focus", select: "select", value: "value", read: "value", set: 'setAttribute("value")', remove: 'removeAttribute("value")' };
  for (const name of Object.keys(uses)) assert.equal((await show(script, name, [0]))[0]!.errors[0], `BV3006 input ref: ${wanted[name]}`, name);
});
