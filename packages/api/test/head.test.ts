// document.head with a <style> that a script makes, if the time follows the video: emotion, styled-components, and a script of our own.
// What Chrome does with the same scenes is in observed-head.json, see fixtures/head/record.mjs. What was expected of rules.json was written down before.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";

interface Style {
  attributes: [string, string][];
  rules: string[];
}
const observed = JSON.parse(readFileSync(new URL("observed-head.json", import.meta.url), "utf8")) as {
  uses: Record<string, string>;
  rules: [name: string, text: string, answer: string][];
  sent: [text: string, answer: string][];
  scenes: Record<string, { classes: string[]; styles: Style[] }[]>;
};

/** Inside of this folder, so that the packages are found. */
const folder = mkdtempSync(join(import.meta.dirname, "fixtures/head/project-"));
async function project(files: Record<string, string>): Promise<string> {
  mkdirSync(folder, { recursive: true });
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
    return await bundled(join(folder, "index.tsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
const script = await project({
  "index.tsx": `
    // @ts-nocheck
    import { useEffect, useInsertionEffect, useRef, useState } from "react";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    import { SCENES, use, USES } from "../scenes";
    const scenes = Object.fromEntries(Object.entries(SCENES).map(([name, scene]) => [name, () => scene(useCurrentFrame())]));
    let made = null;
    const add = (rule) => { if (made === null) { made = document.createElement("style"); document.head.appendChild(made); } made.sheet.insertRule(rule, made.sheet.cssRules.length); };
    const given = new Set();
    /** As packages do: a rule only once, and errors are caught. */
    const once = (rule) => { if (!given.has(rule)) { given.add(rule); try { add(rule); } catch {} } };
    const own = {
      uses: () => <p>{JSON.stringify(Object.fromEntries(Object.keys(USES).map((name) => [name, use(name)])))}</p>,
      /** Two classes of the same weight on one element. Which one wins depends on all frames before. */
      two: () => { const f = useCurrentFrame(); const [a, b] = [(f * 7) % 13, (f * 5) % 11]; useInsertionEffect(() => { once(\`.a\${a} { width: \${a}px }\`); once(\`.b\${b} { width: \${20 + b}px }\`); }); return <p className={\`a\${a} b\${b}\`} />; },
      rule: ({ rule }) => { useInsertionEffect(() => once(rule), []); return <p>{useCurrentFrame()}</p>; },
      code: ({ code }) => { useEffect(() => codes[code](), []); return <p />; },
      empty: () => { useEffect(() => { document.head.appendChild(document.createElement("style")); }, []); return <p />; },
      text: () => { const f = useCurrentFrame(); const text = useRef(null); useEffect(() => { if (text.current === null) { const s = document.createElement("style"); s.textContent = " "; document.head.appendChild(s); text.current = s.firstChild; } text.current.data = \`p { width: \${f}px }\`; }); return <p />; },
      split: () => { useEffect(() => { const s = document.createElement("style"); for (const part of ["p { wid", "th: 1px } i {", "}"]) s.appendChild(document.createTextNode(part)); document.head.appendChild(s); }, []); return <p />; },
      inBody: () => { useInsertionEffect(() => once("p { width: 1px }")); return <><style>{"p { width: 2px }"}</style><p /></>; },
      computed: () => { const ref = useRef(null); useInsertionEffect(() => once("p { opacity: 0.5 }")); useEffect(() => void getComputedStyle(ref.current).opacity, []); return <p ref={ref} />; },
    };
    const style = () => { const s = document.createElement("style"); document.head.appendChild(s); return s; };
    const codes = {
      div: () => document.head.appendChild(document.createElement("div")), script: () => document.head.appendChild(document.createElement("script")), text: () => document.head.appendChild(document.createTextNode("a")),
      firstChild: () => document.head.firstChild, html: () => { document.head.innerHTML = ""; }, append: () => document.head.append(document.createElement("style")), bodyText: () => document.body.appendChild(document.createTextNode("a")),
      bodyStyle: () => document.body.appendChild(document.createElement("style")), first: () => style().sheet.cssRules[0], replace: () => style().sheet.replaceSync("a{}"), disabled: () => { style().sheet.disabled = true; }, child: () => style().appendChild(document.createElement("b")),
      count: () => { const s = style(); s.textContent = "a{} b{}"; return s.sheet.cssRules.length; }, mixed: () => { const s = style(); s.textContent = "a{} b{}"; s.sheet.insertRule("i{}", 0); }, old: () => { const s = style(); const old = s.sheet; s.textContent = " "; old.insertRule("i{}", 0); },
      type: () => { const s = style(); s.setAttribute("type", "text/less"); return s.sheet; }, search: () => document.head.querySelector("style"), meta: () => document.head.querySelector('meta[name="viewport"]'), not: () => document.querySelector("style[data-a]:not(.b)"),
      many: () => { const s = style().sheet; for (let i = 0; i <= 20000; i++) s.insertRule("a{}", i); },
      caught: () => { try { document.head.appendChild(document.createElement("link")); } catch {} },
    };
    registerRoot(() => <>{Object.entries({ ...scenes, ...own }).map(([id, component]) => <Composition key={id} id={id} component={component} width={6} height={4} fps={30} durationInFrames={60} />)}</>);
  `,
});

const ANSWERS = Object.fromEntries([...observed.rules.map(([, text, answer]) => [text, answer] as const), ...observed.sent]);
/** A renderer that knows the recorded rules, and of others only what is written out here. */
const HOST = `(() => { const known = ${JSON.stringify(ANSWERS)}; globalThis.asked = []; return (text) => { asked.push(text); return Object.hasOwn(known, text) ? (known[text] === "taken" || known[text] === "refused" ? known[text] : "unknown") : text.includes("odd") ? "unknown" : text.includes("::-moz-") ? "refused" : "taken"; }; })()`;
const start = (realm: Parameters<typeof load>[0], { time = "video" as string | null, rule = HOST, code = script } = {}) =>
  load(realm, `globalThis.bloodVideo = { ...${JSON.stringify({ ...(time !== null && { time }), styles: "" })}, rule: ${rule} };\n${code}`);

const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
const stylesOf = (tree: ReplayedNode[]): Style[] => (tree[0]?.tag === "head" ? tree[0].children! : []).map((style) => ({ attributes: style.attributes ?? [], rules: (style.children ?? []).map((child) => child.text!) }));
const elementsOf = (tree: ReplayedNode[]) => tree.filter(({ tag }) => tag !== "head");
const errorsOf = (found: readonly { severity: string; code: string; feature: string }[]) => found.filter(({ severity }) => severity === "error").map(({ code, feature }) => `${code} ${feature}`);
async function show(composition: string, { frame = 0, props = {} as object, realm = bareRealm(), ...more }: { frame?: number; props?: object; realm?: Parameters<typeof load>[0]; time?: string | null; rule?: string; code?: string } = {}) {
  const result = await ask(await start(realm, more), { kind: "frame", composition, props: JSON.stringify(props), frame });
  const tree = result.status === "frame" ? new Replayer().apply(result.bytes).tree() : [];
  return { tree, said: errorsOf(result.diagnostics), why: result.diagnostics.map(({ message }) => message).join("\n") };
}

test("emotion and styled-components give the renderer the rules that they give Chrome, in each frame and in two engines", async () => {
  const quickjs = await quickJsRealm();
  try {
    for (const [name, frames] of Object.entries(observed.scenes)) {
      for (const realm of [bareRealm(), quickjs]) {
        if (realm === quickjs && name !== "emotion") continue; // One bundle for each runtime.
        const [host, replayer] = [await start(realm), new Replayer()];
        for (const [frame, seen] of frames.entries()) {
          const result = await ask(host, { kind: "frame", composition: name, props: "{}", frame });
          assert.deepEqual(errorsOf(result.diagnostics), [], `${name} ${frame}`);
          assert.equal(result.status, "frame");
          if (result.status !== "frame") continue;
          const tree = replayer.apply(result.bytes).tree();
          assert.deepEqual(stylesOf(tree), seen.styles, `${name} ${frame}`);
          assert.deepEqual(elementsOf(tree).map(({ className }) => className ?? ""), seen.classes, `${name} ${frame}`);
        }
      }
    }
  } finally {
    quickjs.dispose();
  }
});

test("a script gets the answers that it gets in Chrome", async () => {
  const { tree, said } = await show("uses");
  assert.deepEqual(said, []);
  assert.deepEqual(JSON.parse(elementsOf(tree).map(textOf).join("")), observed.uses);
});

test("the rules are the same with 1, 4 and 8 workers, and for one frame alone", async () => {
  for (const scene of ["two", "emotion", "styled-components"]) {
    const frames = Array.from({ length: scene === "two" ? 40 : 4 }, (_, at) => at);
    const seen = await Promise.all([1, 4, 8].map(async (workers) => {
      const pictures: string[] = [];
      await Promise.all(Array.from({ length: workers }, async (_, worker) => {
        const [host, replayer] = [await start(bareRealm()), new Replayer()];
        for (const frame of frames.filter((at) => at % workers === worker)) {
          const result = await ask(host, { kind: "frame", composition: scene, props: "{}", frame });
          assert.equal(result.status, "frame");
          if (result.status === "frame") pictures[frame] = JSON.stringify(replayer.apply(result.bytes).tree());
        }
      }));
      return pictures;
    }));
    assert.equal(new Set(seen[0]).size, frames.length);
    assert.deepEqual(seen[1], seen[0], scene);
    assert.deepEqual(seen[2], seen[0], scene);
    const alone = frames.at(-1)!;
    assert.equal(JSON.stringify((await show(scene, { frame: alone })).tree), seen[0]![alone], scene);
  }
});

test("a new rule is one new text, and nothing else is sent again", async () => {
  const [host, replayer] = [await start(bareRealm()), new Replayer()];
  for (const frame of [0, 1, 2]) {
    const result = await ask(host, { kind: "frame", composition: "two", props: "{}", frame });
    if (result.status === "frame") replayer.apply(result.bytes);
  }
  assert.deepEqual(replayer.ops.filter((op) => op !== "SetClass").sort(), ["CreateText", "CreateText", "Insert", "Insert"]);
});

test("a rule that Chrome refuses is refused, and one that is not known is an error, also if the package catches it", async () => {
  for (const [name, text, answer] of observed.rules) {
    const { tree, said } = await show("rule", { props: { rule: text }, frame: 1 });
    if (answer === "taken") assert.deepEqual([stylesOf(tree)[0]?.rules, said], [[text], []], name);
    else if (answer === "refused") assert.deepEqual([stylesOf(tree), said], [[], []], name);
  }
  const { said, why } = await show("rule", { props: { rule: "odd {}" }, frame: 1 });
  assert.deepEqual(said, ['BV3006 style.sheet.insertRule("odd {}")']);
  assert.match(why, /it is not known here whether a browser takes this rule/);
  assert.match((await show("rule", { props: { rule: "a{}" }, rule: "undefined" })).why, /whoever renders this video cannot say/);
  assert.match((await show("rule", { props: { rule: "a{}" }, rule: "() => 1" })).why, /it is not known here/);
  assert.match((await show("rule", { props: { rule: `a{${" ".repeat(65_536)}}` } })).why, /more than 65536 characters/);
});

test("@import and @namespace are errors with the answers of our renderer, however they are written", async () => {
  // The renderer answers "unknown" for each of them, although Chrome takes them: `takes_rule` in pkg/css and its tests, and script_tests.blood in pkg/render for the last four.
  const rules = ["@import url(x.css);", "@namespace svg url(http://www.w3.org/2000/svg);", "@IMPORT url(a.css);", '/* x */ @import "a.css";', "@Namespace url(a);", "/* x */@namespace a url(a);"];
  const answers = `(text) => ${JSON.stringify(rules)}.includes(text) ? "unknown" : "taken"`;
  for (const text of rules) {
    const { tree, said } = await show("rule", { props: { rule: text }, frame: 1, rule: answers });
    assert.deepEqual([stylesOf(tree)[0]?.rules ?? [], said], [[], [`BV3006 style.sheet.insertRule(${JSON.stringify(text)})`]], text);
  }
});

test("each rule is asked about once", async () => {
  const realm = bareRealm();
  const host = await start(realm);
  await ask(host, { kind: "frame", composition: "uses", props: "{}", frame: 0 });
  const asked = JSON.parse(realm.run("JSON.stringify(asked)")) as string[];
  assert.ok(asked.length > 3);
  assert.deepEqual(asked, [...new Set(asked)]);
});

test("everything else of the head and of a sheet is an error with its name", async () => {
  const names: Record<string, string> = {
    div: "BV3007 document.head.appendChild", script: "BV3007 document.head.appendChild", text: "BV3007 document.head.appendChild", caught: "BV3007 document.head.appendChild", firstChild: "BV3007 document.head.firstChild", html: "BV3007 document.head.innerHTML", append: "BV3007 document.head.append",
    bodyText: "BV3007 document.body.appendChild", bodyStyle: "BV3007 document.body.appendChild", first: "BV3007 style.sheet.cssRules.0", replace: "BV3006 style.sheet.replaceSync", disabled: "BV3006 style.sheet.disabled", child: "BV3006 style ref: appendChild()",
    count: "BV3006 style.sheet.cssRules.length", mixed: "BV3006 style.sheet.insertRule()", old: "BV3006 style.sheet.insertRule()", many: "BV3006 style.sheet.insertRule()", type: "BV3006 style ref: sheet",
    search: 'BV3007 document.head.querySelector("style")', meta: 'BV3007 document.head.querySelector("meta[name=\\"viewport\\"]")', not: 'BV3007 document.querySelector("style[data-a]:not(.b)")',
  };
  for (const [code, name] of Object.entries(names)) assert.deepEqual((await show("code", { props: { code } })).said, [name], code);
});

test("a <style> without a rule is not sent, and one with a text is", async () => {
  assert.deepEqual((await show("empty")).tree.map(({ tag }) => tag), ["p"]);
  assert.deepEqual(stylesOf((await show("text", { frame: 3 })).tree), [{ attributes: [], rules: ["p { width: 3px }"] }]);
  // One text, as in a browser.
  assert.deepEqual(stylesOf((await show("split")).tree), [{ attributes: [], rules: ["p { width: 1px } i {}"] }]);
});

/** What the renderer takes for a sign that code may make style sheets, and other ways to make one. Each is an error here, so nothing is lost without a word. `XSLTProcessor` is not among them: Chrome 161 has none (src/window-names.ts). */
const WAYS: Record<string, string> = {
  "document.styleSheets": "document.styleSheets[0]", "document.adoptedStyleSheets": "document.adoptedStyleSheets", "writing it": "document.adoptedStyleSheets = []", "a sheet of its own": "new CSSStyleSheet()", "its replaceSync": "new CSSStyleSheet().replaceSync('a{}')",
  "document.write": "document.write('<style>')", "DOMParser": "new DOMParser().parseFromString('<style>', 'text/html')", "a range": "document.createRange().createContextualFragment('<style>')", "Document.parseHTMLUnsafe": "Document.parseHTMLUnsafe('<style>')",
  "execCommand": "document.execCommand('insertHTML')", "innerHTML": "ref.innerHTML = '<style>'", "outerHTML": "ref.outerHTML = '<style>'", "insertAdjacentHTML": "ref.insertAdjacentHTML('beforeend', '<style>')", "setHTML": "ref.setHTML('<style>')", "setHTMLUnsafe": "ref.setHTMLUnsafe('<style>')",
  "a style in an element": "ref.appendChild(document.createElement('style'))", "append": "ref.append(document.createElement('style'))", "a style in the body": "document.body.appendChild(document.createElement('style'))", "a link": "document.head.appendChild(document.createElement('link'))", "the html element": "document.documentElement.appendChild(document.createElement('style'))",
  "a shadow root": "ref.attachShadow({ mode: 'open' })", "a rule": "sheet().cssRules[0].style", "item": "sheet().cssRules.item(0)", "selectorText": "sheet().cssRules[0].selectorText = 'b'", "rules": "sheet().rules", "addRule": "sheet().addRule('a', 'b')", "removeRule": "sheet().removeRule(0)", "disabled": "sheet().disabled = true", "media": "sheet().media.mediaText = 'print'",
  "disabled on the element": "style().disabled = true", "media on the element": "style().media = 'print'", "text of the element": "style().innerText = 'a{}'", "its html": "style().innerHTML = 'a{}'", "the head by its tag": "document.getElementsByTagName('head')[0]", "the head by a search": "document.querySelector('head')", "a style by its tag": "document.getElementsByTagName('style')",
  "a clone": "style().cloneNode()",
  "another document": "document.implementation.createHTMLDocument('')", "a frame": "document.createElement('iframe').contentDocument", "a frame in the page": "document.body.appendChild(document.createElement('iframe'))", "a style of SVG": "document.head.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'style'))", "a prepend": "document.head.prepend(document.createElement('style'))",
  "before an element": "ref.before(document.createElement('style'))", "after an element": "ref.after(document.createElement('style'))", "in place of an element": "ref.replaceWith(document.createElement('style'))", "in place of the content": "ref.replaceChildren(document.createElement('style'))", "insertBefore": "ref.insertBefore(document.createElement('style'), null)", "insertAdjacentElement": "ref.insertAdjacentElement('beforeend', document.createElement('style'))",
};
test("every other way to make a style sheet is an error, also if the package catches it", async () => {
  const code = await project({ "index.tsx": `
    // @ts-nocheck
    import { useEffect, useRef } from "react"; import { Composition, registerRoot } from "remotion";
    const style = () => { const s = document.createElement("style"); document.head.appendChild(s); return s; }; const sheet = () => { const { sheet } = style(); sheet.insertRule("a{}"); return sheet; };
    const ways = { ${Object.entries(WAYS).map(([name, way]) => `${JSON.stringify(name)}: (ref) => ${way.includes(" = ") ? `{ ${way}; }` : way}`).join(", ")} };
    registerRoot(() => <Composition id="a" component={({ way }) => { const ref = useRef(null); useEffect(() => { try { ways[way](ref.current); } catch {} }, []); return <p ref={ref} />; }} width={6} height={4} fps={30} durationInFrames={2} />);
  ` });
  const quiet: string[] = [];
  for (const way of Object.keys(WAYS)) if ((await show("a", { code, props: { way } })).said.length === 0) quiet.push(way);
  assert.deepEqual(quiet, []);
});

/** Not with a ref: while the project loads there are no elements. */
test("a way to make a style sheet that is taken while the project loads is an error too, also if the package catches it", async () => {
  const ways = Object.entries(WAYS).filter(([, way]) => !way.includes("ref."));
  const code = await project({
    "index.tsx": LOADS('import "./makes";'),
    "makes.js": `const style = () => { const s = document.createElement("style"); document.head.appendChild(s); return s; }; const sheet = () => { const { sheet } = style(); sheet.insertRule("a{}"); return sheet; };
      const ways = { ${ways.map(([name, way]) => `${JSON.stringify(name)}: () => ${way.includes(" = ") ? `{ ${way}; }` : way}`).join(", ")} }; try { ways[globalThis.way](); } catch {}`,
  });
  const quiet: string[] = [];
  for (const [way] of ways) if ((await show("a", { code: `globalThis.way = ${JSON.stringify(way)};\n${code}` })).said.length === 0) quiet.push(way);
  assert.deepEqual(quiet, []);
});

test("a <style> that React has made cannot be changed by a script without a word", async () => {
  const ways: Record<string, string> = { sheet: 's.sheet.insertRule("p { width: 1px }", 0)', text: 's.textContent = "p { width: 1px }"', inner: 's.innerHTML = "p { width: 1px }"', child: 's.appendChild(document.createTextNode("p { width: 1px }"))', first: 's.firstChild.data = "p { width: 1px }"' };
  const code = await project({ "index.tsx": `
    // @ts-nocheck
    import { useEffect, useRef } from "react"; import { Composition, registerRoot } from "remotion";
    const ways = { ${Object.entries(ways).map(([name, way]) => `${name}: (s) => { ${way}; }`).join(", ")} };
    registerRoot(() => <Composition id="a" component={({ way }) => { const ref = useRef(null); useEffect(() => { try { ways[way](ref.current); } catch {} }, []); return <><style ref={ref}>{"p { width: 2px }"}</style><p /></>; }} width={6} height={4} fps={30} durationInFrames={2} />);
  ` });
  const quiet: string[] = [];
  for (const way of Object.keys(ways)) if ((await show("a", { code, props: { way } })).said.length === 0) quiet.push(way);
  // This one arrives.
  assert.deepEqual(quiet, ["text"]);
  assert.equal(textOf((await show("a", { code, props: { way: "text" } })).tree.find(({ tag }) => tag === "style")!), "p { width: 1px }");
});

test("a <head> in the video itself is an error, because the renderer would take it for document.head", async () => {
  const code = await project({ "index.tsx": `
    import { Composition, registerRoot } from "remotion";
    registerRoot(() => <Composition id="a" component={() => <head><style>{"p { color: red }"}</style></head>} width={6} height={4} fps={30} durationInFrames={2} />);
  ` });
  assert.deepEqual((await show("a", { code })).said.map((one) => one.split(":")[0]), ["BV3020 <head>"]);
});

test("a question whether there are style sheets has the answer of a browser", async () => {
  const asks = ["typeof CSSStyleSheet", "'CSSStyleSheet' in window", "'adoptedStyleSheets' in document", "'styleSheets' in document", "typeof document.head.appendChild", "'sheet' in style()", "'insertRule' in style().sheet", "'cssRules' in style().sheet"];
  const code = await project({ "index.tsx": `
    // @ts-nocheck
    import { useEffect, useState } from "react"; import { Composition, registerRoot } from "remotion";
    const style = () => document.head.appendChild(document.createElement("style"));
    registerRoot(() => <Composition id="a" component={() => { const [t, set] = useState(""); useEffect(() => set(String([${asks.join(", ")}])), []); return <p>{t}</p>; }} width={6} height={4} fps={30} durationInFrames={2} />);
  ` });
  const { tree, said } = await show("a", { code });
  assert.deepEqual(said, []);
  assert.match(JSON.stringify(tree), /"function,true,true,true,function,true,true,true"/);
});

test("it comes before a <style> of a component", async () => {
  const { tree } = await show("inBody", { frame: 1 });
  assert.deepEqual(tree.map(({ tag }) => tag), ["head", "style", "p"]);
});

test("getComputedStyle() does not say that nothing gives the element a value", async () => {
  assert.deepEqual((await show("computed")).said, ["BV3007 getComputedStyle().opacity"]);
});

test("if frames can come in any order there is no head", async () => {
  for (const scene of ["two", "styled-components"]) assert.match((await show(scene, { time: null })).said.join(), /BV3007/, scene);
});

test("another video in the same runtime is refused once there are rules", async () => {
  const host = await start(bareRealm());
  await ask(host, { kind: "frame", composition: "two", props: "{}", frame: 1 });
  await assert.rejects(async () => ask(host, { kind: "frame", composition: "inBody", props: "{}", frame: 0 }), /Load the bundle again/);
});

const LOADS = (first: string) => `
  // @ts-nocheck
  ${first}
  import { Composition, registerRoot } from "remotion";
  registerRoot(() => <Composition id="a" component={() => <p />} width={6} height={4} fps={30} durationInFrames={2} />);
`;
const MAKES = 'const s = document.createElement("style"); document.head.appendChild(s); s.sheet.insertRule("a{}", 0);';
test("a style sheet of the project that comes after a <style> is an error, and one before it is not", async () => {
  const mark = "globalThis.bloodVideoCssImported?.();";
  const after = await show("a", { frame: 1, code: await project({ "index.tsx": LOADS('import "./makes"; import "./mark";'), "makes.js": MAKES, "mark.js": mark }) });
  assert.deepEqual(after.said, ["BV3007 document.head"]);
  assert.match(after.why, /before the project imports a style sheet/);
  const before = await show("a", { frame: 1, code: await project({ "index.tsx": LOADS('import "./mark"; import "./makes";'), "makes.js": MAKES, "mark.js": mark }) });
  assert.deepEqual([before.said, stylesOf(before.tree).map(({ rules }) => rules)], [[], [["a{}"]]]);
});

test("the renderer finds none of its signs for style sheets in our own code", async () => {
  const code = await project({ "index.tsx": LOADS("") });
  for (const sign of ["insertRule", "deleteRule", "cssRules", "styleSheets", ".sheet", "replaceSync"]) assert.ok(!code.includes(sign), sign);
});
