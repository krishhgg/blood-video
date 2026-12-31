// What a project writes to an element through a ref, if the time follows the video. The steps and what must be there after each one were
// written before Chrome was asked, and are in fixtures/refs/cases.mjs. observed-refs.json has what Chrome showed.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { elementOfNode } from "../src/element.ts";
import { HostElement } from "../src/tree.ts";
import { ask, type Host, Replayer, type ReplayedNode } from "./engine-host.ts";
// @ts-expect-error A plain script, because record.mjs gives it to Chrome too.
import { CASES, ONE_OF_TWO, READS, REFUSED, SPELLED } from "./fixtures/refs/cases.mjs";
// @ts-expect-error The same.
import { OWNERS, QUESTIONS, TREE } from "./fixtures/kinds/questions.mjs";

type Shown = { style?: string; attributes?: Record<string, string>; text?: string };
type Case = { name: string; tag?: string; steps: [unknown[], Shown | typeof REFUSED][] };
const cases = CASES as unknown as Case[];
const FOLLOWS = `globalThis.bloodVideo = { time: "video" };\n`;

const scriptOf = async (body: string): Promise<string> => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, memo, Suspense, use, useEffect, useLayoutEffect, useRef, useState } from "react";
      import { Composition, registerRoot, useCurrentFrame } from "remotion";
      ${body}
      registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 20000 })));
    `);
    return await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

/** Frame n does step n. A step that is no render gives React the props of the last one again, in new objects. */
const STEPS = await scriptOf(`
  const cases = ${JSON.stringify(cases, (_, value: unknown) => (value === undefined ? { nothing: 1 } : typeof value === "number" && Number.isNaN(value) ? { NaN: 1 } : value))};
  const child = (one) => Array.isArray(one) ? one.map(child) : one && typeof one === "object" ? h(one.tag, { key: "k" }, child(one.children)) : one;
  const given = (value) => value && value.nothing ? undefined : value && value.NaN ? NaN : value;
  const Steps = (one) => () => {
    const frame = useCurrentFrame();
    const ref = useRef(null);
    const steps = one.steps.map(([step]) => step);
    const { children, ...props } = JSON.parse(JSON.stringify(steps.slice(0, frame + 1).findLast(([kind]) => kind === "render")[1]));
    useLayoutEffect(() => {
      const [kind, ...values] = steps[frame] ?? ["none"];
      const [name, value, more] = values.map(given);
      if (kind === "assign") ref.current.style[name] = value;
      else if (kind === "setProperty") values.length < 3 ? ref.current.style.setProperty(name, value) : ref.current.style.setProperty(name, value, more);
      else if (kind === "removeProperty") ref.current.style.removeProperty(name);
      else if (kind === "text") ref.current.textContent = name;
      else if (kind !== "render" && kind !== "none") ref.current[kind](...values);
    }, [frame]);
    return h(one.tag ?? "div", { ...props, ref, ...(children === undefined ? {} : { children: child(children) }) });
  };
  const all = cases.filter(({ steps }) => !steps.some(([, after]) => after === "refused")).map(Steps);
  const scenes = { all: () => h("main", null, all.map((One, at) => h(One, { key: at }))), ...Object.fromEntries(cases.map((one, at) => ["case" + at, Steps(one)])) };
