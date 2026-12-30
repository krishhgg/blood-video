// @remotion/captions. observed-captions.json holds what version 4.0.552 returned for cases chosen by hand, and observed-captions-random.json
// for random ones, recorded after the code was written. observe-package.mjs has the command that records them again.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type Caption, createTikTokStyleCaptions } from "../src/captions.ts";
import { refusalOf, takeNoted } from "../src/problem.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, type ReplayedNode, Replayer } from "./engine-host.ts";

type Input = Parameters<typeof createTikTokStyleCaptions>[0];
interface Case {
  call: [method: string, input: Input];
  returns?: unknown;
  throws?: true;
}
const casesOf = (name: string): Case[] => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")).cases;
const byHand = casesOf("observed-captions.json");
const random = casesOf("observed-captions-random.json");

/** JSON has no undefined, NaN or infinity, see observe-package.mjs. */
const ODD = new Map<unknown, unknown>([["#undefined", undefined], ["#NaN", NaN], ["#Infinity", Infinity]]);
function read(value: unknown): unknown {
  if (ODD.has(value)) return ODD.get(value);
  if (Array.isArray(value)) return value.map(read);
  return value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, read(one)])) : value;
}
/** What we return, or that we refuse it, or that it is an error. */
function ours(input: Input): unknown {
  try {
    return createTikTokStyleCaptions(read(input) as Input);
  } catch (error) {
    return refusalOf(error) === null ? "throws" : "refused";
  }
}
/** Compares all that we do not refuse, and gives back what we refuse. */
function refusedOf(cases: Case[]): Case[] {
  const refused = cases.filter((one) => {
    const got = ours(one.call[1]);
    if (got !== "refused") assert.deepEqual(got, one.throws ? "throws" : read(one.returns), JSON.stringify(one.call));
    return got === "refused";
  });
  assert.equal(takeNoted().length, refused.length); // Each is in the report, also if a project catches it.
  return refused;
}

test("makes the recorded pages, and refuses only Chinese and Japanese text", () => {
  for (const [cases, count] of [[byHand, 71], [random, 56]] as const) {
    const refused = refusedOf(cases);
    assert.equal(refused.length, count);
    for (const { call } of refused) assert.match(call[1].captions.map(({ text }) => text).join(""), /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}]/u);
  }
});

const inARow = (...texts: string[]): Caption[] => texts.map((text, index) => ({ text, startMs: index * 100, endMs: index * 100 + 100, timestampMs: null, confidence: null }));

test("text without spaces is an error only where a page has to end", () => {
  const texts = (captions: Caption[], combineTokensWithinMilliseconds: number, breakOnSilenceAfterMilliseconds?: number) => {
    const found = ours({ captions, combineTokensWithinMilliseconds, ...(breakOnSilenceAfterMilliseconds === undefined ? {} : { breakOnSilenceAfterMilliseconds }) });
    takeNoted();
    return found === "refused" ? found : (found as ReturnType<typeof createTikTokStyleCaptions>).pages.map(({ text }) => text);
  };
  const chinese = inARow("你好", "世界", "很好");
  assert.deepEqual(texts(chinese, 1000), ["你好世界很好"]);
  assert.deepEqual(texts(chinese, 200), ["你好世界很好"]);
  assert.equal(texts(chinese, 199), "refused");
  assert.equal(texts(chinese, 1000, 0), "refused");
  assert.deepEqual(texts(chinese.map((one) => ({ ...one, pageBreakAfter: true })), 0), ["你好", "世界", "很好"]);
  // One such letter between spaces is a word like every other.
  assert.deepEqual(texts(inARow("The", " letter", " 中", " is", " one", " word"), 200), ["The letter 中", "is one word"]);
  assert.deepEqual(texts(inARow("안녕", "하세요", "สวัสดี", "ครับ"), 0), ["안녕하세요สวัสดีครับ"]);
});

test("works in a bundle in both engines, and says where a page would have to end", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-captions-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plain = [...byHand, ...random].filter((one) => !JSON.stringify(one).includes('"#') && !one.throws && ours(one.call[1]) !== "refused");
  takeNoted();
  assert.ok(plain.length > 600);
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(join(root, "cases.json"), JSON.stringify(plain.map((one) => one.call[1])));
  writeFileSync(
    join(root, "index.tsx"),
    `// @ts-nocheck
    import { type Caption, createTikTokStyleCaptions } from "@remotion/captions";
    import { Composition, registerRoot } from "remotion";
    import cases from "./cases.json";
    const chinese: Caption[] = ${JSON.stringify(inARow("你好", "世界"))};
    const All = () => <p>{JSON.stringify(cases.map((one) => createTikTokStyleCaptions(one)))}</p>;
    const Refused = () => { try { createTikTokStyleCaptions({ captions: chinese, combineTokensWithinMilliseconds: 0 }); } catch {} return null; };
    const film = { width: 6, height: 4, fps: 30, durationInFrames: 9 };
    registerRoot(() => <><Composition id="All" component={All} {...film} /><Composition id="Refused" component={Refused} {...film} /></>);`,
  );
  const script = await bundled(join(root, "index.tsx"));
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
  for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
    const host = await load(realm, script);
    const { bytes, diagnostics } = await frame(host, "All", 0);
    assert.deepEqual(diagnostics, [], engine);
    assert.deepEqual(JSON.parse(textOf(new Replayer().apply(bytes).tree())), plain.map((one) => one.returns), engine);
    const refused = await ask(host, { kind: "frame", composition: "Refused", props: "{}", frame: 0 });
    assert.deepEqual(refused.diagnostics.map(({ code, severity, feature, message }) => [code, severity, feature, message]), [
      ["BV3003", "error", "createTikTokStyleCaptions()", 'the page is longer than 0 ms between "你好" and "世界", but in Chinese and Japanese text without spaces we cannot tell yet whether a word begins there'],
    ], engine);
  }
});
