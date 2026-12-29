// Elements share what is equal, to save memory. So nobody may change it for one of them.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer } from "./engine-host.ts";
import { rememberSource, sourceOf } from "../src/sources.ts";
import { contentOf } from "../src/style.ts";
import { append, HostElement, HostText, NO_NODES, place, take } from "../src/tree.ts";

const placeOf = (file: string, line: number, column: number) => {
  const props = {};
  rememberSource(props, { file, line, column });
  return sourceOf(props)!;
};

test("equal positions are one object, and others are not mixed up", () => {
  assert.equal(placeOf("a.tsx", 2, 3), placeOf("a.tsx", 2, 3));
  assert.equal(placeOf("a.tsx", 9, 9), placeOf("a.tsx", 9, 9), "also a second place in the same file");
  // The last two would have the same number as the one before them.
  for (const [file, line, column] of [["a.tsx", 2, 3], ["b.tsx", 2, 3], ["a.tsx", 3, 2], ["a.tsx", 1, 65539], ["a.tsx", 2, 3], ["a.tsx", 4294967295, 1], ["a.tsx", 4294967294, 65537]] as const) assert.deepEqual(placeOf(file, line, column), { file, line, column });
});

test("a shared position cannot be changed", () => {
  const place = placeOf("a.tsx", 5, 6) as { line: number };
  assert.throws(() => (place.line = 7), TypeError);
  assert.equal(placeOf("a.tsx", 5, 6).line, 5);
});

test("props that are frozen, given twice or already placed keep the last position", () => {
  const frozen = Object.freeze({ a: 1 });
  const props = { a: 1 };
  for (const line of [1, 2]) {
    for (const one of [frozen, props]) {
      rememberSource(one, { file: "a.tsx", line, column: 1 });
      assert.deepEqual(sourceOf(one), { file: "a.tsx", line, column: 1 });
    }
  }
  Object.freeze(props);
  assert.equal(sourceOf(props)!.line, 2);
  rememberSource(props, { file: "a.tsx", line: 3, column: 1 });
  assert.equal(sourceOf(props)!.line, 3);
  assert.deepEqual([sourceOf({ ...props }), sourceOf(Object.create(props) as object), sourceOf({})], [null, null, null]);
});

test("props of every kind keep the last position in both engines, and none of their code runs", async () => {
  const project = `// @ts-nocheck
    import { registerRoot } from "remotion";
    import { rememberSource, sourceOf } from "./sources.ts";
    const give = (props, line) => { rememberSource(props, { file: "a.tsx", line, column: 1 }); return sourceOf(props)?.line; };
    const twice = (props, change = (it) => it) => { const first = give(props, 1); change(props); return [first, sourceOf(props)?.line, give(props, 2), give(props, 3)]; };
    const traps = [];
    const watch = new Proxy({}, { get: (_, name) => (...all) => { traps.push(name); return Reflect[name](...all); } });
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const closed = new WeakSet();
    let refused = 0;
    globalThis.refuse = (props) => { if (closed.has(props)) { refused++; throw new TypeError("no new fields"); } };
    const close = (how) => (props) => { closed.add(props); return Object[how](props); };
    const changes = { freeze: close("freeze"), seal: close("seal"), preventExtensions: close("preventExtensions") };
    const kinds = () => ({
      plain: twice({ a: 1 }),
      ...Object.fromEntries(Object.entries(changes).flatMap(([name, change]) => [[name + " before", twice(change({ a: 1 }))], [name + " after", twice({ a: 1 }, change)]])),
      proxy: twice(new Proxy({}, watch)),
      "proxy of frozen props": twice(new Proxy(Object.freeze({}), watch)),
      revoked: twice(revoked.proxy),
    });
    const early = changes.freeze({});
    const placed = {};
    give(early, 7);
    give(placed, 8);
    const first = kinds();
    // More of them than the number of tries, so that later ones take the other way.
    const wrong = Array.from({ length: 300 }, (_, i) => twice(changes.freeze({ i })).join()).filter((lines) => lines !== "1,1,2,3");
    const kept = [sourceOf(early).line, sourceOf(placed).line, give(early, 9), give(placed, 10)];
    globalThis.said = { first, wrong, kept, later: kinds(), traps, refused };
    registerRoot(() => null);`;
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  const quickjs = await quickJsRealm();
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.tsx"), project);
    const source = readFileSync(join(import.meta.dirname, "../src/sources.ts"), "utf8");
    writeFileSync(join(folder, "sources.ts"), source);
    const script = await bundled(join(folder, "index.tsx"));
    // Once more with frozen, sealed and closed props that take no field, for the other way to keep a position.
    const refusing = source.replace("    return object;", "    globalThis.refuse(object);\n    return object;");
    assert.notEqual(refusing, source);
    writeFileSync(join(folder, "sources.ts"), `// @ts-nocheck\n${refusing}`);
    const other = await bundled(join(folder, "index.tsx"));
    for (const [engine, realm, code, tries] of [["V8", bareRealm(), script, 0], ["QuickJS", quickjs, script, 0], ["V8, no field", bareRealm(), other, 100]] as const) {
      await load(realm, code);
      const { first, later, ...rest } = JSON.parse(realm.run("JSON.stringify(said)")) as Record<string, Record<string, unknown>>;
      assert.deepEqual(rest, { wrong: [], kept: [7, 8, 9, 10], traps: [], refused: tries }, engine);
      for (const kinds of [first!, later!]) {
        assert.equal(Object.keys(kinds).length, 10);
        for (const [kind, lines] of Object.entries(kinds)) assert.deepEqual(lines, [1, 1, 2, 3], `${engine}: ${kind}`);
      }
    }
  } finally {
    quickjs.dispose();
    rmSync(folder, { recursive: true, force: true });
  }
});

