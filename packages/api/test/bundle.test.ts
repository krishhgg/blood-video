// Whole projects through the development bundler, in Node, in a bare V8 context and in QuickJS.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bundle } from "@blood-video/dev-bundler";
import { bareRealm, bundled, fixture, load, nodeRealm, quickJsRealm } from "./bundle-host.ts";
import { dateTexts, textsWithoutDigits } from "./date-texts.ts";
import { ask, frame, type Host, type ReplayedNode, Replayer, shuffled } from "./engine-host.ts";

const FRAMES = 150;
const all = Array.from({ length: FRAMES }, (_, i) => i);
const titleCard = await bundled(join(fixture("title-card"), "src/index.ts"));

async function messages(host: Host, frames: readonly number[]): Promise<Uint8Array[]> {
  const sent: Uint8Array[] = [];
  for (const at of frames) {
    const { bytes, diagnostics } = await frame(host, "TitleCard", at);
    assert.deepEqual(diagnostics, [], `frame ${at}`);
    sent.push(bytes);
  }
  return sent;
}
function trees(frames: readonly number[], sent: Uint8Array[]): Map<number, ReplayedNode[]> {
  const replayer = new Replayer();
  return new Map(frames.map((at, index) => [at, replayer.apply(sent[index]!).tree()]));
}
const bare = async () => load(bareRealm(), titleCard);
const inOrder = await messages(await bare(), all);
const expected = trees(all, inOrder);

