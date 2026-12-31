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
        withStyle: Says((_, ref) => [h("style", { key: 1 }, "div { opacity: 0.5 }"), h("div", { key: 2, ref })], (element) => getComputedStyle(element).opacity),
        color: Says(plain, (element) => { const computed = getComputedStyle(element); return [computed.backgroundColor, window.getComputedStyle(element).getPropertyValue("background-color")]; }),
        names: Says(plain, (element) => { const computed = getComputedStyle(element); return [computed.display, computed.animationName, computed.getPropertyValue("display"), computed.getPropertyValue("Animation-Name"), computed.backgroundColor]; }),
        display: Says(plain, (element) => getComputedStyle(element).display),
        animationName: Says(plain, (element) => getComputedStyle(element).animationName),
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
        /** Its listener stays until frame 2. */
        hears: ({ type = "animationend", options, value }) => {
          const frame = useCurrentFrame();
          const ref = useRef(null);
          useEffect(() => {
            if (frame >= 2) return;
            const element = ref.current, hear = value === undefined ? () => { throw new Error("called"); } : value;
            element.addEventListener(type, hear, options);
            element.addEventListener(type, hear, options);
            return () => element.removeEventListener(type, hear, options);
          }, [frame < 2]);
          return h("div", { ref }, "frame " + frame);
        },
        hearsAway: () => { const frame = useCurrentFrame(); const ref = useRef(null); useEffect(() => { ref.current.addEventListener("animationstart", () => {}); }, []); return frame === 0 ? h("div", { ref }) : h("p", null, "x"); },
        hearsUntil: () => { const frame = useCurrentFrame(); const ref = useRef(null); const [stop] = useState(() => new AbortController()); useEffect(() => { ref.current.addEventListener("animationstart", () => {}, { signal: stop.signal }); }, []); useEffect(() => { if (frame === 1) stop.abort(); }, [frame]); return h("div", { ref }, "x"); },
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
  assert.deepEqual(await refused("page"), ["BV3007 getComputedStyle() of the page.opacity"]);
  assert.deepEqual(await refused("gone", 1), ["BV3007 getComputedStyle().opacity"]);
  assert.deepEqual(await show(bareRealm(), "", "nothing"), { text: '"TypeError"', said: [], why: "" });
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
test("display and animation-name are asked for by their names, once each, and share the changes", async () => {
  const { text, said, questions } = await askColor("names");
  assert.deepEqual({ text, said }, { text: '["color 1","color 2","color 1","color 2","color 3"]', said: [] });
  assert.deepEqual(questions.map(([changes, , name]) => [changes, name]), [[true, "display"], [false, "animation-name"], [false, "background-color"]]);
  for (const scene of ["display", "animationName"]) {
    const { said: refused, why } = await askColor(scene, 'answer = () => { throw new Error("the element has no box") };');
    assert.deepEqual(refused, [`BV3007 getComputedStyle().${scene}`]);
    assert.match(why, /the element has no box/);
  }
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

test("a listener for an animation is taken while no animation runs, in V8 and in QuickJS", async (t) => {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const [realm, type] of [[quickjs, "animationstart"], [bareRealm(), "animationstart"], [bareRealm(), "animationiteration"], [bareRealm(), "animationend"], [bareRealm(), "animationcancel"]] as const) {
    const result = await show(realm, "", "hears", { type }, 1, RENDERER + 'answer = () => "none";');
    assert.deepEqual([result.text, result.said], ["frame 1", []]);
    const names = JSON.parse(realm.run("JSON.stringify(questions)")) as [boolean, number, string][];
    assert.deepEqual(names.map(([changes, , name]) => [changes, name]), [[true, "running animations"], [true, "running animations"]], "once for each frame");
  }
});
test("if an animation runs, the listener is an error that names both", async () => {
  // Also if it runs only in a frame that nobody asked for.
  for (const answer of ['() => "fade"', '() => (questions.length === 1 ? "fade" : "none")']) {
    const { said, why } = await askColor("hears", `answer = ${answer};`, bareRealm(), 1);
    assert.deepEqual(said, ['BV3006 div ref: addEventListener("animationend")']);
    assert.match(why, /animation fade runs in this element/);
  }
  const unknown = await askColor("hears", 'answer = () => { throw new Error("the page has an error") };');
  assert.deepEqual(unknown.said, ['BV3006 div ref: addEventListener("animationend")']);
  assert.match(unknown.why, /the page has an error/);
});
test("nobody is asked once the listener or the element is gone", async () => {
  const last = 'answer = () => (questions.length > COUNT ? "fade" : "none");';
  for (const [scene, count, frame] of [["hears", 2, 3], ["hearsAway", 1, 2], ["hearsUntil", 1, 2]] as const) {
    const { said, questions } = await askColor(scene, last.replace("COUNT", String(count)), bareRealm(), frame);
    assert.deepEqual([said, questions.length], [[], count], scene);
  }
});
test("other events, and a host that does not know the animations, stay an error when the listener is added", async () => {
  const transition = await show(bareRealm(), "", "hears", { type: "transitionend" }, 0, RENDERER);
  assert.deepEqual(transition.said, ['BV3006 div ref: addEventListener("transitionend")']);
  const without = await show(bareRealm(), "", "hears");
  assert.deepEqual(without.said, ['BV3006 div ref: addEventListener("animationend")']);
  assert.match(without.why, /may come in a browser/);
  const wrong = await show(bareRealm(), "", "hears", { value: 7 }, 0, RENDERER);
  assert.match(wrong.why, /needs a function or an object/);
  assert.deepEqual((await show(bareRealm(), "", "hears", { value: null }, 0, RENDERER)).said, []);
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