`);

const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
function viewer(host: Host) {
  const replayer = new Replayer();
  return async (composition: string, frame: number) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const top = result.status === "frame" ? replayer.apply(result.bytes).tree()[0] : undefined;
    const errors = result.diagnostics.filter(({ severity }) => severity === "error");
    return { status: result.status, top, ops: replayer.ops, errors: errors.map(({ code, feature }) => `${code} ${feature}`), messages: errors.map(({ message }) => message) };
  };
}
/**
 * The recorder compared every computed style, so the order only counts between names that set the same thing. These are the ones in the
 * cases. In a list, their order must be right, and all others are sorted. A long form before a later short form that covers it sets nothing.
 */
const SAME_THING = [/^margin/, /^border/, /^background/, /^(font|line-height)$/, /^(inset|top)$/, /gap$/];
const COVERED: Record<string, RegExp> = { margin: /^margin-/, background: /^background-/, inset: /^top$/, font: /^line-height$/, gap: /^row-gap$/ };
const inOrder = (style: string): string[][] => {
  const nameOf = (one: string) => one.slice(0, one.indexOf(":"));
  const all = style.split("; ").filter((one, at, list) => one !== "" && !list.slice(at + 1).some((later) => COVERED[nameOf(later)]?.test(nameOf(one))));
  const isAlone = (one: string) => !SAME_THING.some((group) => group.test(nameOf(one)));
  return [all.filter(isAlone).sort(), ...SAME_THING.map((group) => all.filter((one) => group.test(nameOf(one))))];
};
const comparable = ({ style, ...rest }: Required<Shown>) => ({ ...rest, style: inOrder(style) });
const shownBy = (top: ReplayedNode) => ({
  style: top.style!.map(([name, value]) => `${name}: ${value}`).join("; "),
  attributes: { ...Object.fromEntries(top.attributes!), ...(top.className === "" ? {} : { class: top.className }) },
  text: textOf(top),
});

const isRefused = ({ steps }: Case) => steps.some(([, after]) => after === REFUSED);
const NOTHING: Required<Shown> = { style: "", attributes: {}, text: "" };
/** What must be there after each step, up to the one that is refused. */
function wantedOf({ steps }: Case): Required<Shown>[] {
  const all: Required<Shown>[] = [];
  for (const [, after] of steps) {
    if (after === REFUSED) break;
    all.push({ ...(all.at(-1) ?? NOTHING), ...(after as Shown) });
  }
  return all;
}

test("an element shows what Chrome shows, whoever has written last", async () => {
  const open = async () => viewer(await load(bareRealm(), FOLLOWS + STEPS));
  for (const [at, one] of cases.entries()) {
    const wanted = wantedOf(one);
    const show = await open();
    for (const [frame, state] of wanted.entries()) {
      const { top, errors } = await show(`case${at}`, frame);
      assert.deepEqual([errors, comparable(shownBy(top!))], [[], comparable(state)], `${one.name}, step ${frame + 1}`);
    }
    if (isRefused(one)) await checkRefused(show, one, at);
    // As every fourth worker does it: only the last frame is asked for.
    else assert.deepEqual(comparable(shownBy((await (await open())(`case${at}`, one.steps.length - 1)).top!)), comparable(wanted.at(-1)!), `${one.name}, the last frame alone`);
  }
});
async function checkRefused(show: ReturnType<typeof viewer>, { name, steps }: Case, at: number) {
  const frame = steps.findIndex(([, after]) => after === REFUSED);
  const { top, errors } = await show(`case${at}`, frame);
  // Nothing here reads CSS. The renderer gets the word and refuses it with BV2002: see "width: 1px 2px" in pkg/scene/src/css_tests.blood.
  if (steps[frame]![0][2] === "wide") assert.deepEqual([errors, shownBy(top!).style], [[], "width: wide"], name);
  else assert.match(errors.join(), /^BV3006 div ref: /, name);
}

test("the same in QuickJS, with all elements beside each other", async (t) => {
  const open = async () => {
    const realm = await quickJsRealm(); // It can load one bundle.
    t.after(() => realm.dispose());
    return viewer(await load(realm, FOLLOWS + STEPS));
  };
  const right = cases.filter((one) => !isRefused(one));
  const last = Math.max(...right.map(({ steps }) => steps.length)) - 1;
  const check = async (show: ReturnType<typeof viewer>, frame: number) => {
    const { top, errors } = await show("all", frame);
    assert.deepEqual(errors, []);
    for (const [at, one] of right.entries()) {
      const wanted = wantedOf(one);
      assert.deepEqual(comparable(shownBy(top!.children![at]!)), comparable(wanted[frame] ?? wanted.at(-1)!), `${one.name}, step ${frame + 1}`);
    }
  };
  const show = await open();
  for (let frame = 0; frame <= last; frame++) await check(show, frame);
  await check(await open(), last);
  for (const [at, one] of cases.entries()) if (isRefused(one)) await checkRefused(await open(), one, at);
});

test("the recording has a step for each one here", () => {
  const recorded = JSON.parse(readFileSync(new URL("observed-refs.json", import.meta.url), "utf8")) as { cases: { name: string; steps: unknown[] }[] };
  assert.deepEqual(recorded.cases.map(({ name, steps }) => [name, steps.length]), cases.map(({ name, steps }) => [name, steps.length]));
});

type Read = [name: string, written: string, back: string, wrong?: { expected: string }];
test("reading a style back gives what Chrome gives, or an error if that is not certain", async () => {
  const { reads } = JSON.parse(readFileSync(new URL("observed-refs.json", import.meta.url), "utf8")) as { reads: string[] };
  const recorded = reads.map((read) => JSON.parse(read) as Read);
  assert.deepEqual(recorded.map(([name, written]) => [name, written]), [...READS, ...ONE_OF_TWO].map(([name, written]) => [name, written]));
  assert.deepEqual(recorded.filter((read) => read.length > 3), [], "all is as it was expected");
  const element = elementOfNode(new HostElement("div", {})) as { style: { setProperty(name: string, value: string): void; getPropertyValue(name: string): string } };
  const refused = new Set<string>();
  for (const [name, written, back] of recorded) {
    element.style.setProperty(name, written);
    let own;
    try {
      own = element.style.getPropertyValue(name);
    } catch {
      refused.add(`${name}: ${written}`);
      continue;
    }
    assert.equal(own, back, `${name}: ${written}`);
  }
  // Only a length whose decimals may be lost, a number exactly between two, and rotate(0) where it depends on its place.
  assert.deepEqual([...refused].filter((read) => !/0\.0\d{7}|0\.0{4}|0\.00\d+|1\.0000050000001|0\.1234565|100000\.5/.test(read) || (read.startsWith("transform") && !/1\.0000050000001|0\.1234565|rotateZ?\(0\)/.test(read))), []);
  for (const [name, written] of ONE_OF_TWO as [string, string][]) assert.ok(refused.has(`${name}: ${written}`), written);
});

test("a style has the names that it has in Chrome, however they are written", () => {
  const { spelled, inStyle } = JSON.parse(readFileSync(new URL("observed-refs.json", import.meta.url), "utf8")) as { spelled: string[]; inStyle: string };
  const { style } = elementOfNode(new HostElement("div", {})) as { style: Record<string, unknown> };
  const recorded = spelled.map((one) => JSON.parse(one) as [string, boolean]);
  assert.deepEqual(recorded.map(([name]) => name), SPELLED);
  assert.deepEqual(recorded.map(([name]) => [name, name in style]), recorded);
  const all = inStyle.split(" ");
  assert.ok(all.length > 700);
  assert.deepEqual(all.filter((name) => !(name in style)), []);
  // What no browser has is not there. Until now that was an error.
  assert.deepEqual([style["nope"], style["MozTransform"], style["Transform"]], [undefined, undefined, undefined]);
});

test("without the switch, a ref refuses the first use as before", async () => {
  const at = cases.findIndex(({ steps }) => steps[1]![0][0] === "assign");
  const { status, errors } = await viewer(await load(bareRealm(), STEPS))(`case${at}`, 1);
  assert.deepEqual([status, errors], ["failed", ["BV3006 div ref: style"]]);
});

const MORE = await scriptOf(`
  const on = (use, props = {}) => () => { const frame = useCurrentFrame(); const ref = useRef(null); useLayoutEffect(() => use(ref.current, frame), [frame]); return h("div", { ...props, ref }); };
  const told = (read, props) => () => { const ref = useRef(null); const [text, set] = useState(""); useLayoutEffect(() => set(JSON.stringify(read(ref.current))), []); return h("section", null, h("div", { ...props, ref }), h("p", null, text)); };
  let heard = 0;
  const scenes = {
    /** The state of React never changes. */
    Timer: () => { const ref = useRef(null); useEffect(() => { let n = 0; const id = setInterval(() => { ref.current.textContent = ++n; }, 100); return () => clearInterval(id); }, []); return h("p", { ref }, 0); },
    Reads: told((el) => {
      Object.assign(el.style, { width: "12.5px", opacity: 0.5, transform: "translateX(10px) rotate(-45deg) scale(1.5)", color: "red", height: 0 });
      el.style.setProperty("--a", " #FFF ");
      const { setAttribute } = el;
      setAttribute("data-A", 1);
      return [el.style.width, el.style.opacity, el.style.transform, el.style.color, el.style.height, el.style.getPropertyValue("--a"), el.style.display, el.getAttribute("DATA-a"), el.getAttribute("title"), el.hasAttribute("id"), el.getAttribute("class"), el.textContent, el.style.removeProperty("color"), el.style === el.style];
    }, { id: "x", className: "k", children: ["a", h("b", { key: 1 }, "b")] }),
    /** Colour is not certain, but taking it away is. */
    Removes: on((el) => void el.style.removeProperty("color"), { style: { color: "#fff" } }),
    Kept: () => { const frame = useCurrentFrame(); const ref = useRef(null); useLayoutEffect(() => { if (frame === 1) ref.current.style.opacity = 0.5; }, [frame]); return h("div", { key: frame < 3 ? "a" : "b", ref, style: { opacity: 1 } }); },
    Gone: () => { const frame = useCurrentFrame(); const ref = useRef(null); const old = useRef(null); useLayoutEffect(() => { old.current ??= ref.current; if (frame === 2) old.current.textContent = "x"; }, [frame]); return h("main", null, frame < 2 ? h("i", { ref }) : null); },
    /** React's text comes back after the project's. */
    Turns: () => { const frame = useCurrentFrame(); const ref = useRef(null); useLayoutEffect(() => { if (frame % 2) ref.current.textContent = "own" + frame; }, [frame]); return h("div", { ref, children: "react" + (frame >> 1) }); },
    EmptyFirst: () => { const frame = useCurrentFrame(); const ref = useRef(null); useLayoutEffect(() => { if (frame === 0) ref.current.textContent = ""; }, [frame]); return h("div", { ref }, frame > 0 ? h("b", null, "x") : null); },
    /** Hidden while something beside it loads, in frames 2 and 3. */
    Hides: () => {
      const frame = useCurrentFrame(); const ref = useRef(null);
      const waits = useRef({});
      useLayoutEffect(() => { if (frame === 1) { ref.current.style.display = "grid"; ref.current.style.opacity = 0.5; } }, [frame]);
      const Late = ({ at }) => { use(waits.current[at] ??= new Promise((done) => setTimeout(done, 10))); return null; };
      const [LateOnce] = useState(() => Late);
      return h(Suspense, { fallback: h("i") }, h("div", { ref, style: { display: "flex" } }), h(LateOnce, { at: frame < 2 ? "a" : "b" }));
    },
    ...Object.fromEntries(Object.entries({
      /** The first four give the same picture however often they are called. */
      Size: [() => { heard = window.innerWidth; }, (frame) => frame + ":" + heard],
      Renders: [() => {}, (frame) => { useRef({ n: 0 }).current.n++; return frame; }],
      Quiet: [() => { heard += 1; }, (frame) => frame],
      Random: [() => {}, (frame) => frame + ":" + Math.random()],
      Counts: [() => { heard += 1; }, (frame) => frame + ":" + heard],
      CountsOnce: [() => { heard += 1; }, (frame) => (frame === 2 ? heard : "")],
      Toggles: [() => { heard = 1 - heard; }, (frame) => frame + ":" + heard],
    }).flatMap(([name, [run, text]]) => {
      const Text = () => h("p", null, text(useCurrentFrame()));
      const InMemo = memo(Text);
      const listening = (inside) => () => { useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []); return h(inside); };
      return [["Listens" + name, listening(Text)], ["Listens" + name + "Memo", listening(InMemo)]];
    })),
    Svg: () => { const ref = useRef(null); const inner = useRef(null); useLayoutEffect(() => { ref.current.setAttribute("viewBox", "0 0 5 5"); inner.current.setAttribute("DATA-X", "1"); }, []); return h("svg", { ref, viewBox: "0 0 1 1" }, h("foreignObject", null, h("p", { ref: inner }))); },
    Kinds: () => {
      const refs = useRef({});
      const [text, set] = useState("");
      const to = (name) => (element) => { if (element) refs.current[name] = element; };
      useLayoutEffect(() => {
        const { div, svg, g, path, p } = refs.current;
        const kinds = (x) => [x instanceof Node, x instanceof Element, x instanceof HTMLElement, x instanceof SVGElement].map(Number).join("");
        const thrown = (run) => { try { run(); return "nothing"; } catch (error) { return error.constructor.name; } };
        set(JSON.stringify([kinds(div), kinds(svg), kinds(p), kinds({}), kinds(null), div.tagName, svg.tagName, path.tagName, p.tagName, "ownerSVGElement" in div, div.ownerSVGElement === undefined, "ownerSVGElement" in svg, svg.ownerSVGElement, path.ownerSVGElement === svg, "ownerSVGElement" in p, "tagName" in p, Object.getPrototypeOf(HTMLElement) === Element, thrown(() => new HTMLElement())]));
      }, []);
      return h("div", { ref: to("div") }, h("p", null, text), h("svg", { ref: to("svg") }, h("g", { ref: to("g") }, h("path", { ref: to("path") })), h("foreignObject", null, h("p", { ref: to("p") }))));
    },
    KindQuestions: () => h("p", null, JSON.stringify([${(QUESTIONS as [string, unknown][]).map(([code]) => code).join(", ")}])),
    /** As packages ask it. */
    Follows: () => { const [a, b] = [useRef(null), useRef(null)]; const [text, set] = useState(""); useLayoutEffect(() => set([a.current.compareDocumentPosition(b.current) & Node.DOCUMENT_POSITION_FOLLOWING, b.current.compareDocumentPosition(a.current) & Node.DOCUMENT_POSITION_FOLLOWING, a.current instanceof Object].join(" ")), []); return h("main", null, h("i", { ref: a }), h("p", { ref: b }, text)); },
    Owners: () => {
      const refs = useRef({}); const [text, set] = useState("");
      const make = ([tag, id, children = []]) => h(tag, { key: id, ref: (element) => { if (element) refs.current[id] = element; } }, ...children.map(make));
      useLayoutEffect(() => { const all = refs.current; set(JSON.stringify(Object.keys(all).sort().map((id) => [id, "ownerSVGElement" in all[id] ? Object.keys(all).find((one) => all[one] === all[id].ownerSVGElement) ?? null : "undefined"]))); }, []);
      return h("main", null, h("p", null, text), make(${JSON.stringify(TREE)}));
    },
    /** From frame 1 on, the element is no longer there. */
    OrderOfGone: () => { const frame = useCurrentFrame(); const ref = useRef(null); const old = useRef(null); const own = useRef(null); useLayoutEffect(() => { old.current ??= ref.current; own.current.compareDocumentPosition(old.current); }, [frame]); return h("main", null, h("b", { ref: own }), frame < 1 ? h("i", { ref }) : null); },
    /** Taken away from an <svg> in frame 1, together with what is in it. */
    OwnerOfGone: () => {
      const frame = useCurrentFrame(); const [svg, g, path] = [useRef(null), useRef(null), useRef(null)]; const old = useRef(null); const [text, set] = useState("");
      useLayoutEffect(() => { old.current ??= [g.current, path.current]; set(old.current.map((one) => one.ownerSVGElement === svg.current ? "svg" : String(one.ownerSVGElement)).join(" ")); }, [frame]);
      return h("main", null, h("p", null, text), h("svg", { ref: svg }, frame < 1 ? h("g", { ref: g }, h("path", { ref: path })) : null));
    },
    /** The browser has all of these names, and nothing gives them a value. */
    Unset: () => {
      const [text, set] = useState("");
      const ref = useRef(null);
      useLayoutEffect(() => {
        const { style } = ref.current;
        style.setProperty("accentColor", "red"); // No name in CSS, so nothing happens.
        style.columnGap = "1px";
        style.wordWrap = "";
        set(JSON.stringify([style.accentColor, style.getPropertyValue("accent-color"), style.webkitTextStroke, style.scrollTimeline, style.overflowWrap, style.cssFloat, "accentColor" in style]));
      }, []);
      return h("main", null, h("div", { ref }), text);
    },
    /** Its document and its root. Taken away in frame 1, together with what is in it. */
    RootOf: () => {
      const frame = useCurrentFrame(); const [b, i] = [useRef(null), useRef(null)]; const old = useRef(null); const [text, set] = useState("");
      const nameOf = (x) => (x === document ? "document" : x === old.current[0] ? "b" : "other");
      useLayoutEffect(() => { old.current ??= [b.current, i.current]; set(old.current.map((one) => nameOf(one.ownerDocument) + " " + nameOf(one.getRootNode())).join(", ")); }, [frame]);
      return h("main", null, h("p", null, text), frame < 1 ? h("b", { ref: b }, h("i", { ref: i })) : null);
    },
    /** By id: before React has made it, in the page, after a write, twice, hidden, an empty one, in an <svg>, and after it is gone. */
    ById: () => {
      const frame = useCurrentFrame(); const b = useRef(null); const [text, set] = useState(""); const early = useRef(document.getElementById("b") === null);
      const nameOf = (x) => (x === null ? "null" : x === b.current ? "same" : x.tagName);
      useLayoutEffect(() => {
        if (frame === 0) document.getElementById("s").setAttribute("id", "written");
        set([early.current, ...["b", "s", "written", "twice", "hidden", "", "g", "nope"].map((id) => nameOf(document.getElementById(id)))].join(" "));
      }, [frame]);
      return h("main", null, h("p", { id: "", className: "text" }, text), frame < 1 ? h("b", { ref: b, id: "b" }) : null, h("s", { id: "s" }), h("i", null, h("u", { id: "twice" })), h("em", { id: "twice" }), h("i", { id: "hidden", style: { display: "none" } }), h("svg", null, h("g", { id: "g" })));
    },
    /** Which element comes first: 2 before, 4 after, 8 around, 16 inside. The last two change places in frame 1. */
    Order: () => {
      const frame = useCurrentFrame();
      const refs = useRef({});
      const [text, set] = useState("");
      const to = (name) => (element) => { if (element) refs.current[name] = element; };
      useLayoutEffect(() => {
        const { all, a, inA, b, c } = refs.current;
        set([a.compareDocumentPosition(a), a.compareDocumentPosition(b), b.compareDocumentPosition(a), all.compareDocumentPosition(inA), inA.compareDocumentPosition(all), inA.compareDocumentPosition(c), c.compareDocumentPosition(inA), b.compareDocumentPosition(c)].join(" "));
      }, [frame]);
      return h("main", { ref: to("all") }, h("p", { key: "p" }, text), h("div", { key: "a", ref: to("a") }, "text", h("i", { ref: to("inA") })), ...(frame ? ["c", "b"] : ["b", "c"]).map((key) => h("div", { key, ref: to(key) })));
    },
    ...Object.fromEntries(Object.entries({
      innerHTML: (el) => { el.innerHTML = "x"; }, orderOfNothing: (el) => el.compareDocumentPosition(null), offsetWidth: (el) => el.offsetWidth, classList: (el) => el.classList.add("x"), patches: () => { HTMLElement.prototype.focus = () => {}; }, takes: () => HTMLElement.prototype.click,
      looksInClass: () => "closest" in Element.prototype, describes: () => Object.getOwnPropertyDescriptor(HTMLElement.prototype, "style"), listsClass: () => Object.keys(Node.prototype), unknownStatic: () => SVGElement.DOCUMENT_POSITION_BEFORE, looksStatic: () => "observedAttributes" in HTMLElement, writesStatic: () => { Node.TEXT_NODE = 4; }, endless: (el) => { el.style.opacity = "1e400"; return el.style.opacity; }, endlessTurn: (el) => { el.style.transform = "rotate(1e400deg)"; return el.style.transform; }, cssText: (el) => el.style.cssText,
      style: (el) => { el.style = "color: red"; }, lists: (el) => Object.keys(el.style), unknownStyle: (el) => el.style.getPropertyValue("no-such-style"), otherName: (el) => { el.style.wordWrap = "break-word"; return el.style.overflowWrap; }, partOfNew: (el) => { el.style.setProperty("grid-gap", "1px"); return el.style.getPropertyValue("column-gap"); },
      takesOther: (el) => { el.style.overflowWrap = "anywhere"; el.style.wordWrap = ""; }, ownForm: (el) => { el.style.accentColor = "#FFF"; return el.style.accentColor; }, color: (el) => { el.style.color = "#fff"; return el.style.color; },
      digits: (el) => { el.style.width = "0.012345678px"; return el.style.width; }, part: (el) => { el.style.margin = "1px"; return el.style.marginTop; },
      undefinedValue: (el) => { el.style.animationName = undefined; }, important: (el) => { el.style.color = "red !important"; }, event: (el) => el.setAttribute("onclick", "x"),
      caught: (el) => { try { el.innerHTML = "x"; } catch {} }, oldValue: (el) => { el.style.color = "#fff"; return String(el.style.removeProperty("color").length); },
    }).map(([name, use]) => ["refuses-" + name, on(use)])),
  };