test("nothing of ours looks like code that makes a style sheet", () => {
  // `makes_sheets` in pkg/scene/src/sheet.blood looks for these. One of them would make every class an error, in every project.
  assert.match(titleCard, /\bimport_react = __toESM\(require_react\(\)/);
  assert.match(titleCard, /\bvar require_react = __commonJS\(\{\s+"blood-video:npm\/react\/index\.js"\(/);
  assert.doesNotMatch(titleCard, /outerHTML|insertAdjacentHTML|createContextualFragment|parseFromString|parseHTMLUnsafe|setHTML|insertHTML|document\.write|transformToFragment|\binnerHTML(?! [a-z])/);
  const rest = titleCard.replaceAll(/\bimport_react\d*(\.default)?\.createElement\b|\bexports\.createElement =/g, "");
  assert.doesNotMatch(rest, /styleSheets|insertRule|addRule|appendRule|deleteRule|replaceSync|cssRules|selectorText|\.sheet\b|<style|<link|createElement|getElementsByTagName|querySelector/i);
});

test("the title card has 150 frames without a diagnostic, and it moves", () => {
  assert.equal(inOrder.length, FRAMES);
  assert.ok(new Set([...expected.values()].map((tree) => JSON.stringify(tree))).size > 100);
  const text = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? text(node.children!)).join(" ");
  assert.match(text(expected.get(100)!), /The.*River.*Keeps.*Its.*Own.*Time/s);
});

test("the six harbour notes draw without a diagnostic, with the late text only in the second half", async () => {
  const script = await bundled(join(fixture("harbour-notes"), "src/index.ts"));
  for (const id of ["Wide", "Tall", "Small", "WideRich", "TallRich", "SmallRich"]) {
    const host = await load(bareRealm(), script), replayer = new Replayer(), different = new Set<string>();
    for (let at = 0; at < 60; at++) {
      const { bytes, diagnostics } = await frame(host, id, at);
      assert.deepEqual(diagnostics, [], `${id}, frame ${at}`);
      const tree = JSON.stringify(replayer.apply(bytes).tree());
      assert.equal(tree.includes("High water"), at >= 30, `${id}, frame ${at}`);
      assert.ok(tree.includes("Harbour notes"), `${id}, frame ${at}`);
      different.add(tree);
    }
    assert.ok(different.size > 40, `${id} moves`);
  }
});

// The Math functions that engines round differently. The Blood engine replaces them after the bundle could have kept the old ones,
// so this does the same, with functions that are only good enough to be equal everywhere.
const SHARED_MATH = `{
  const exp = (x) => { let sum = 1, term = 1; const small = x / 1024; for (let i = 1; i < 12; i++) sum += term *= small / i; for (let i = 0; i < 10; i++) sum *= sum; return sum; };
  const sin = (x) => { x -= Math.round(x / 6.283185307179586) * 6.283185307179586; let sum = x, term = x; for (let i = 1; i < 16; i++) sum += term *= -x * x / (2 * i * (2 * i + 1)); return sum; };
  Object.assign(Math, { exp, sin, cos: (x) => sin(x + 1.5707963267948966), pow: (x, y) => { let result = 1; for (let i = 0; i < y; i++) result *= x; return result; } });
}`;
test("QuickJS sends the same bytes as V8 when both have the same Math", async (t) => {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  const theirs = await messages(await load(quickjs, titleCard, SHARED_MATH), all);
  const ours = await messages(await load(bareRealm(), titleCard, SHARED_MATH), all);
  assert.deepEqual(theirs, ours);
  assert.notDeepEqual(ours, inOrder, "the replaced functions were used");
});

// What a plain engine lacks or does in its own way: dates and their texts, random values while loading, timers while loading, and Math.pow.
const HABITS = `
  import { createElement } from "react";
  import { Composition, Easing, registerRoot, useCurrentFrame } from "remotion";
  const texts = ["2020-06-01", "2020-06-01T10:00", "2020-06-01T10:00:00+02:00", "June 1, 2020", "Jun 1 2020 10:00", "2020-06-01 10:00", "1 June 2020 10:00 GMT+0200", "6/1/2020"];
  const id = crypto.randomUUID();
  let late = "";
  Promise.resolve().then(() => setTimeout(() => (late = "late"), 5));
  const Habits = () => {
    const f = useCurrentFrame();
    const dates = [...texts.map((text) => new Date(text)), new Date(2020, f, 1, 5), new Date(0)];
    return createElement("p", null, JSON.stringify([id, late, dates.map((date) => [String(date), date.getHours(), date.getTimezoneOffset()]), Easing.exp(f / 7), Easing.poly(3)(f / 7)]));
  };
  registerRoot(() => createElement(Composition, { id: "Habits", component: Habits, width: 6, height: 4, fps: 30, durationInFrames: 9 }));
`;
test("dates, random values and timers are the same in V8 and in QuickJS, in any time zone", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  const zone = process.env["TZ"];
  const quickjs = await quickJsRealm();
  t.after(() => {
    rmSync(folder, { recursive: true, force: true });
    quickjs.dispose();
    if (zone === undefined) delete process.env["TZ"];
    else process.env["TZ"] = zone;
  });
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "index.ts"), HABITS);
  const script = await bundled(join(folder, "index.ts"));
  const seen: string[][] = [];
  for (const [realm, TZ] of [[bareRealm(), "America/Los_Angeles"], [bareRealm(), "Asia/Kolkata"], [quickjs, "UTC"]] as const) {
    process.env["TZ"] = TZ;
    const host = await load(realm, script, SHARED_MATH);
    const replayer = new Replayer();
    const shown: string[] = [];
    for (const at of [0, 5, 8]) {
      const { bytes, diagnostics } = await frame(host, "Habits", at);
      assert.deepEqual(diagnostics.map(({ code, feature }) => [code, feature]), [["BV3008", "crypto.randomUUID()"]]);
      shown.push(JSON.stringify(replayer.apply(bytes).tree()));
    }
    seen.push(shown);
  }
  assert.match(seen[0]![0]!, /late.*Mon Jun 01 2020 10:00:00 GMT\+0000/);
  // Frame 5. The shared pow() gives 1 for a power that is not positive. An operator in its place would give 0.138.
  const [{ children: [{ text }] }] = JSON.parse(seen[0]![1]!) as [{ children: [{ text: string }] }];
  assert.equal((JSON.parse(text) as unknown[])[3], 1, "Easing.exp() uses the shared pow()");
  assert.deepEqual(seen[1], seen[0]);
  assert.deepEqual(seen[2], seen[0]);
});