const styled = (style: object) => contentOf("p", { style }, null);
test("equal lists of style names are one object that cannot be changed", () => {
  const [one, two] = [styled({ marginTop: 1, color: "red" }), styled({ marginTop: 2, color: "blue" })];
  assert.equal(one.style.names, two.style.names);
  assert.equal(one.written!.keys, two.written!.keys);
  assert.deepEqual([one.style.names, one.written!.keys], [["margin-top", "color"], ["marginTop", "color"]]);
  assert.deepEqual([one.style.values, two.style.values], [["1px", "red"], ["2px", "blue"]]);
  for (const list of [one.style.names, one.written!.keys]) {
    assert.throws(() => (list as string[]).push("top"), TypeError);
    assert.throws(() => ((list as string[])[0] = "top"), TypeError);
  }
  // The order and the borders between names count.
  assert.deepEqual(styled({ color: "red", marginTop: 1 }).style.names, ["color", "margin-top"]);
  assert.deepEqual([styled({ "--a,--b": 1 }).style.names, styled({ "--a": 1, "--b": 1 }).style.names], [["--a,--b"], ["--a", "--b"]]);
});

test("elements without a problem share one empty list, and one with a problem gets its own", () => {
  const fine = contentOf("p", {}, null);
  const wrong = contentOf("p", { style: { width: NaN, height: Infinity }, onLoad: () => {} }, null);
  const also = contentOf("p", { dangerouslySetInnerHTML: { __html: "x" } }, null);
  const after = contentOf("p", { title: "x" }, null);
  assert.deepEqual([wrong, also].map(({ problems }) => problems.map(({ feature }) => feature)), [["width: NaN", "height: Infinity", "onLoad"], ["dangerouslySetInnerHTML"]]);
  assert.equal(fine.problems, after.problems);
  assert.deepEqual(fine.problems, []);
  assert.throws(() => (fine.problems as unknown[]).push("x"), TypeError);
});

test("elements without children share one empty list, and a first child makes a new one", () => {
  const [parent, other] = [new HostElement("div", {}), new HostElement("div", {})];
  const [one, two] = [new HostElement("b", {}), new HostText("two")];
  const children = () => [parent.children, other.children].map((list) => [...list]);
  assert.equal(parent.children, other.children);
  append(parent, one);
  assert.deepEqual(children(), [[one], []]);
  take(parent, one);
  assert.deepEqual(children(), [[], []]);
  place(parent, two, null);
  place(parent, one, two);
  assert.deepEqual(children(), [[one, two], []]);
  place(other, two, null);
  assert.deepEqual(children(), [[one, two], [two]]);
  assert.deepEqual(NO_NODES, []);
  assert.throws(() => (NO_NODES as unknown[]).push(one), TypeError);
});

test("new names in every frame do not fill the memory, and stay right", () => {
  for (let i = 0; i < 3000; i++) assert.deepEqual(styled({ [`--n${i}`]: i }).style, { names: [`--n${i}`], values: [String(i)] });
  // The first ones are still shared, the last ones are not, and neither can be changed.
  assert.equal(styled({ "--n0": 1 }).style.names, styled({ "--n0": 1 }).style.names);
  const last = styled({ "--n2999": 1 }).style.names;
  assert.notEqual(styled({ "--n2999": 1 }).style.names, last);
  assert.throws(() => (last as string[]).push("top"), TypeError);
});

