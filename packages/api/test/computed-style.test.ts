// getComputedStyle() if the time follows the video. What Chrome says is in fixtures/computed/cases.ts, and compared there.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SheetNames } from "../src/sheet-names.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { type Case, CASES, NOT_CSS, STILL_CSS } from "./fixtures/computed/cases.ts";
import { PAGE_CASES } from "./fixtures/computed/page-cases.ts";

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
        pageBody: Says(plain, () => getComputedStyle(document.body).width),
        bodyWritingMode: Says(plain, () => [getComputedStyle(document.body).writingMode, window.getComputedStyle(document.body).getPropertyValue("writing-mode")]),
        bodyFlexDirection: Says(plain, () => [getComputedStyle(document.body).flexDirection, window.getComputedStyle(document.body, "").getPropertyValue("flex-direction")]),
        position: Says(plain, () => [getComputedStyle(document.documentElement).position, window.getComputedStyle(document.documentElement).getPropertyValue("position")]),
        bodyPosition: Says(plain, () => [getComputedStyle(document.body).position, window.getComputedStyle(document.body).getPropertyValue("Position")]),
        noCss: Says(plain, (element) => [element, document.body, document.documentElement].map((one) => { const computed = getComputedStyle(one); return ${JSON.stringify(NOT_CSS)}.filter((name) => name in computed || computed[name] !== undefined || computed.getPropertyValue(name) !== ""); })),
        ...Object.fromEntries(${JSON.stringify(STILL_CSS)}.flatMap((name) => [["css-" + name, Says(plain, (element) => getComputedStyle(element)[name])], ["body-" + name, Says(plain, () => getComputedStyle(document.body)[name])]])),
        pageCustom: Says(plain, () => getComputedStyle(document.documentElement).getPropertyValue("--x")),
        pageBefore: Says(plain, () => getComputedStyle(document.documentElement, "::before").writingMode),
        writingMode: Says(plain, () => [getComputedStyle(document.documentElement).writingMode, window.getComputedStyle(document.documentElement).getPropertyValue("writing-mode")]),
        flexDirection: Says(plain, () => [getComputedStyle(document.documentElement).flexDirection, window.getComputedStyle(document.documentElement, null).getPropertyValue("Flex-Direction")]),
        direction: Says(plain, () => [getComputedStyle(document.documentElement).direction, window.getComputedStyle(document.documentElement).getPropertyValue("direction")]),
        bodyDirection: Says(plain, () => [getComputedStyle(document.body).direction, window.getComputedStyle(document.body).getPropertyValue("DIRECTION")]),
        pageSize: Says(plain, () => [document.documentElement.clientWidth, document.documentElement.clientHeight]),
        pageScroll: Says(plain, () => document.documentElement.scrollHeight),
        pageWithStyle: Says((_, ref) => [h("style", { key: 1 }, ""), h("div", { key: 2, ref })], () => getComputedStyle(document.documentElement).writingMode),
        nothing: Says(plain, () => getComputedStyle(null).opacity),
        live: Says(plain, (element) => { const computed = getComputedStyle(element); const before = computed.opacity; element.style.opacity = "0.25"; const after = computed.opacity; element.style.opacity = ""; return [before, after, computed.opacity]; }),
        moves: Says((_, ref) => h("div", { ref, className: "t" }), (element) => { const first = getComputedStyle(element).opacity; element.style.opacity = "0.25"; element.style.opacity = ""; return [first, getComputedStyle(element).opacity]; }),
        withStyle: Says((_, ref) => [h("style", { key: 1 }, "div { opacity: 0.5 }"), h("div", { key: 2, ref })], (element) => getComputedStyle(element).opacity),
        color: Says(plain, (element) => { const computed = getComputedStyle(element); return [computed.backgroundColor, window.getComputedStyle(element).getPropertyValue("background-color")]; }),
        animation: Says(plain, (element) => { const computed = getComputedStyle(element); return [computed.animationName, window.getComputedStyle(element).getPropertyValue("Animation-Name"), computed.backgroundColor]; }),
        colorAgain: Says(plain, (element) => { const computed = getComputedStyle(element); const before = computed.backgroundColor; element.style.backgroundColor = "red"; return [before, computed.backgroundColor, computed.backgroundColor]; }),
        colorAndSize: Says(plain, (element) => [getComputedStyle(element).backgroundColor, element.offsetWidth]),
        colorOften: Says(plain, (element) => { for (let i = 0; i < 101; i++) { element.style.backgroundColor = "rgb(" + i + " 0 0)"; getComputedStyle(element).backgroundColor; } }),
        colorGone: () => { const frame = useCurrentFrame(); const ref = useRef(null), last = useRef(null); useLayoutEffect(() => { if (frame === 0) last.current = ref.current; else getComputedStyle(last.current).backgroundColor; }); return frame === 0 ? h("div", { ref }) : h("p", null, "x"); },
        /** It takes the colour of an element again whenever its class or its style changes. */
        colorWatched: () => {
          const frame = useCurrentFrame();
          const ref = useRef(null);
          const [color, setColor] = useState("nothing");
          useEffect(() => {
            const look = () => setColor(getComputedStyle(ref.current).backgroundColor);
            look();
            const observer = new MutationObserver(look);
            observer.observe(ref.current, { attributes: true, attributeFilter: ["class", "style"] });
            return () => observer.disconnect();
          }, []);
          return [h("div", { key: 1, ref, className: frame === 0 ? "a" : "b" }), h("p", { key: 2 }, color)];
        },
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
async function show(realm: Parameters<typeof load>[0], styles: string | null, composition: string, props: object = {}, frame = 0, renderer = "") {
  const host = await load(realm, `globalThis.bloodVideo = ${JSON.stringify({ time: "video", ...(styles === null ? {} : { styles }) })};\n${renderer}${script}`);
  const result = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame });
  const errors = result.diagnostics.filter(({ severity }) => severity === "error");
  const replayer = new Replayer();
  // What a question had does not come again in the message of the frame.
  if (renderer !== "") for (const changes of JSON.parse(realm.run("JSON.stringify(messages)")) as number[][]) replayer.apply(Uint8Array.from(changes));
  return { text: result.status === "frame" ? replayer.apply(result.bytes).tree().map(textOf).join("") : null, said: errors.map(({ code, feature }) => `${code} ${feature}`), why: errors.map(({ message }) => message).join() };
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
  assert.deepEqual(await refused("page"), ["BV3007 getComputedStyle(document.documentElement).opacity"]);
  assert.deepEqual(await refused("pageCustom"), ['BV3007 getComputedStyle(document.documentElement).getPropertyValue("--x")']);
  assert.deepEqual(await refused("pageBody"), ["BV3007 getComputedStyle(document.body).width"]);
  assert.deepEqual(await refused("pageBefore"), ["BV3007 getComputedStyle() of the page.writingMode"]);
  assert.deepEqual(await refused("pageScroll"), ["BV3007 document.documentElement.scrollHeight"]);
  assert.deepEqual(await refused("gone", 1), ["BV3007 getComputedStyle().opacity"]);
  assert.deepEqual(await show(bareRealm(), "", "nothing"), { text: '"TypeError"', said: [], why: "" });
});
test("it says of the page what Chrome says, or that it does not know", async () => {
  for (const [name, { sheet = "", writingMode = "horizontal-tb", flexDirection = "row", direction = "ltr", position = "static", unsure = [], body = {} }] of Object.entries(PAGE_CASES)) {
    const all = [
      ["writingMode", "writingMode", writingMode, "documentElement", unsure],
      ["flexDirection", "flexDirection", flexDirection, "documentElement", unsure],
      ["direction", "direction", direction, "documentElement", unsure],
      ["position", "position", position, "documentElement", unsure],
      ["bodyPosition", "position", body.position ?? "static", "body", body.unsure ?? []],
      ["bodyDirection", "direction", body.direction ?? "ltr", "body", body.unsure ?? []],
      ["bodyWritingMode", "writingMode", body.writingMode ?? "horizontal-tb", "body", body.unsure ?? []],
      ["bodyFlexDirection", "flexDirection", body.flexDirection ?? "row", "body", body.unsure ?? []],
    ] as const;
    for (const [scene, what, value, of, unknown] of all) {
      const { text, said } = await show(bareRealm(), sheet, scene);
      const wanted = unknown.includes(what) ? { text: '"Refusal"', said: [`BV3007 getComputedStyle(document.${of}).${what}`] } : { text: JSON.stringify([value, value]), said: [] };
      assert.deepEqual({ text, said }, wanted, `${scene}: ${name}`);
    }
    // The sheet and what is in the page never change the size. The composition is 6 by 4.
    assert.equal((await show(bareRealm(), sheet, "pageSize")).text, "[6,4]", name);
  }
});
test("a name that is no CSS property is not there, and one that could be a property is an error", async (t) => {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const realm of [bareRealm(), quickjs]) {
    const { text, said } = await show(realm, "", "noCss");
    assert.deepEqual({ text, said }, { text: "[[],[],[]]", said: [] });
  }
  for (const name of STILL_CSS) {
    assert.deepEqual((await show(bareRealm(), "", `css-${name}`)).said, [`BV3007 getComputedStyle().${name}`]);
    assert.deepEqual((await show(bareRealm(), "", `body-${name}`)).said, [`BV3007 getComputedStyle(document.body).${name}`]);
  }
});
test("a page whose style sheets are not known has a size, and its values are an error", async () => {
  assert.equal((await show(bareRealm(), null, "pageSize")).text, "[6,4]");
  const silent = await show(bareRealm(), null, "writingMode");
  assert.deepEqual(silent.said, ["BV3007 getComputedStyle(document.documentElement).writingMode"]);
  assert.match(silent.why, /which style sheets it has/);
  assert.match((await show(bareRealm(), "", "pageWithStyle")).why, /an element named style/);
});
test("it says what holds at the moment", async () => assert.equal((await show(bareRealm(), "", "live")).text, '["1","0.25","1"]'));
test("with a transition, a value that has changed is an error", async () => {
  assert.equal((await show(bareRealm(), ".t { color: red }", "moves")).text, '["1","1"]');
  assert.deepEqual((await show(bareRealm(), ".t { transition: all 1s }", "moves")).said, ["BV3007 getComputedStyle().opacity"]);
});
test("a <style> in the project, or a host that says nothing of its sheets, is an error", async () => {
  const own = await show(bareRealm(), "", "withStyle");
  assert.ok(own.said.includes("BV3007 getComputedStyle().opacity"));
  assert.equal(own.why, "the project has an element named style, and what is in it is not known here");
  const silent = await show(bareRealm(), null, "opacity");
  assert.deepEqual(silent.said, ["BV3007 getComputedStyle().opacity"]);
  assert.match(silent.why, /which style sheets it has/);
});