// A module that does things while it loads. The project imports it before "remotion", after it, or before React.
const EARLY = `
  export const seen = { late: "early", ticks: 0, values: [Math.random(), Date.now(), String(new Date()), performance.now(), crypto.randomUUID(), Math.random(), typeof Temporal, typeof setInterval, typeof clearTimeout] };
  for (const use of [() => new Intl.NumberFormat("en"), () => (1.5).toLocaleString()]) try { use(); } catch (error) { seen.values.push(String(error)); }
  setTimeout((text) => (seen.late = text), 20, "late");
  clearTimeout(setTimeout(() => (seen.late = "stopped"), 30));
  const ticking = setInterval(() => { if (++seen.ticks === 3) clearInterval(ticking); }, 5);
`;
const LATER = `
  registerRoot(() => createElement(Composition, { id: "Order", component: () => createElement("p", { title: String(useCurrentFrame()) }, JSON.stringify(seen)), width: 6, height: 4, fps: 30, durationInFrames: 9 }));
`;
const IMPORTS = ['import { seen } from "./early";', 'import { Composition, registerRoot, useCurrentFrame } from "remotion";', 'import { createElement } from "react";'];
test("a module that uses timers, clocks and random values gives the same wherever the project imports it", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "early.ts"), `// @ts-nocheck\n${EARLY}`);
  const [early, remotion, react] = IMPORTS as [string, string, string];
  let expected: unknown = null;
  for (const order of [[remotion, react, early], [react, early, remotion], [early, remotion, react], [early, react, remotion]]) {
    writeFileSync(join(folder, "index.ts"), `${order.join("\n")}\n${LATER}`);
    const script = await bundled(join(folder, "index.ts"));
    for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", await quickJsRealm()]] as const) {
      const host = await load(realm, script);
      const replayer = new Replayer();
      const shown = [];
      for (const at of [4, 0, 8]) {
        const { bytes, diagnostics } = await frame(host, "Order", at);
        shown.push([Array.from(bytes), diagnostics, replayer.apply(bytes).tree()]);
      }
      if ("dispose" in realm) realm.dispose();
      const what = `${order[0]} first, in ${engine}`;
      assert.match(JSON.stringify(shown[0]![2]), /late.{1,9}:.{1,9}late.*ticks.{1,9}:3/, what);
      expected ??= shown;
      assert.deepEqual(shown, expected, what);
    }
  }
});

test("a text means the same date in V8 and in QuickJS, in any time zone", async (t) => {
  const zone = process.env["TZ"];
  const quickjs = await quickJsRealm();
  t.after(() => {
    quickjs.dispose();
    if (zone === undefined) delete process.env["TZ"];
    else process.env["TZ"] = zone;
  });
  const texts = dateTexts(5000);
  const noDigits = JSON.stringify(textsWithoutDigits(5000));
  // Only the dates, without the rest of the package, so that each text can be refused.
  const dates = stripTypeScriptTypes(readFileSync(join(import.meta.dirname, "../src/dates.ts"), "utf8")).replace(/^import .*$/m, "").replace("export function", "function");
  const RAW = 'String(Date.parse("2020-06-01 10:00"))';
  const READ = `{
    const refuse = () => { throw "refused"; };
    ${dates}
    const Ours = utcDates(() => 0);
    globalThis.readDates = (texts) => JSON.stringify(texts.map((text) => { try { return [Ours.parse(text), new Ours(text).getTime(), String(new Ours(text))]; } catch (error) { if (error !== "refused") throw error; return error; } }));
  }`;
  const seen: string[] = [];
  for (const realm of [bareRealm(), quickjs]) {
    const raw = new Set<string>();
    for (const [i, TZ] of ["America/Los_Angeles", "Asia/Kolkata", "UTC"].entries()) {
      process.env["TZ"] = TZ;
      raw.add(realm.run(RAW));
      if (i === 0) realm.run(`${READ}\n;""`);
      assert.equal(realm.run(`${noDigits}.filter((text) => !Number.isNaN(Date.parse(text)) || !Number.isNaN(new Date(text).getTime())).length`), "0", "the engine reads no date without a digit");
      seen.push(realm.run(`readDates(${JSON.stringify(texts)})`));
    }
    assert.equal(raw.size, 3, "the engine itself reads three different times");
  }
  const read = (JSON.parse(seen[0]!) as unknown[]).filter((one) => one !== "refused").length;
  assert.ok(read > 1000 && read < 4000, `${read} read`);
  for (const [i, one] of seen.entries()) assert.ok(one === seen[0], `run ${i} reads the same dates`);
});

for (const [name, order] of Object.entries({ reversed: all.toReversed(), shuffled: shuffled(all), "from frame 100": all.slice(100), "every seventh": all.filter((at) => at % 7 === 0) })) {
  test(`the title card has the same trees ${name}`, async () => {
    for (const [at, tree] of trees(order, await messages(await bare(), order))) assert.deepEqual(tree, expected.get(at), `frame ${at}`);
  });
}

