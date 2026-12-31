// getComputedStyle() if the time follows the video. What Chrome says is in fixtures/computed/cases.ts, and compared there.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SheetNames } from "../src/sheet-names.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { type Case, CASES } from "./fixtures/computed/cases.ts";

const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
const script = await (async () => {
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.jsx"), `
      import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from "react";
      import { Composition, registerRoot, useCurrentFrame } from "remotion";
      const Says = (make, read) => (props) => {
        const ref = useRef(null);
        const [text, setText] = useState("nothing");
        useEffect(() => { let said; try { said = read(ref.current); } catch (error) { said = error.name; } setText(JSON.stringify(said)); }, []);
        return h("div", null, make(props, ref), h("p", null, text));
      };
      const make = ({ tag = "div", svg, className, style, attributes }, ref) => { const element = h(tag, { ref, className, style, ...attributes }); return svg ? h("svg", null, element) : element; };
      const plain = (_, ref) => h("div", { ref });
      const scenes = {
        transform: Says(make, (element) => [getComputedStyle(element).transform, window.getComputedStyle(element).getPropertyValue("transform")]),
        opacity: Says(make, (element) => [getComputedStyle(element).opacity, window.getComputedStyle(element, null).getPropertyValue("opacity")]),
        height: Says(plain, (element) => getComputedStyle(element).height),
        custom: Says(plain, (element) => getComputedStyle(element).getPropertyValue("--x")),
        before: Says(plain, (element) => getComputedStyle(element, "::before").opacity),
        list: Says(plain, (element) => ({ ...getComputedStyle(element) })),
        page: Says(plain, () => getComputedStyle(document.documentElement).opacity),
        nothing: Says(plain, () => getComputedStyle(null).opacity),
        live: Says(plain, (element) => { const computed = getComputedStyle(element); const before = computed.opacity; element.style.opacity = "0.25"; const after = computed.opacity; element.style.opacity = ""; return [before, after, computed.opacity]; }),
        moves: Says((_, ref) => h("div", { ref, className: "t" }), (element) => { const first = getComputedStyle(element).opacity; element.style.opacity = "0.25"; element.style.opacity = ""; return [first, getComputedStyle(element).opacity]; }),
        /** It has no value of its own first, and gets one in frame 1, or in an effect that writes before it reads. */
        begins: ({ name, value, writes }) => {
          const frame = useCurrentFrame(); const ref = useRef(null); const [text, setText] = useState("nothing");
          useLayoutEffect(() => { let said; try { if (writes) ref.current.style[name] = value; said = getComputedStyle(ref.current)[name]; } catch (error) { said = error.name; } setText(said); }, [frame]);
          return h("div", null, h("div", { ref, className: "t", style: writes || frame === 0 ? {} : { [name]: value } }), h("p", null, text));
        },
        /** An attribute of SVG gives it a value, which is gone in frame 1. */
        loses: () => {
          const frame = useCurrentFrame(); const ref = useRef(null); const [text, setText] = useState("nothing");
          useLayoutEffect(() => { let said; try { said = getComputedStyle(ref.current).opacity; } catch (error) { said = error.name; } setText(said); }, [frame]);
          return h("div", null, h("svg", null, h("circle", { ref, className: "t", ...(frame === 0 ? { opacity: 0.5 } : {}) })), h("p", null, text));
        },
        withStyle: Says((_, ref) => [h("style", { key: 1 }, "div { opacity: 0.5 }"), h("div", { key: 2, ref })], (element) => getComputedStyle(element).opacity),
        /** It is gone from the page when it is asked. */
        gone: () => { const frame = useCurrentFrame(); const ref = useRef(null), last = useRef(null); useLayoutEffect(() => { if (frame === 0) last.current = ref.current; else getComputedStyle(last.current).opacity; }); return frame === 0 ? h("div", { ref }) : h("p", null, "x"); },
      };
      const Root = () => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 60 }));
      registerRoot(Root);
    `);
    return await bundled(join(folder, "index.jsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
})();

const textOf = (node: ReplayedNode): string => (node.tag === "style" ? "" : (node.text ?? "") + (node.children ?? []).map(textOf).join(""));
async function show(realm: Parameters<typeof load>[0], styles: string | null, composition: string, props: object = {}, frame = 0) {
  const host = await load(realm, `globalThis.bloodVideo = ${JSON.stringify({ time: "video", ...(styles === null ? {} : { styles }) })};\n${script}`);
  const result = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame });
  const errors = result.diagnostics.filter(({ severity }) => severity === "error");
  return { text: result.status === "frame" ? new Replayer().apply(result.bytes).tree().map(textOf).join("") : null, said: errors.map(({ code, feature }) => `${code} ${feature}`), why: errors.map(({ message }) => message).join() };
}
const expected = (one: Case, name: "transform" | "opacity") =>
  one.unsure?.includes(name) ? { text: '"Refusal"', said: [`BV3007 getComputedStyle().${name}`] } : { text: JSON.stringify([one[name], one[name]]), said: [] };

test("it says what Chrome says, or that it does not know", async () => {
  for (const [name, one] of Object.entries(CASES)) {
    for (const what of ["transform", "opacity"] as const) {
      const { text, said } = await show(bareRealm(), one.sheet ?? "", what, one);
      assert.deepEqual({ text, said }, expected(one, what), `${what}: ${name}`);
    }
  }
});
test("it says the same in QuickJS", async () => {
  for (const name of ["plain", "an escaped class", "another escaped class", "a mouse", "a rule for its class", "in a text", "opacity with many digits"]) {
    const quickjs = await quickJsRealm();
    try {
      const { text, said } = await show(quickjs, CASES[name]!.sheet ?? "", "opacity", CASES[name]);
      assert.deepEqual({ text, said }, expected(CASES[name]!, "opacity"), name);
    } finally {
      quickjs.dispose();
    }
  }
});

test("everything else is an error with its name", async () => {
  const refused = async (scene: string, frame = 0) => (await show(bareRealm(), "", scene, {}, frame)).said;
  assert.deepEqual(await refused("height"), ["BV3007 getComputedStyle().height"]);
  assert.deepEqual(await refused("custom"), ['BV3007 getComputedStyle().getPropertyValue("--x")']);
  assert.deepEqual(await refused("before"), ['BV3007 getComputedStyle(element, "::before")']);
  assert.deepEqual(await refused("list"), ["BV3007 the list of what is in getComputedStyle()"]);
  assert.deepEqual(await refused("page"), ["BV3007 getComputedStyle() of the page.opacity"]);
  assert.deepEqual(await refused("gone", 1), ["BV3007 getComputedStyle().opacity"]);
  assert.deepEqual(await show(bareRealm(), "", "nothing"), { text: '"TypeError"', said: [], why: "" });
});
test("it says what holds at the moment", async () => assert.equal((await show(bareRealm(), "", "live")).text, '["1","0.25","1"]'));
test("with a transition, a value that has changed is an error", async () => {
  assert.equal((await show(bareRealm(), ".t { color: red }", "moves")).text, '["1","1"]');
  assert.deepEqual((await show(bareRealm(), ".t { transition: all 1s }", "moves")).said, ["BV3007 getComputedStyle().opacity"]);
});
test("with a transition, the first value of its own is an error too", async () => {
  // A transform from the style is known here only as "none", so without a transition there is another reason for the same error.
  for (const [name, value, first] of [["opacity", "0.25", "1"], ["transform", "none", "none"]] as const) {
    for (const writes of [false, true]) {
      const ask = (sheet: string, frame: number) => show(bareRealm(), sheet, "begins", { name, value, writes }, frame);
      const changed = writes ? 0 : 1;
      const { text, said, why } = await ask(`.t { transition: ${name} 1s }`, changed);
      assert.deepEqual({ text, said, why }, { text: "Refusal", said: [`BV3007 getComputedStyle().${name}`], why: "a transition may change it" }, `${name}, ${writes}`);
      const still = await ask(".t { color: red }", changed);
      assert.deepEqual([still.text, still.said], [value, []], `${name}, ${writes}`);
      if (!writes) assert.equal((await ask(`.t { transition: ${name} 1s }`, 0)).text, first);
    }
  }
});
test("with a transition, a value that was an attribute before is an error too", async () => {
  const { text, why } = await show(bareRealm(), ".t { transition: opacity 1s }", "loses", {}, 1);
  assert.equal(text, "Refusal");
  // The first reason is that of frame 0, where the attribute was still there.
  assert.match(why, /,a transition may change it$/);
  assert.equal((await show(bareRealm(), ".t { color: red }", "loses", {}, 1)).text, "1");
});
test("a <style> in the project, or a host that says nothing of its sheets, is an error", async () => {
  const own = await show(bareRealm(), "", "withStyle");
  assert.ok(own.said.includes("BV3007 getComputedStyle().opacity"));
  assert.equal(own.why, "the project has an element named style, and what is in it is not known here");
  const silent = await show(bareRealm(), null, "opacity");
  assert.deepEqual(silent.said, ["BV3007 getComputedStyle().opacity"]);
  assert.match(silent.why, /which style sheets it has/);
});

test("transitions and other sheets", () => {
  const names = (css: string) => new SheetNames(css, ["opacity", "transition"]);
  assert.equal(names(".a { transition: opacity 1s }").mayGive("transition", "div", "a"), true);
  assert.equal(names(".a { transition: opacity 1s }").mayGive("transition", "div", "b"), false);
  // Nobody knows what is in the other sheet.
  assert.equal(names('@import url("https://example.com/a.css"); .a { color: red }').mayGive("opacity", "div", "b"), true);
  // A sheet that ends in the middle.
  assert.equal(names(".a { opacity: 0.5").mayGive("opacity", "div", "a"), true);
  assert.equal(names(".a { color: red } } .b { opacity: 0.5 }").mayGive("opacity", "div", "b"), true);
  assert.equal(names("@scope (.a) { opacity: 0.5 }").mayGive("opacity", "div", "a"), true);
});
