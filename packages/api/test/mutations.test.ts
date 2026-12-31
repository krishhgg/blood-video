// MutationObserver for the attributes of an element behind a ref, if the time follows the video. The steps are those of fixtures/refs/cases.mjs.
// What Chrome says about them is in observed-mutations.json, see fixtures/mutations/record.mjs.
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer } from "./engine-host.ts";
// @ts-expect-error It is no TypeScript, because Chrome runs it too.
import { CASES, REFUSED } from "./fixtures/refs/cases.mjs";
import { CHILDREN } from "./fixtures/mutations/children.mjs";
import { HIDDEN } from "./fixtures/mutations/hidden.mjs";
import { SCENES } from "./fixtures/mutations/scenes.mjs";

const SCENE_NAMES = Object.keys(SCENES);
const cases = (CASES as unknown as { name: string; tag?: string; steps: [unknown[], unknown][] }[]).filter(({ steps }) => !steps.some(([, after]) => after === REFUSED));
const read = () => JSON.parse(readFileSync(new URL("observed-mutations.json", import.meta.url), "utf8")) as { steps: Record<string, string[][]>; hidden: Record<string, string[][]>; scenes: Record<string, unknown>; children: Record<string, { own: number[]; below: number[] }> };

const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
let script: string;
try {
  writeFileSync(join(folder, "package.json"), "{}");
  for (const name of ["hidden.mjs", "scenes.mjs"]) copyFileSync(join(import.meta.dirname, "fixtures/mutations", name), join(folder, name));
  writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
    import { createElement as h, Suspense, use, useEffect, useLayoutEffect, useRef, useState } from "react";
    import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
    import { HIDDEN } from "./hidden.mjs";
    import { SCENES } from "./scenes.mjs";
    const cases = ${JSON.stringify(cases, (_, value: unknown) => (value === undefined ? { nothing: 1 } : value))};
    globalThis.told = {};
    const child = (one) => Array.isArray(one) ? one.map(child) : one && typeof one === "object" ? h(one.tag, { key: "k" }, child(one.children)) : one;
    const given = (value) => value && value.nothing ? undefined : value;
    const Steps = ({ one }) => {
      const frame = useCurrentFrame();
      const ref = useRef(null);
      const observer = useRef(null);
      const steps = one.steps.map(([step]) => step);
      const { children, ...props } = JSON.parse(JSON.stringify(steps.slice(0, frame + 1).findLast(([kind]) => kind === "render")[1]));
      useLayoutEffect(() => {
        if (frame >= steps.length) return;
        const [kind, ...values] = steps[frame];
        const [name, value] = values.map(given);
        if (kind === "assign") ref.current.style[name] = value;
        else if (kind === "setProperty" || kind === "removeProperty") ref.current.style[kind](name, ...(values.length > 1 ? [value] : []));
        else if (kind === "text") ref.current.textContent = name;
        else if (kind !== "render") ref.current[kind](...values);
        if (frame === 0) {
          observer.current = new MutationObserver(() => {});
          observer.current.observe(ref.current, { attributes: true });
        }
        (told[one.name] ??= []).push(observer.current.takeRecords().map(({ attributeName }) => attributeName));
      }, [frame]);
      return h(one.tag ?? "div", { ...props, ref, ...(children === undefined ? {} : { children: child(children) }) });
    };
    const built = (one) => (Array.isArray(one) ? h(one[0], one[1], ...one.slice(2).map(built)) : one);
    const Children = ({ steps, options }) => {
      const frame = useCurrentFrame();
      const ref = useRef(null);
      const [tag, props, ...children] = steps.slice(0, frame + 1).findLast(Array.isArray);
      useLayoutEffect(() => {
        const step = steps[frame];
        if (step && !Array.isArray(step)) ref.current.textContent = step.write;
        if (frame === 0) new MutationObserver(() => {}).observe(ref.current, options);
      }, [frame]);
      return h(tag, { ...props, ref }, ...children.map(built));
    };
    const never = new Promise(() => {});
    const Loads = () => use(never);
    // Each step comes from a timer. A frame is not over while something loads, so all of them are in frame 0.
    const Hidden = ({ name, steps }) => {
      const [at, setAt] = useState(0);
      const ref = useRef(null);
      const observer = useRef(null);
      const [props, loads] = steps[at];
      useLayoutEffect(() => {
        if (at === 0) {
          observer.current = new MutationObserver(() => {});
          observer.current.observe(ref.current, { attributes: true });
        }
        (told[name] ??= []).push(observer.current.takeRecords().map(({ attributeName }) => attributeName));
        if (at + 1 < steps.length) setTimeout(() => setAt(at + 1), 10);
      }, [at]);
      return h(Suspense, null, h("p", { ...props, ref }), loads ? h(Loads) : null);
    };
    const inEffect = (run) => () => {
      const ref = useRef(null);
      useLayoutEffect(() => void run(ref.current), []);
      return h("p", { ref, id: "p" }, "text");
    };
    const observe = (options) => inEffect((element) => new MutationObserver(() => {}).observe(element, options));
    const scenes = {
      steps: () => h("main", null, cases.map((one) => h(Steps, { key: one.name, one }))),
      scenes: () => {
        const [handle] = useState(() => delayRender());
        useEffect(() => void (async () => {
          for (const [name, { run }] of Object.entries(SCENES)) told[name] = await run();
          continueRender(handle);
        })(), []);
        return null;
      },
      // As a component that copies the colour of its button, and waits for the next frame of the page to do so.
      later: () => {
        const frame = useCurrentFrame();
        const ref = useRef(null);
        useLayoutEffect(() => {
          const observer = new MutationObserver(() => requestAnimationFrame(() => ref.current.style.setProperty("--copy", ref.current.getAttribute("class"))));
          observer.observe(ref.current, { attributes: true });
          return () => observer.disconnect();
        }, []);
        return h("p", { ref, className: frame < 4 ? "red" : "blue" });
      },
      hides: () => {
        const frame = useCurrentFrame();
        const ref = useRef(null);
        const [waits] = useState(() => ({ promise: new Promise((done) => setTimeout(done, 100)) }));
        useLayoutEffect(() => {
          const observer = new MutationObserver((records) => (told.hides ??= []).push([frame, records.map(({ attributeName }) => attributeName)]));
          observer.observe(ref.current, { attributes: true });
        }, []);
        const Waits = () => (use(waits.promise), null);
        return h(Suspense, null, h("p", { ref }), frame > 1 ? h(Waits) : null);
      },
      hidden: () => h("main", null, Object.entries(HIDDEN).map(([name, { steps }]) => h(Hidden, { key: name, name, steps }))),
      throws: inEffect((element) => {
        new MutationObserver(() => { throw new Error("from the observer"); }).observe(element, { attributes: true });
        element.setAttribute("title", "a");
      }),
      children: Children,
      page: inEffect(() => new MutationObserver(() => {}).observe(document.documentElement, { childList: true })),
      subtree: observe({ attributes: true, childList: true, subtree: true }),
      text: observe({ characterData: true }),
      // It no longer watches: first by other options, then not at all.
      stopped: () => {
        const frame = useCurrentFrame();
        const ref = useRef(null);
        useLayoutEffect(() => {
          const [first, second] = [new MutationObserver(() => {}), new MutationObserver(() => {})];
          for (const one of [first, second]) one.observe(ref.current, { childList: true, subtree: true });
          first.observe(ref.current, { attributes: true });
          second.disconnect();
        }, []);
        return h("p", { ref }, frame > 0 ? h("b") : null);
      },
      oldValue: observe({ attributeOldValue: true }),
      other: inEffect(() => new MutationObserver(() => {}).observe({}, { attributes: true })),
      nodes: inEffect((element) => {
        const observer = new MutationObserver(() => {});
        observer.observe(element, { attributes: true });
        element.setAttribute("title", "a");
        observer.takeRecords()[0].addedNodes.length;
      }),
    };
    registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 100 })));
  `);
  script = `globalThis.bloodVideo = { time: "video" };\n${await bundled(join(folder, "index.ts"))}`;
} finally {
  rmSync(folder, { recursive: true, force: true });
}

async function viewer(realm = bareRealm()) {
  const host = await load(realm, script);
  return async (composition: string, frame: number, props: object = {}) => {
    const { status, diagnostics } = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame });
    const errors = diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature, message }) => `${code} ${feature}: ${message}`);
    return { status, errors, told: JSON.parse(realm.run("JSON.stringify(told)")) as Record<string, unknown> };
  };
}
const LAST = Math.max(...cases.map(({ steps }) => steps.length)) - 1;

for (const [engine, realm] of [["Node", bareRealm], ["QuickJS", quickJsRealm]] as const) {
  test(`An observer hears of the same writes as in Chrome (${engine})`, async () => {
    const show = await viewer(await realm());
    const { errors, told } = await show("steps", LAST);
    assert.deepEqual(errors, []);
    const { steps, scenes } = read();
    assert.deepEqual(told, Object.fromEntries(cases.map(({ name }) => [name, steps[name]])));
    const second = await (await viewer(await realm()))("scenes", 0);
    assert.deepEqual([second.errors, second.told], [[], scenes]);
    assert.deepEqual(Object.keys(scenes), SCENE_NAMES);
  });
}

const copyIn = (replayer: Replayer) => replayer.tree()[0]?.style?.find(([name]) => name === "--copy")?.[1];
test("A function that is told can wait for the next frame of the page", async () => {
  const host = await load(bareRealm(), script);
  const replayer = new Replayer();
  const copies: (string | undefined)[] = [];
  for (let frame = 0; frame < 8; frame++) {
    const answer = await ask(host, { kind: "frame", composition: "later", props: "{}", frame });
    assert.equal(answer.status, "frame");
    if (answer.status === "frame") copies.push(copyIn(replayer.apply(answer.bytes)));
  }
  // Nothing changes before frame 4. Then its class does. The copy is a write too, so it is told and copied once more. That changes nothing, so it ends.
  assert.deepEqual(copies.slice(0, 4), [undefined, undefined, undefined, undefined]);
  assert.equal(copies.at(-1), "blue");
  // The same if only the last frame is asked for.
  const last = await ask(await load(bareRealm(), script), { kind: "frame", composition: "later", props: "{}", frame: 7 });
  assert.equal(last.status, "frame");
  if (last.status === "frame") assert.equal(copyIn(new Replayer().apply(last.bytes)), "blue");
});

test("React hides and shows an element with a write to its style", async () => {
  const show = await viewer();
  const { errors, told } = await show("hides", 9);
  assert.deepEqual(errors, []);
  assert.deepEqual((told["hides"] as [number, string[]][]).map(([, names]) => names), [["style"], ["style"]]);
});

test("What React changes on an element that it has hidden is heard as in Chrome", async () => {
  const { errors, told } = await (await viewer())("hidden", 3);
  assert.deepEqual([errors, told], [[], read().hidden]);
});

test("What an observer does not know is an error with its name", async () => {
  const cases: Record<string, RegExp> = {
    throws: /^BV3001 .*from the observer/,
    page: /^BV3007 MutationObserver\.observe\(\): of document\.documentElement, only the attributes/,
    subtree: /^BV3007 MutationObserver\.observe\(\): only the attributes of the element itself/,
    text: /^BV3007 MutationObserver\.observe\(\): a change of a text/,
    oldValue: /^BV3007 MutationObserver\.observe\(\): the value from before/,
    other: /^BV3007 MutationObserver\.observe\(\): only document\.documentElement and the element of a ref/,
    nodes: /^BV3007 MutationRecord\.addedNodes: /,
  };
  for (const [name, wanted] of Object.entries(cases)) {
    const { errors } = await (await viewer())(name, 0);
    assert.equal(errors.length, 1, name);
    assert.match(errors[0]!, wanted, name);
  }
});

for (const which of ["own", "below"] as const) {
  test(`A change of children is an error where an observer in Chrome hears of it (${which})`, async () => {
    const { children } = read();
    assert.deepEqual(Object.keys(children), CHILDREN.map(({ name }) => name));
    const options = { childList: true, subtree: which === "below" };
    for (const { name, steps } of CHILDREN) {
      const [first] = children[name]![which];
      const show = await viewer();
      if ((first ?? steps.length) > 0) {
        const before = await show("children", (first ?? steps.length) - 1, { steps, options });
        assert.deepEqual([before.status, before.errors], ["frame", []], name);
      }
      if (first === undefined) continue;
      const { errors } = await show("children", first, { steps, options });
      assert.equal(errors.length, 1, name);
      assert.match(errors[0]!, /^BV3007 MutationObserver\.observe\(\): a child was added, moved or taken away/, name);
    }
  });
}

test("An observer that no longer watches children hears of none", async () => {
  const { status, errors } = await (await viewer())("stopped", 2);
  assert.deepEqual([status, errors], ["frame", []]);
});