for (const name of ["audio-and-blur", "late-audio"]) {
  test(`${name}: Audio is in the message from its first frame, with file and line`, async () => {
    const folder = fixture(`refusals/${name}`);
    const { composition, unsupported } = JSON.parse(readFileSync(join(folder, "expected.json"), "utf8")) as { composition: string; unsupported: { feature: string; firstFrame: number; file: string; line: number; text: string }[] };
    const wanted = unsupported.filter(({ feature }) => feature === "Audio");
    assert.equal(wanted.length, 1);
    const [{ firstFrame, file, line, text }] = wanted as [(typeof wanted)[0]];
    const host = await load(bareRealm(), await bundled(join(folder, "src/index.ts")));
    const column = readFileSync(join(folder, file), "utf8").split("\n")[line - 1]!.indexOf(text) + 1;
    const replayer = new Replayer();
    for (let at = 0; at < 60; at++) {
      const { bytes, diagnostics } = await frame(host, composition, at);
      assert.deepEqual(diagnostics, []);
      const { sounds } = replayer.apply(bytes);
      assert.deepEqual(sounds.map(({ asset, source }) => [asset, source]), at < firstFrame ? [] : [["/public/chime.wav", `${file}:${line}:${column}`]], `frame ${at}`);
    }
  });
}

test("the compositions of a project can be listed", async () => {
  const result = await ask(await bare(), { kind: "list" });
  assert.ok(result.status === "compositions" && result.compositions.length === 1);
  const [{ id, width, height, fps, durationInFrames, diagnostics }] = result.compositions as [(typeof result.compositions)[0]];
  assert.deepEqual({ id, width, height, fps, durationInFrames, diagnostics }, { id: "TitleCard", width: 1920, height: 1080, fps: 30, durationInFrames: FRAMES, diagnostics: [] });
});

test("an import that we do not have is named, not undefined", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  const names = ["Video", "VERSION", "OffthreadVideo", "getStaticFiles", "Html5Video"];
  const codes = async (code: string) => {
    writeFileSync(join(folder, "index.ts"), code);
    const { ok, diagnostics } = await bundle({ entry: join(folder, "index.ts") });
    assert.equal(ok, false);
    return diagnostics.map(({ code, severity, feature }) => [code, severity, feature]);
  };
  assert.deepEqual(await codes('import "@remotion/three";\n'), [["BV1001", "error", "@remotion/three"]]);
  assert.deepEqual((await codes('import { Audio, Video } from "@remotion/media";\nconsole.log(Audio, Video);\n')).map(([code, severity]) => [code, severity]), [["BV1002", "error"]]);
  const found = await codes(names.map((name) => `import { ${name} } from "remotion";\nconsole.log(${name});\n`).join(""));
  assert.deepEqual(found.map(([code, severity]) => [code, severity]), names.map(() => ["BV1002", "error"]));
  for (const [index, name] of names.entries()) assert.match(found[index]![2]!, new RegExp(`\\b${name}\\b`));
});

test("a project imports @remotion/transitions by the documented names, and what we do not have is an error by name", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  const entry = join(folder, "index.tsx");
  writeFileSync(entry, `import { linearTiming, springTiming, TransitionSeries, useTransitionProgress } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { none } from "@remotion/transitions/none";
import { slide } from "@remotion/transitions/slide";
import { Composition, registerRoot } from "remotion";
const Progress = () => <>{JSON.stringify(useTransitionProgress())}</>;
const Video = () => <TransitionSeries>
  <TransitionSeries.Sequence durationInFrames={10}>a</TransitionSeries.Sequence>
  <TransitionSeries.Transition timing={linearTiming({ durationInFrames: 4 })} presentation={fade()} />
  <TransitionSeries.Sequence durationInFrames={10}><Progress /></TransitionSeries.Sequence>
  <TransitionSeries.Transition timing={springTiming({ config: { damping: 200 }, durationInFrames: 4 })} presentation={slide()} />
  <TransitionSeries.Sequence durationInFrames={10}>c</TransitionSeries.Sequence>
  <TransitionSeries.Transition timing={linearTiming({ durationInFrames: 4 })} presentation={none()} />
</TransitionSeries>;
registerRoot(() => <Composition id="Video" component={Video} width={64} height={48} fps={30} durationInFrames={22} />);
`);
  const result = await ask(await load(bareRealm(), await bundled(entry)), { kind: "frame", composition: "Video", props: "{}", frame: 7 });
  assert.ok(result.status === "frame", JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV3003", "warning", "slide()"]]);
  const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
  assert.equal(textOf(new Replayer().apply(result.bytes).tree()), 'a{"entering":0.25,"exiting":0,"isInTransitionSeries":true}');
  for (const name of ["wipe", "flip", "clock-wipe", "iris"]) {
    writeFileSync(entry, `import * as all from "@remotion/transitions/${name}";\nconsole.log(all);\n`);
    const { ok, diagnostics } = await bundle({ entry });
    assert.deepEqual([ok, diagnostics.map(({ code, feature }) => [code, feature])], [false, [["BV1001", `@remotion/transitions/${name}`]]]);
  }
});

