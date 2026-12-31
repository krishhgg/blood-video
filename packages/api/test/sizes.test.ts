// Sizes behind refs. The layout here is made up, with numbers that show which tree it was asked about: only the way from an element to the
// host and back is tested. The real numbers come from pkg/scene.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, type Host, Replayer, type ReplayedNode } from "./engine-host.ts";

const scriptOf = async (body: string): Promise<string> => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from "react";
      import { Composition, continueRender, delayRender, registerRoot, staticFile, useCurrentFrame } from "remotion";
      ${body}
      registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 100 })));
    `);
    return await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

/**
 * In the realm of the bundle, as pkg/js is. It keeps every question. `width` of the answer is the width in the style of the element, and `x`
 * is the number of the question, so it needs the operations. The test applies them afterwards, with its own reader.
 */
const LAYOUT = `
  globalThis.questions = [];
  globalThis.refuses = null;
  const sizes = (changes, node, fonts) => {
    questions.push({ changes: changes && [...changes], node, fonts });
    if (refuses) throw new Error(refuses);
    const at = questions.length;
    return [at, 2, 3.5, 4.25, 5, 6, 7, 8, -1, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
  };
`;
const HOST = `${LAYOUT}globalThis.bloodVideo = { time: "video", sizes };\n`;

type Question = { changes: number[] | null; node: number; fonts: string };
type Realm = ReturnType<typeof bareRealm>;
const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
/** Applies the questions of each frame before its message, as a renderer does. */
function viewer(host: Host, realm: Realm) {
  const replayer = new Replayer();
  let seen = 0;
  return async (composition: string, frame: number) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const questions = (JSON.parse(realm.run("JSON.stringify(questions)")) as Question[]).slice(seen);
    seen += questions.length;
    const trees = questions.map(({ changes }) => (changes === null ? null : replayer.apply(Uint8Array.from(changes)).tree()));
    const tree = result.status === "frame" ? replayer.apply(result.bytes).tree() : null;
    const errors = result.diagnostics.filter(({ severity }) => severity === "error");
    return { status: result.status, tree, text: tree?.map(textOf).join(""), questions, trees, ops: replayer.ops, errors: errors.map(({ code, feature }) => `${code} ${feature}`), messages: errors.map(({ message }) => message) };
  };
}
const open = async (script: string, before = HOST, realm: Realm = bareRealm()) => viewer(await load(realm, before + script), realm);

test("an element says what the layout answers, in V8 and in QuickJS", async (t) => {
  const script = await scriptOf(`
    const names = ["offsetLeft", "offsetTop", "offsetWidth", "offsetHeight", "clientLeft", "clientTop", "clientWidth", "clientHeight"];
    const scenes = { One: () => {
      const ref = useRef(null);
      const [said, setSaid] = useState("nothing");
      useLayoutEffect(() => {
        const rect = ref.current.getBoundingClientRect();
        setSaid(JSON.stringify([names.map((name) => ref.current[name]), rect, { ...rect }]));
      }, []);
      return h("div", { ref }, said);
    } };`);
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const realm of [bareRealm(), quickjs]) {
    const { text, questions, errors } = await (await open(script, HOST, realm))("One", 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(JSON.parse(text!), [[5, 6, 7, 8, 9, 10, 11, 12], { x: 1, y: 2, width: 3.5, height: 4.25, top: 2, right: 4.5, bottom: 6.25, left: 1 }, {}]);
    assert.equal(questions.length, 1, "one answer holds for all of them while nothing changes");
  }
});

test("the layout has every change up to the question, and the message of the frame only the rest", async () => {
  const script = await scriptOf(`
    const scenes = { One: () => {
      const frame = useCurrentFrame();
      const a = useRef(null), b = useRef(null);
      useLayoutEffect(() => {
        a.current.style.width = frame + 10 + "px";
        const first = a.current.offsetWidth;
        b.current.offsetWidth;
        b.current.textContent = "b" + frame;
        a.current.offsetWidth;
        a.current.style.height = "1px";
      }, [frame]);
      return h("main", null, h("i", { ref: a }), h("b", { ref: b }));
    } };`);
  const show = await open(script);
  for (const frame of [0, 1, 2]) {
    const { questions, trees, tree, errors } = await show("One", frame);
    assert.deepEqual(errors, []);
    assert.deepEqual(questions.map(({ changes }) => changes !== null), [true, false, true]);
    const shown = (nodes: ReplayedNode[] | null | undefined) => nodes!.flatMap(({ children }) => children!.map((node) => [node.style!.map((one) => one.join(":")).join(";"), textOf(node)]));
    const height = frame === 0 ? "" : ";height:1px";
    assert.deepEqual(shown(trees[0]), [[`width:${frame + 10}px${height}`, ""], ["", frame === 0 ? "" : `b${frame - 1}`]]);
    assert.deepEqual(shown(trees[2]), [[`width:${frame + 10}px${height}`, ""], ["", `b${frame}`]]);
    assert.deepEqual(shown(tree), [[`width:${frame + 10}px;height:1px`, ""], ["", `b${frame}`]]);
  }
});

test("a size has the animations of the moment in which it is asked for, also right after one was cancelled", async () => {
  const script = await scriptOf(`
    const scenes = { One: () => {
      const frame = useCurrentFrame();
      const a = useRef(null), running = useRef(null);
      useLayoutEffect(() => {
        if (frame === 0) running.current = a.current.animate({ transform: ["scale(0)", "scale(1)"] }, { duration: 100 });
        if (frame !== 1) return;
        a.current.offsetWidth;
        running.current.cancel();
        a.current.offsetWidth;
        a.current.style.transform = "none";
        a.current.offsetWidth;
      }, [frame]);
      return h("i", { ref: a, style: { transform: "scale(0.5)" } });
    } };`);
  const show = await open(script);
  await show("One", 0);
  const { questions, trees, tree, errors } = await show("One", 1);
  assert.deepEqual(errors, []);
  assert.equal(questions.length, 3);
  const scales = [...trees, tree].map((nodes) => (nodes === null ? "no change" : nodes[0]!.style!.map((one) => one.join(":")).join(";")));
  assert.match(scales[0]!, /^transform:scale\(0\.3333/);
  assert.deepEqual(scales.slice(1), ["transform:scale(0.5)", "transform:none", "transform:none"]);
});

test("a frame is the same, whichever frames were asked for before it", async () => {
  const script = await scriptOf(`
    const scenes = { Grows: () => {
      const frame = useCurrentFrame();
      const ref = useRef(null);
      const [sum, setSum] = useState(0);
      useEffect(() => setSum((sum) => sum + ref.current.getBoundingClientRect().x), [frame]);
      return h("p", { ref, title: "t" + frame }, sum);
    } };`);
  const each = await open(script);
  let last;
  for (let frame = 0; frame <= 5; frame++) last = await each("Grows", frame);
  const alone = await (await open(script))("Grows", 5);
  assert.deepEqual([alone.tree, alone.errors, alone.text], [last!.tree, [], "21"]);
});

test("an element that is not in the page has no size, and the layout is not asked", async () => {
  const script = await scriptOf(`
    const scenes = { Gone: () => {
      const frame = useCurrentFrame();
      const kept = useRef(null);
      const [said, setSaid] = useState("");
      useEffect(() => { if (frame === 1) setSaid(kept.current.offsetWidth + " " + kept.current.getBoundingClientRect().width); }, [frame]);
      return h("main", null, frame === 0 && h("i", { ref: (node) => { if (node) kept.current = node; } }), said);
    } };`);
  const { text, questions, errors } = await (await open(script))("Gone", 1);
  assert.deepEqual([text, questions.length, errors], ["0 0", 0, []]);
});

test("a size that is not certain fails the frame, also if the project catches the error", async () => {
  const script = await scriptOf(`
    const Asks = (run) => () => { const ref = useRef(null); useLayoutEffect(() => { try { run(ref.current); } catch {} }, []); return h("p", { ref }, "x"); };
    const Cleans = () => { const ref = useRef(null); useLayoutEffect(() => { const node = ref.current; return () => { try { node.offsetWidth; } catch {} }; }, [useCurrentFrame()]); return h("p", { ref }, useCurrentFrame()); };
    const scenes = {
      Width: Asks((node) => node.offsetWidth),
      Often: Asks((node) => { for (let i = 0; i < 101; i++) { node.style.width = i + 1 + "px"; node.offsetWidth; } }),
      Enough: Asks((node) => { for (let i = 0; i < 100; i++) { node.style.width = i + 1 + "px"; node.offsetWidth; } }),
      Each: () => { const frame = useCurrentFrame(); const ref = useRef(null); useLayoutEffect(() => { for (let i = 0; i < 60; i++) { ref.current.style.width = i + 1 + "px"; ref.current.offsetWidth; } }, [frame]); return h("p", { ref }); },
      Scroll: Asks((node) => node.scrollWidth),
      Svg: () => { const ref = useRef(null); useLayoutEffect(() => { try { ref.current.clientWidth; } catch {} }, []); return h("svg", { ref }); },
      Cleans,
    };`);
  const one = async (scene: string, before = HOST, frame = 0) => (await open(script, before))(scene, frame);
  const refused = await one("Width", HOST.replace("refuses = null", 'refuses = "float is not supported"'));
  assert.deepEqual([refused.errors, refused.messages], [["BV3036 p ref: offsetWidth"], ["the layout cannot say it: float is not supported"]]);
  const often = await one("Often");
  assert.deepEqual([often.errors, often.questions.length], [["BV3036 p ref: offsetWidth"], 100]);
  assert.deepEqual((await one("Enough")).errors, []);
  const each = await one("Each", HOST, 2);
  assert.deepEqual([each.errors, each.questions.length], [[], 180], "each frame has a count of its own");
  assert.deepEqual((await one("Scroll")).errors, ["BV3006 p ref: scrollWidth"]);
  assert.deepEqual((await one("Svg")).errors, ["BV3006 svg ref: clientWidth"]);
  assert.deepEqual((await one("Cleans", HOST, 1)).errors, ["BV3036 p ref: offsetWidth"]);
  assert.deepEqual((await one("Width", HOST.replace("return [at, 2,", "return ["))).errors, ["BV3036 p ref: offsetWidth"]);
  // A host without a layout, and frames in any order.
  assert.deepEqual((await one("Width", `${LAYOUT}globalThis.bloodVideo = { time: "video" };\n`)).errors, ["BV3006 p ref: offsetWidth"]);
  assert.match((await one("Width", `${LAYOUT}globalThis.bloodVideo = { sizes };\n`)).errors.join(), /^BV3006 /);
});

test("a problem that is gone in the picture still counts if a size was asked for while it was there", async () => {
  const script = await scriptOf(`
    const scenes = { Hidden: () => {
      const ref = useRef(null);
      const [isBad, setBad] = useState(true);
      useLayoutEffect(() => { ref.current.offsetWidth; setBad(false); }, []);
      return h("main", { ref }, isBad ? h("p", { style: { width: NaN } }) : null);
    } };`);
  assert.equal((await (await open(script))("Hidden", 0)).errors.length, 1);
});

test("a font that is ready asks the layout again, with all fonts that are ready", async () => {
  const script = await scriptOf(`
    const scenes = { Font: () => {
      const ref = useRef(null);
      const [handle] = useState(() => delayRender("font"));
      useEffect(() => {
        const node = ref.current;
        node.offsetWidth;
        const face = new FontFace("Own", "url(" + staticFile("own.woff2") + ")");
        face.load().then(() => { document.fonts.add(face); node.offsetWidth; continueRender(handle); });
      }, []);
      return h("p", { ref, style: { fontFamily: "Own" } }, "x");
    } };`);
  const { questions, errors } = await (await open(script))("Font", 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(questions.map(({ changes, fonts }) => [changes !== null, (JSON.parse(fonts) as { family: string }[]).map(({ family }) => family)]), [[true, []], [false, ["Own"]]]);
});

test("the page says how far it reaches, as the layout answers", async () => {
  const script = await scriptOf(`
    const Asks = (read) => () => {
      const ref = useRef(null);
      const [said, setSaid] = useState("nothing");
      useLayoutEffect(() => setSaid(JSON.stringify(read(ref.current))), []);
      return h("p", { ref }, said);
    };
    const page = document.documentElement;
    const scenes = {
      Both: Asks(() => [page.scrollWidth, page.scrollHeight, document.scrollingElement.scrollHeight, page.clientHeight]),
      Changed: Asks((node) => { const before = page.scrollHeight; node.style.width = "3px"; return [before, page.scrollHeight, page.scrollWidth]; }),
      WithSize: Asks((node) => [node.offsetWidth, page.scrollHeight]),
      Often: Asks((node) => { for (let i = 0; i < 101; i++) { node.style.width = i + "px"; page.scrollHeight; } }),
      Writes: Asks(() => { page.scrollHeight = 5; return page.scrollHeight; }),
      InBody: Asks(() => { document.body.appendChild(document.createElement("div")); return page.scrollHeight; }),
      Narrow: Asks(() => page.scrollWidth),
    };`);
  const host = (answer: string): string => `${LAYOUT}
    const pageScroll = (changes, fonts) => {
      questions.push({ changes: changes && [...changes], node: -1, fonts });
      return ${answer};
    };
    globalThis.bloodVideo = { time: "video", sizes, pageScroll };\n`;
  const one = async (name: string, answer = "[60, 40 + questions.length]") => (await open(script, host(answer)))(name, 0);
  assert.equal((await one("Both")).text, "[60,41,41,4]");
  const changed = await one("Changed");
  assert.deepEqual([changed.text, changed.questions.length], ["[41,42,60]", 2]);
  const withSize = await one("WithSize");
  assert.deepEqual([withSize.text, withSize.questions.map(({ changes }) => changes === null)], ["[7,42]", [false, true]]);
  assert.deepEqual((await one("Often")).errors, ["BV3007 document.documentElement.scrollHeight"]);
  assert.deepEqual((await one("Writes")).errors, ["BV3007 document.documentElement.scrollHeight"]);
  assert.deepEqual((await one("InBody")).errors, ["BV3007 document.documentElement.scrollHeight"]);
  // It knows the height, and not the width.
  assert.equal((await one("Changed", "[-1, 9]")).errors[0], "BV3007 document.documentElement.scrollWidth");
  assert.deepEqual((await one("Narrow", "[-1, 9]")).errors, ["BV3007 document.documentElement.scrollWidth"]);
  assert.deepEqual((await one("Narrow", "[6]")).errors, ["BV3007 document.documentElement.scrollWidth"]);
  assert.deepEqual((await (await open(script))("Narrow", 0)).errors, ["BV3007 document.documentElement.scrollWidth"]);
});