`);
const more = async () => viewer(await load(bareRealm(), FOLLOWS + MORE));

test("a write from a timer is in the next message, although React does nothing", async () => {
  const show = await more();
  const texts = [];
  for (const frame of [0, 3, 4, 9]) texts.push(textOf((await show("Timer", frame)).top!));
  assert.deepEqual(texts, ["0", "1", "1", "3"]);
});

test("reading gives what a browser gives", async () => {
  const { top, errors } = await (await more())("Reads", 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(JSON.parse(textOf(top!.children![1]!)), ["12.5px", "0.5", "translateX(10px) rotate(-45deg) scale(1.5)", "red", "0px", "#FFF", "", "1", null, true, "k", "ab", "red", true]);
});

test("a style that the browser has and that nothing sets is empty", async () => {
  const { top, errors } = await (await more())("Unset", 0);
  assert.deepEqual([errors, JSON.parse(textOf(top!))], [[], ["", "", "", "", "", "", true]]);
  const { messages } = await (await more())("refuses-ownForm", 0);
  assert.match(messages[0]!, /may write this value in another way/);
  assert.match((await (await more())("refuses-otherName", 0)).messages[0]!, /another part of the style/);
});

test("an element knows its document, and its root also after React has taken it away", async () => {
  const show = await more();
  for (const said of ["document document, document document", "document b, document b"]) {
    const { top, errors } = await show("RootOf", said.startsWith("document d") ? 0 : 1);
    assert.deepEqual([textOf(top!), errors], [said, []]);
  }
});

test("an element is found by its id", async () => {
  const show = await more();
  for (const [frame, b] of [[0, "same"], [1, "null"]] as const) {
    const { top, errors } = await show("ById", frame);
    assert.deepEqual([textOf(top!), errors], [`true ${b} null S U I null g null`, []]);
  }
});

test("what is not certain or not supported is an error with its name, also if the project catches it", async () => {
  for (const name of ["innerHTML", "orderOfNothing", "offsetWidth", "classList", "cssText", "patches", "takes", "looksInClass", "describes", "listsClass", "unknownStatic", "looksStatic", "writesStatic", "endless", "endlessTurn", "style", "lists", "unknownStyle", "otherName", "partOfNew", "takesOther", "ownForm", "color", "digits", "part", "undefinedValue", "important", "event", "caught", "oldValue"]) {
    const { errors } = await (await more())(`refuses-${name}`, 0);
    assert.match(errors.join(), /^(BV3006 div ref: |BV3007 (the list of what is in )?(Node|(HTML|SVG)?Element)\b)[^,]*$/, name);
  }
  assert.deepEqual((await (await more())("Removes", 0)).errors, []);
});

test("a count that was in the picture of an earlier frame is told, also if only a later one is asked for", async () => {
  const { errors, messages } = await (await more())("ListensCountsOnce", 5);
  assert.deepEqual(errors, ['BV3008 a listener for "resize"']);
  assert.match(messages[0]!, /gave another picture/);
  assert.deepEqual((await (await more())("ListensCountsOnce", 1)).errors, []);
});

test("an element with a new key has no writes, and one that is gone changes nothing", async () => {
  const kept = await more();
  const opacity = [];
  for (const frame of [0, 1, 2, 3]) opacity.push((await kept("Kept", frame)).top!.style![0]![1]);
  assert.deepEqual(opacity, ["1", "0.5", "0.5", "1"]);
  const gone = await more();
  await gone("Gone", 1);
  assert.deepEqual((await gone("Gone", 2)).top!.children, []);
});

test("texts of React and of the project take turns in one tree", async () => {
  const show = await more();
  const texts = [];
  for (let frame = 0; frame < 6; frame++) texts.push(textOf((await show("Turns", frame)).top!));
  assert.deepEqual(texts, ["react0", "own1", "react1", "own3", "react2", "own5"]);
  const empty = await more();
  await empty("EmptyFirst", 0);
  assert.deepEqual([textOf((await empty("EmptyFirst", 1)).top!), (await empty("EmptyFirst", 2)).errors], ["x", []]);
});

test("after React has hidden an element, its own display is back and other writes are still there", async () => {
  const show = await more();
  const styles = [];
  for (const frame of [0, 1, 2]) styles.push(Object.fromEntries((await show("Hides", frame)).top!.style!));
  assert.deepEqual(styles, [{ display: "flex" }, { display: "grid", opacity: "0.5" }, { display: "flex", opacity: "0.5" }]);
});

test("an element knows what it is, as in a browser", async (t) => {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const realm of [bareRealm(), quickjs]) {
    const { top, errors } = await viewer(await load(realm, FOLLOWS + MORE))("Kinds", 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(JSON.parse(textOf(top!.children![0]!)), ["1110", "1101", "1110", "0000", "0000", "DIV", "svg", "path", "P", false, true, true, null, true, false, true, true, "TypeError"]);
  }
  // Without the switch the names are missing, as before.
  const without = await viewer(await load(bareRealm(), MORE))("Kinds", 0);
  assert.deepEqual(without.errors, ["BV3007 Node"]);
});

test("the classes answer what Chrome answered, in both engines", async () => {
  const wantedOwners = Object.entries({ ...(OWNERS as Record<string, unknown>) }).sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, owner]) => [id, owner === undefined ? "undefined" : owner]);
  for (const isQuick of [false, true]) {
    const textIn = async (scene: string, place: (top: ReplayedNode) => ReplayedNode) => {
      const quickjs = isQuick ? await quickJsRealm() : null;
      try {
        const { top, errors } = await viewer(await load(quickjs ?? bareRealm(), FOLLOWS + MORE))(scene, 0);
        assert.deepEqual(errors, []);
        return textOf(place(top!));
      } finally {
        quickjs?.dispose();
      }
    };
    assert.deepEqual(JSON.parse(await textIn("KindQuestions", (top) => top)), (QUESTIONS as [string, unknown][]).map(([, answer]) => answer));
    assert.equal(await textIn("Follows", (top) => top), "4 0 true");
    assert.deepEqual(JSON.parse(await textIn("Owners", (top) => top.children![0]!)), wantedOwners);
  }
});

test("what React has taken away from an <svg> has no owner any more", async () => {
  const show = await more();
  const owners = [];
  for (const frame of [0, 1]) owners.push(textOf((await show("OwnerOfGone", frame)).top!.children![0]!));
  assert.deepEqual(owners, ["svg svg", "null null"]);
});

test("two elements know which one comes first, also after React has moved them", async () => {
  // https://dom.spec.whatwg.org/#dom-node-comparedocumentposition
  const show = await more();
  for (const [frame, order] of [[0, "0 4 2 20 10 4 2 4"], [1, "0 4 2 20 10 4 2 2"]] as const) {
    const { top, errors } = await show("Order", frame);
    assert.deepEqual([errors, textOf(top!.children![0]!)], [[], order], `frame ${frame}`);
  }
  const gone = await more();
  assert.deepEqual([(await gone("OrderOfGone", 0)).errors, (await gone("OrderOfGone", 1)).errors], [[], ["BV3006 b ref: compareDocumentPosition()"]]);
});

test("SVG keeps the letters of a name, and HTML inside it does not", async () => {
  const { top } = await (await more())("Svg", 0);
  assert.deepEqual([top!.attributes, top!.children![0]!.children![0]!.attributes], [[["viewBox", "0 0 5 5"]], [["data-x", "1"]]]);
});

test("a listener that writes to a module gives the same frames in every run and for every number of workers", async () => {
  for (const [name, isWrong] of [["Size", false], ["Renders", false], ["Quiet", false], ["Random", false], ["Counts", true], ["Toggles", true]] as const) {
    for (const scene of [`Listens${name}`, `Listens${name}Memo`]) {
      const run = async (workers: number, first: number) => {
        const show = await more();
        const texts = new Map<number, string>();
        for (let frame = first; frame < 16; frame += workers) {
          const { top, errors } = await show(scene, frame);
          // What is counted and reaches the picture is told in every frame after the first event, which is right.
          assert.deepEqual(errors, isWrong && frame > 0 ? ['BV3008 a listener for "resize"'] : [], `${scene}, frame ${frame}`);
          texts.set(frame, textOf(top!));
        }
        return texts;
      };
      const every = await run(1, 0);
      assert.equal(every.size, 16);
      if (name === "Size") assert.equal(every.get(15), "15:6");
      assert.deepEqual(await run(1, 0), every);
      for (const workers of [4, 8]) for (let first = 0; first < workers; first += 3) for (const [frame, text] of await run(workers, first)) assert.equal(text, every.get(frame), `${scene}: ${workers} workers, frame ${frame}`);
      for (const frame of [1, 13]) assert.equal((await run(100, frame)).get(frame), every.get(frame), `${scene}: frame ${frame} alone`);
    }
  }
});