test("made-up positions in every frame do not fill the memory, and stay right", () => {
  const first = placeOf("first.tsx", 1, 1);
  // Half of them in one file, and half in files of their own.
  for (let i = 1; i <= 15_000; i++) {
    const [file, line] = i % 2 ? ["made-up.mdx", i] : [`${i}.mdx`, 1];
    assert.deepEqual(placeOf(file, line, 2), { file, line, column: 2 });
  }
  // The first ones are still shared, the last ones are not, and neither can be changed.
  assert.equal(placeOf("first.tsx", 1, 1), first);
  for (const [file, line] of [["made-up.mdx", 14_999], ["15000.mdx", 1]] as const) {
    const last = placeOf(file, line, 2) as { line: number };
    assert.notEqual(placeOf(file, line, 2), last);
    assert.throws(() => (last.line = 7), TypeError);
  }
});

test("a component that gets hold of what elements share cannot change it", async () => {
  // Nothing hands these objects to a project. So this one goes out of its way: it replaces Object.freeze() to see them.
  const project = `// @ts-nocheck
    import { useEffect } from "react";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    const freeze = Object.freeze;
    const lists = [], places = [];
    Object.freeze = (value) => { if (Array.isArray(value) && value.length === 2) lists.push(value); if (value?.column) places.push(value); return freeze(value); };
    const attempts = {
      "write to a list": () => { lists.forEach((list) => { list[0] = "top"; }); },
      "empty a list": () => { lists.forEach((list) => { list.length = 0; }); },
      "write to a position": () => { places.forEach((place) => { place.line = 99; }); },
      sort: () => lists.forEach((list) => list.sort()),
      reverse: () => lists.forEach((list) => list.reverse()),
      push: () => lists.forEach((list) => list.push("top")),
      splice: () => lists.forEach((list) => list.splice(0, 1)),
      defineProperty: () => places.forEach((place) => Object.defineProperty(place, "line", { value: 99 })),
    };
    globalThis.said = {};
    // Whatever a component can find out about its props, there is no position in them.
    const Looks = (props) => {
      const inside = {};
      for (const name in props) inside[name] = "for";
      said.props = [Object.keys(props), Reflect.ownKeys(props), Object.getOwnPropertySymbols(props), Object.keys(Object.getOwnPropertyDescriptors(props)), Object.keys(inside), Object.keys({ ...props }), Object.keys(JSON.parse(JSON.stringify(props))), Object.isSealed(Object.seal(props)), Object.isFrozen(Object.freeze(props)), Reflect.ownKeys(props)];
      return null;
    };
    const Scene = () => {
      const f = useCurrentFrame();
      useEffect(() => {
        if (f !== 0) return;
        said.seen = lists.length > 0 && places.length > 0;
        for (const [name, run] of Object.entries(attempts)) try { run(); said[name] = "ignored"; } catch (error) { said[name] = error.name; }
      }, [f]);
      return <><Looks a="1" /><p style={{ marginTop: f, color: "red" }}>one</p><p style={{ marginTop: 2, color: "blue" }}>two</p>{f > 0 && <b style={{ marginTop: 3, color: "green" }}>new</b>}</>;
    };
    registerRoot(() => <Composition id="A" component={Scene} width={6} height={4} fps={30} durationInFrames={9} />);`;
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  const quickjs = await quickJsRealm();
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.tsx"), project);
    const script = await bundled(join(folder, "index.tsx"));
    const frames = async (realm: Parameters<typeof load>[0], order: number[]) => {
      const host = await load(realm, script);
      const replayer = new Replayer();
      const trees: unknown[] = [];
      for (const frame of order) {
        const result = await ask(host, { kind: "frame", composition: "A", props: "{}", frame });
        assert.ok(result.status === "frame");
        assert.deepEqual(result.diagnostics, []);
        trees.push(replayer.apply(result.bytes).tree());
      }
      return trees;
    };
    const [alone] = await frames(bareRealm(), [1]);
    assert.match(JSON.stringify(alone), /margin-top.*"source":"index.tsx:\d+:/);
    for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
      const [, after, , again] = await frames(realm, [0, 1, 0, 1]);
      assert.deepEqual([after, again], [alone, alone], engine);
      const { seen, props, ...said } = JSON.parse(realm.run("JSON.stringify(said)")) as Record<string, unknown>;
      assert.equal(seen, true);
      assert.deepEqual(props, [["a"], ["a"], [], ["a"], ["a"], ["a"], ["a"], true, true, ["a"]], engine);
      // Those that call a method always throw. A plain write throws in strict code only.
      for (const [name, outcome] of Object.entries(said)) assert.ok(outcome === "TypeError" || (/^(write|empty)/.test(name) && outcome === "ignored"), `${engine}: ${name} ${String(outcome)}`);
    }
  } finally {
    quickjs.dispose();
    rmSync(folder, { recursive: true, force: true });
  }
});