test("a CommonJS project with JSX renders, and a package may have JSX too", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, "src"));
  mkdirSync(join(folder, "node_modules/badge"), { recursive: true });
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "node_modules/badge/package.json"), '{ "name": "badge", "main": "index.js" }');
  writeFileSync(join(folder, "node_modules/badge/index.js"), 'exports.Badge = (p) => <b {...p} key="k">badge</b>;\n');
  writeFileSync(
    join(folder, "src/index.js"),
    `const { Composition, registerRoot, useCurrentFrame } = require("remotion");
const { Badge } = require("badge");
const p = { id: "p" };
const Video = () => <div {...p} key="k">frame {useCurrentFrame()} <Badge /></div>;
registerRoot(() => <Composition id="Common" component={Video} width={6} height={4} fps={30} durationInFrames={9} />);
`,
  );
  const script = await bundled(join(folder, "src/index.js"));
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const realm of [bareRealm(), quickjs]) {
    const { bytes, diagnostics } = await frame(await load(realm, script), "Common", 5);
    assert.deepEqual(diagnostics, []);
    const text = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? text(node.children!)).join("");
    assert.equal(text(new Replayer().apply(bytes).tree()), "frame 5 badge");
  }
});

// Both kinds of update are in one promise, so only flushSync() can make the difference.
const FLUSH = `
  import { createElement, useEffect, useRef, useState } from "react";
  import { flushSync, unstable_batchedUpdates } from "react-dom";
  import { Composition, registerRoot, useCurrentFrame } from "remotion";
  const Video = () => {
    const f = useCurrentFrame();
    const [value, setValue] = useState(0);
    const [batch, setBatch] = useState(0);
    const [seen, setSeen] = useState([]);
    const drawn = useRef(0);
    drawn.current = value;
    useEffect(() => {
      let current = true;
      Promise.resolve().then(() => {
        if (!current) return;
        const batched = unstable_batchedUpdates((by) => (setValue(f + by), setBatch(f + by), ["batch", by, drawn.current === f + by]), 1);
        const flushed = flushSync(() => (setValue(f + 2), "result"));
        setSeen([...batched, flushed, drawn.current - f]);
      });
      return () => void (current = false);
    }, [f]);
    return createElement("p", null, JSON.stringify([value - f, batch - f, ...seen]));
  };
  registerRoot(() => createElement(Composition, { id: "Flush", component: Video, width: 6, height: 4, fps: 30, durationInFrames: 9 }));
`;
test("flushSync() of react-dom renders before it returns", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "index.ts"), FLUSH);
  const script = await bundled(join(folder, "index.ts"));
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const realm of [bareRealm(), quickjs]) {
    const host = await load(realm, script);
    const replayer = new Replayer();
    for (const at of [3, 7, 0]) {
      const { bytes, diagnostics } = await frame(host, "Flush", at);
      assert.deepEqual(diagnostics, []);
      assert.equal(replayer.apply(bytes).tree()[0]?.children?.[0]?.text, '[2,1,"batch",1,false,"result",2]', `frame ${at}`);
    }
  }
});

// Last, because the bundle replaces the clock of this process.
test("Node and a context without Node's globals send the same bytes", async () => {
  assert.deepEqual(await messages(await load(nodeRealm(), titleCard), all), inOrder);
});
