// An empty <div> that a script puts into <body>, if the time follows the video. Whatever could be seen of it is an error.
// What Chrome answers is in fixtures/window/questions.ts, and what is seen there in fixtures/body/styles.ts.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { SEEN, TOO_CAREFUL, UNSEEN } from "./fixtures/body/styles.ts";

const PLACE = "overflow:hidden; position:fixed; height:100%; top:0; left:0; right:0; bottom:0; pointer-events:none; z-index:2147483647";
const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
const script = await (async () => {
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.jsx"), `
      import { createElement as h, useEffect, useRef, useState } from "react";
      import { Composition, registerRoot, useCurrentFrame } from "remotion";
      const make = (style, tag = "div") => { const box = document.createElement(tag); box.setAttribute("id", "box"); box.setAttribute("style", style); document.body.appendChild(box); return box; };
      const scenes = {
        /** As code does that draws something on a click: the box comes once, whoever asks first, and goes at the end. */
        once: () => {
          const frame = useCurrentFrame();
          useEffect(() => { const box = document.getElementById("box") ?? make(${JSON.stringify(PLACE)}); return () => box.remove(); }, []);
          return h("p", null, frame);
        },
        /** The box is there from frame 0, and in frame 2 the code changes it. */
        later: ({ code, back }) => {
          const frame = useCurrentFrame(); const box = useRef(null);
          useEffect(() => { box.current = make(${JSON.stringify(PLACE)}); }, []);
          useEffect(() => { if (frame === 2) changes[code](box.current); if (frame === 3 && back) changes[back](box.current); });
          return h("p", null, frame);
        },
        styled: ({ styles }) => { useEffect(() => { for (const style of styles) make("position: fixed; top: 1px; width: 5px; height: 5px;" + style); }, []); return h("p", null, "x"); },
        /** In the same frame, so nobody sees it. */
        gone: () => { useEffect(() => { const box = make("background: red"); box.textContent = "x"; box.remove(); }, []); return h("p", null, "x"); },
        /** An element that React renders. */
        ofReact: () => { const ref = useRef(null); useEffect(() => void document.body.appendChild(ref.current), []); return h("div", { ref }); },
        page: () => { useEffect(() => void document.body.appendChild(document.documentElement), []); return h("p", null, "x"); },
        tag: ({ tag }) => { useEffect(() => void make("position: fixed", tag), []); return h("p", null, "x"); },
        /** The one of the project comes first in the page. */
        first: () => { const ref = useRef(null); const [text, setText] = useState(""); useEffect(() => { make("position: fixed"); setText(String(document.getElementById("box") === ref.current)); }, []); return h("p", { ref, id: "box" }, text); },
        size: () => { useEffect(() => void make("position: fixed").getBoundingClientRect(), []); return h("p", null, "x"); },
        computed: () => { useEffect(() => void getComputedStyle(make("position: fixed")).backgroundColor, []); return h("p", null, "x"); },
        withStyle: () => { useEffect(() => void make("position: fixed"), []); return h("style", null, "div { background: red }"); },
      };
      const changes = {
        text: (box) => { box.textContent = "x"; }, noText: (box) => { box.textContent = ""; },
        html: (box) => { box.innerHTML = "<b>x</b>"; }, image: (box) => { box.innerHTML = "<img src=a.png>"; }, img: (box) => { box.appendChild(document.createElement("img")); },
        background: (box) => { box.style.background = "red"; }, color: (box) => { box.style.backgroundColor = "red"; }, noColor: (box) => { box.style.backgroundColor = ""; },
        byName: (box) => { box.style.setProperty("background-color", "red"); }, border: (box) => { box.style.border = "1px solid red"; }, oneBorder: (box) => { box.style.borderTop = "1px solid"; },
        shadow: (box) => { box.style.boxShadow = "0 0 5px red"; }, outline: (box) => { box.style.outline = "1px solid red"; }, backdrop: (box) => { box.style.backdropFilter = "invert(1)"; },
        cssText: (box) => { box.style.cssText = "position: fixed; background: red"; }, attribute: (box) => { box.setAttribute("style", "position: fixed; border: 1px solid"); },
        className: (box) => { box.setAttribute("class", "a"); }, title: (box) => { box.setAttribute("popover", "manual"); }, flows: (box) => { box.style.position = "relative"; },
        variable: (box) => { box.style.setProperty("--a", "red"); }, byVariable: (box) => { box.style.background = "var(--a)"; }, scrolls: (box) => { box.style.overflow = "scroll"; }, all: (box) => { box.style.all = "inherit"; },
        harmless: (box) => { box.style.opacity = "0.5"; box.style.transform = "scale(2)"; box.setAttribute("data-a", "1"); box.setAttribute("aria-hidden", "true"); },
      };
      registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 60 })));
    `);
    return await bundled(join(folder, "index.jsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
})();

const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
/** The renderer answers every question about a size, but it does not know the box. */
const SIZES = "globalThis.bloodVideo.sizes = () => new Array(19).fill(7);\n";
const start = (realm: Parameters<typeof load>[0], styles: string | null) => load(realm, `globalThis.bloodVideo = ${JSON.stringify({ time: "video", ...(styles === null ? {} : { styles }) })};\n${SIZES}${script}`);
async function show(composition: string, props: object = {}, { frame = 0, styles = "" as string | null, realm = bareRealm() } = {}) {
  const result = await ask(await start(realm, styles), { kind: "frame", composition, props: JSON.stringify(props), frame });
  const text = result.status === "frame" ? new Replayer().apply(result.bytes).tree().map(textOf).join("") : null;
  const errors = result.diagnostics.filter(({ severity }) => severity === "error");
  return { text, said: errors.map(({ code, feature }) => `${code} ${feature}`), why: errors.map(({ message }) => message).join() };
}
const IN_BODY = ["BV3007 document.body.appendChild"];

test("an empty box changes nothing, in each frame and with each number of workers", async () => {
  const quickjs = await quickJsRealm();
  try {
    assert.deepEqual(await show("once", {}, { frame: 3, realm: quickjs }), { text: "3", said: [], why: "" });
  } finally {
    quickjs.dispose();
  }
  const frames = Array.from({ length: 24 }, (_, at) => at);
  const one = await Promise.all([1, 4, 8].map(async (workers) => {
    const seen: string[] = [];
    await Promise.all(Array.from({ length: workers }, async (_, worker) => {
      const [host, replayer] = [await start(bareRealm(), ""), new Replayer()];
      for (const frame of frames.filter((at) => at % workers === worker)) {
        const result = await ask(host, { kind: "frame", composition: "once", props: "{}", frame });
        assert.equal(result.status, "frame");
        if (result.status === "frame") seen[frame] = JSON.stringify(replayer.apply(result.bytes).tree());
      }
    }));
    return seen;
  }));
  assert.equal(one[0]!.length, 24);
  assert.deepEqual(one[1], one[0]);
  assert.deepEqual(one[2], one[0]);
});

const LATER: Record<string, string> = {
  text: "it has a text", background: "its style has background: red", color: "its style has background-color: red", byName: "its style has background-color: red",
  border: "its style has border: 1px solid red", oneBorder: "its style has border-top: 1px solid", shadow: "its style has box-shadow", outline: "its style has outline",
  backdrop: "its style has backdrop-filter", cssText: "its style has background: red", attribute: "its style has border: 1px solid", className: "it has a class", title: "it has the attribute popover",
  flows: "neither position: fixed nor position: absolute", byVariable: "its style has background: var(--a)", scrolls: "its style has overflow: scroll", all: "its style has all: inherit",
};
test("whatever could be seen of the box is an error, also if it comes later", async () => {
  for (const [code, reason] of Object.entries(LATER)) {
    assert.deepEqual((await show("later", { code }, { frame: 1 })).said, [], code);
    const found = await show("later", { code }, { frame: 2 });
    assert.deepEqual(found.said, IN_BODY, code);
    assert.ok(found.why.includes(reason), `${code}: ${found.why}`);
  }
  // These cannot be written at all.
  assert.deepEqual((await show("later", { code: "html" }, { frame: 2 })).said, ["BV3006 div ref: innerHTML"]);
  assert.deepEqual((await show("later", { code: "image" }, { frame: 2 })).said, ["BV3006 div ref: innerHTML"]);
  assert.deepEqual((await show("later", { code: "img" }, { frame: 2 })).said, ["BV3006 div ref: appendChild"]);
  assert.deepEqual((await show("later", { code: "harmless" }, { frame: 2 })).said, []);
  assert.deepEqual((await show("later", { code: "variable" }, { frame: 2 })).said, []);
});
test("a later frame without it is right again", async () => {
  for (const [code, back] of [["text", "noText"], ["color", "noColor"]]) assert.deepEqual(await show("later", { code, back }, { frame: 3 }), { text: "3", said: [], why: "" });
  assert.deepEqual((await show("gone")).said, []);
});
test("a style is allowed if Chrome shows nothing of it", async () => {
  assert.deepEqual(await show("styled", { styles: UNSEEN }), { text: "x", said: [], why: "" });
  // In a style sheet too. There a rule can win with !important.
  for (const style of UNSEEN) assert.deepEqual((await show("styled", { styles: [""] }, { styles: `#box { ${style} }` })).why, "", style);
});
test("a style that has to be read as a whole is an error", async () => {
  assert.match((await show("styled", { styles: [TOO_CAREFUL] })).why, /its style has border-style: solid/);
  assert.match((await show("styled", { styles: [""] }, { styles: `* { ${TOO_CAREFUL} }` })).why, /may give it border-style: solid/);
});
test("a rule of a style sheet that may be for the box is an error if it could be seen", async () => {
  const withSheet = (styles: string | null) => show("styled", { styles: [""] }, { styles });
  for (const rule of [...SEEN, "* { background: red }", "div { border: 1px solid }", "body > * { box-shadow: 0 0 1px }", ".a, div { outline: 1px solid }", "@media print { div { background: red } }", "body { & div { background: red } }", "*, ::before { content: '' }", "div { position: static !important }", "@import 'a.css';", "[id] { background: red }", "div { all: revert }", "div { animation: a 1s } @keyframes a { to { background: red } }"]) {
    const { said, why } = await withSheet(rule);
    assert.deepEqual(said, IN_BODY, rule);
    assert.match(why, /a style sheet may give it/, rule);
  }
  assert.match((await withSheet(null)).why, /does not say which style sheets it has/);
  // What cannot be for it. The first ones are at the start of each sheet that Tailwind makes.
  for (const rule of ["*, ::after, ::before, ::backdrop { box-sizing: border-box; border: 0 solid; margin: 0; padding: 0 }", "* { border-color: var(--border); outline-color: color-mix(in oklab, var(--ring) 50%, transparent) }", ":root, :host { --a: red; background: red }", ".a { background: red }", "p { background: red }", "html, body { background: red }", "div:hover { background: red }", "div::selection { background: red }", ".b { &:has(> p) { background: red } }", ".b:has(p) { color: red }", "tr:has(p) { color: red }", "@keyframes a { to { background: red } }", "@font-face { font-family: a; src: url(a.woff2) }", ".a::before { content: 'x' }", "div::before { color: red }"]) {
    assert.deepEqual(await withSheet(rule), { text: "x", said: [], why: "" }, rule);
  }
  assert.deepEqual((await show("withStyle")).said, IN_BODY);
});
test("everything else about <body> stays an error", async () => {
  assert.deepEqual((await show("ofReact")).said, IN_BODY);
  assert.deepEqual((await show("page")).said, IN_BODY);
  for (const tag of ["img", "canvas", "p", "input"]) assert.deepEqual((await show("tag", { tag })).said, IN_BODY, tag);
  assert.deepEqual((await show("first")).text, "true");
  const size = await show("size");
  assert.deepEqual(size.said, ["BV3036 div ref: getBoundingClientRect()"]);
  assert.match(size.why, /the layout does not know it there/);
  assert.deepEqual((await show("computed")).said, ["BV3007 getComputedStyle().backgroundColor"]);
});
