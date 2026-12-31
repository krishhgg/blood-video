// The searches in the page, if the time follows the video. What Chrome finds is in fixtures/search.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { randomSearches, SEARCHES, TREE } from "./fixtures/search/questions.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";

const { found: RECORDED } = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/search/searches.json"), "utf8")) as { found: number[][] };
const RANDOM = randomSearches(RECORDED.length);
const folder = mkdtempSync(join(tmpdir(), "blood-video-search-"));
writeFileSync(join(folder, "package.json"), "{}");
writeFileSync(join(folder, "index.jsx"), `
  import { createElement as h, useLayoutEffect, useRef, useState } from "react";
  import { Composition, registerRoot, useCurrentFrame } from "remotion";
  const early = [document.querySelector("#top"), document.querySelectorAll("style[data-styled]").length];
  const NAMES = { class: "className" };
  const build = ([tag, attributes, ...inside]) => h(tag, { key: attributes.n, ...Object.fromEntries(Object.entries(attributes).map(([name, value]) => [NAMES[name] ?? name, value])) }, ...inside.map((one) => (typeof one === "string" ? one : build(one))));
  const byNumber = (n) => document.querySelector('[data-top] [n="' + n + '"]');
  const find = (search) => {
    const [, from, text] = /^(?:\\*(\\d+) )?(.*)$/s.exec(search);
    const place = from === undefined ? document : byNumber(from);
    const all = place.querySelectorAll(text);
    if ((all[0] ?? null) !== place.querySelector(text)) throw new Error("not the first one: " + text);
    return [...all].map((one) => Number(one.getAttribute("n")));
  };
  const tree = build(${JSON.stringify(TREE)});
  /** The element around is one of the project, and has the attribute only so that byNumber() may ask for any \`n\`. */
  const Asks = ({ searches }) => {
    const [text, setText] = useState("");
    useLayoutEffect(() => setText(JSON.stringify(searches.map(find))), []);
    return h("section", { "data-top": "" }, h("em", null, text), tree);
  };
  const Alone = ({ search, from }) => { const ref = useRef(null); const [text, setText] = useState(""); useLayoutEffect(() => setText(String((from ? ref.current : document).querySelectorAll(search).length)), []); return h("div", { className: "a" }, h("em", null, text), h("div", { ref }, h("div"))); };
  /** What is there differs from frame to frame, and a list stays as it was. */
  const Changes = () => {
    const frame = useCurrentFrame(); const first = useRef(null); const [text, setText] = useState("");
    useLayoutEffect(() => { const all = document.querySelectorAll("li.on"); first.current ??= all; setText([all.length, first.current.length, all instanceof NodeList, document.querySelector("li.on") === all[0], [...all].map((one) => one.getAttribute("data-k")).join("")].join(" ")); }, [frame]);
    return h("ul", null, h("em", null, text), [0, 1, 2, 3].map((k) => h("li", { key: k, "data-k": k, className: k <= frame ? "on" : "off" })));
  };
  const Early = () => h("p", null, JSON.stringify(early));
  const Written = () => { const [text, setText] = useState(""); useLayoutEffect(() => { const b = document.querySelector("b"); b.setAttribute("data-w", "1"); b.classList.add("new"); const box = document.createElement("div"); box.setAttribute("id", "box"); document.body.appendChild(box); setText([document.querySelectorAll("b.new[data-w='1']").length, document.querySelector("#box") === box, document.querySelector("body > #box") === box].join()); document.body.removeChild(box); }, []); return h("p", null, h("em", null, text), h("b")); };
  registerRoot(() => Object.entries({ Asks, Alone, Changes, Early, Written }).map(([id, component]) => h(Composition, { key: id, id, component, width: 64, height: 36, fps: 30, durationInFrames: 9 })));
`);
const script = `globalThis.bloodVideo = { time: "video" };\n${await bundled(join(folder, "index.jsx")).finally(() => rmSync(folder, { recursive: true, force: true }))}`;

const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
/** The text of the first <em>, or of everything. */
const said = (nodes: readonly ReplayedNode[]): string => textOf(nodes[0]?.children?.find(({ tag }) => tag === "em") ?? nodes[0]!);
async function viewer(realm = bareRealm()) {
  const host = await load(realm, script);
  const replayer = new Replayer();
  return async (composition: string, props: object = {}, frame = 0) => {
    const result = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame });
    return { text: result.status === "frame" ? said(replayer.apply(result.bytes).tree()) : null, errors: result.diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature }) => `${code} ${feature}`) };
  };
}
async function inBoth(run: (show: Awaited<ReturnType<typeof viewer>>) => Promise<void>): Promise<void> {
  await run(await viewer());
  const quickjs = await quickJsRealm();
  try {
    await run(await viewer(quickjs));
  } finally {
    quickjs.dispose();
  }
}

test("a search finds what it finds in Chrome", () =>
  inBoth(async (show) => {
    const { text, errors } = await show("Asks", { searches: SEARCHES.map(([search]) => search) });
    assert.deepEqual(errors, []);
    const found = JSON.parse(text!) as number[][];
    for (const [at, [search, wanted]] of SEARCHES.entries()) assert.deepEqual(found[at], wanted, search);
  }));

test("random searches find the same as in Chrome", async () => {
  const { text, errors } = await (await viewer())("Asks", { searches: RANDOM });
  assert.deepEqual(errors, []);
  const found = JSON.parse(text!) as number[][];
  for (const [at, search] of RANDOM.entries()) assert.deepEqual(found[at], RECORDED[at], search);
});

test("a search that could find something around the project is an error with its text", async () => {
  for (const search of ["div", "*", "body", "body > .a", "div > .a", "div + .a", "div ~ .a", "div .a", "html > body .a", "div div", "[lang]", "em, div", "p:first-child", "::before", ".a:not(.b)", ":root", "", ".1", "a >", ", a", "[style]", "a|b", "[data-a=b s]"]) {
    assert.deepEqual((await (await viewer())("Alone", { search })).errors, [`BV3007 document.querySelectorAll(${JSON.stringify(search)})`], search);
  }
  for (const [search, count] of [["div > em", "1"], ["body > em", "0"], ["body .a", "1"], ["em ~ .b", "0"], ["p > .a", "0"], ["p + .a", "0"], [".a div", "2"], [".a > div", "1"], ["div.a", "1"], ["style[data-styled]", "0"], [".b > div", "0"]] as const) assert.deepEqual(await (await viewer())("Alone", { search }), { text: count, errors: [] }, search);
  for (const [search, count] of [["div", "1"], ["section div", "0"]] as const) await inBoth(async (show) => assert.deepEqual(await show("Alone", { search, from: true }), { text: count, errors: [] }, search));
  await inBoth(async (show) => assert.deepEqual((await show("Alone", { search: ":scope > div", from: true })).errors, ['BV3006 div ref: querySelectorAll(":scope > div")']));
});

test("before the first frame there is nothing", () => inBoth(async (show) => assert.deepEqual(await show("Early"), { text: "[null,0]", errors: [] })));
test("what the project writes is found, and what it puts into <body>", () => inBoth(async (show) => assert.deepEqual(await show("Written"), { text: "1,true,true", errors: [] })));

test("1, 4 and 8 workers find the same in each frame", async () => {
  for (const count of [1, 4, 8]) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    for (const [worker, show] of workers.entries()) for (let frame = worker; frame < 9; frame += count) {
      const n = Math.min(frame, 3) + 1;
      assert.deepEqual(await show("Changes", {}, frame), { text: `${n} 1 true true ${"0123".slice(0, n)}`, errors: [] }, `frame ${frame} of ${count} workers`);
    }
  }
});