/** A renderer that answers with the number of the question. The real answers come from pkg/scene. */
const RENDERER = `
  globalThis.questions = [];
  globalThis.messages = [];
  const keep = (changes, ...rest) => { if (changes !== null) messages.push([...changes]); questions.push([changes !== null, ...rest]); };
  globalThis.answer = () => "color " + questions.length;
  globalThis.bloodVideo.computed = (changes, node, fonts, name) => { keep(changes, node, name); return answer(); };
  globalThis.bloodVideo.sizes = (changes) => { keep(changes, "size"); return Array(19).fill(7); };
`;
async function askColor(scene: string, more = "", realm = bareRealm(), frame = 0) {
  const result = await show(realm, "", scene, {}, frame, RENDERER + more);
  return { ...result, questions: JSON.parse(realm.run("JSON.stringify(questions)")) as [boolean, number | "size", string?][] };
}
test("the renderer says the background colour, in V8 and in QuickJS", async (t) => {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const realm of [bareRealm(), quickjs]) {
    const { text, said, questions } = await askColor("color", "", realm);
    assert.deepEqual({ text, said }, { text: '["color 1","color 1"]', said: [] });
    assert.equal(questions.length, 1, "one answer holds for both while nothing changes");
    assert.deepEqual([questions[0]![0], questions[0]![2]], [true, "background-color"]);
  }
});
test("the renderer says the names of the animations, which are not the colour", async () => {
  const { text, said, questions } = await askColor("animation");
  assert.deepEqual({ text, said }, { text: '["color 1","color 1","color 2"]', said: [] });
  assert.deepEqual(questions.map(([hasChanges, , name]) => [hasChanges, name]), [[true, "animation-name"], [false, "background-color"]]);
  assert.deepEqual((await show(bareRealm(), "", "animation")).said, ["BV3007 getComputedStyle().animationName"]);
});
test("after a change it is asked again, with the change", async () => {
  const { text, questions } = await askColor("colorAgain");
  assert.equal(text, '["color 1","color 2","color 2"]');
  assert.deepEqual(questions.map(([changes]) => changes), [true, true]);
});
test("a colour and a size of the same page need the changes only once", async () => {
  const { text, questions } = await askColor("colorAndSize");
  assert.equal(text, '["color 1",7]');
  assert.deepEqual(questions.map(([changes, node]) => [changes, node === "size"]), [[true, false], [false, true]]);
});
test("a MutationObserver can take the new colour", async () => {
  assert.equal((await askColor("colorWatched")).text, "color 1");
  const later = await askColor("colorWatched", "", bareRealm(), 1);
  assert.deepEqual([later.text, later.said, later.questions.length], ["color 2", [], 2]);
});
test("a colour that the renderer does not know is an error with its reason", async () => {
  const unknown = await askColor("color", 'answer = () => { throw new Error("it is between two others") };');
  assert.deepEqual(unknown.said, ["BV3007 getComputedStyle().backgroundColor"]);
  assert.match(unknown.why, /it is between two others/);
  for (const answer of ['""', "undefined", "7"]) {
    const { said, why } = await askColor("color", `answer = () => ${answer};`);
    assert.deepEqual(said, ["BV3007 getComputedStyle().backgroundColor"]);
    assert.match(why, /not answer in the expected form/);
  }
  assert.deepEqual((await askColor("colorGone", "", bareRealm(), 1)).said, ["BV3007 getComputedStyle().backgroundColor"]);
  const often = await askColor("colorOften");
  assert.deepEqual(often.said, ["BV3007 getComputedStyle().backgroundColor"]);
  assert.match(often.why, /asks for a computed style, more than 100 times/);
  const without = await show(bareRealm(), "", "color");
  assert.deepEqual(without.said, ["BV3007 getComputedStyle().backgroundColor"]);
  assert.match(without.why, /does not say which style an element has/);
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
