// The functions of @remotion/captions for subtitle files. observed-subtitles.json holds what version 4.0.552 returned for cases chosen by hand,
// and observed-subtitles-random.json for random files, recorded after the code was written. observe-package.mjs records them again.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as captions from "../src/captions.ts";
import { refusalOf, takeNoted } from "../src/problem.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, type ReplayedNode, Replayer } from "./engine-host.ts";

const { parseSrt, parseVtt, serializeSrt, serializeVtt } = captions;
const functions = { parseSrt, parseVtt, serializeSrt, serializeVtt } as unknown as Record<string, (input: unknown) => unknown>;
interface Case {
  call: [method: string, input: unknown];
  returns?: unknown;
  throws?: true;
}
const casesOf = (name: string): Case[] => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")).cases;
const byHand = casesOf("observed-subtitles.json");
const random = casesOf("observed-subtitles-random.json");

/** JSON has no undefined, NaN or infinity, see observe-package.mjs. */
const ODD = new Map<unknown, unknown>([["#undefined", undefined], ["#NaN", NaN], ["#Infinity", Infinity], ["#-Infinity", -Infinity], ["#-0", -0]]);
function read(value: unknown): unknown {
  if (ODD.has(value)) return ODD.get(value);
  if (Array.isArray(value)) return value.map(read);
  return value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, read(one)])) : value;
}
/** What we return, or that we refuse it, or that it is an error. */
function ours([method, input]: Case["call"]): unknown {
  try {
    return functions[method]!(read(input));
  } catch (error) {
    return refusalOf(error) === null ? "throws" : "refused";
  }
}

test("reads and writes the recorded files, and refuses only times that are not numbers or are before 0", () => {
  for (const [cases, count] of [[byHand, 88], [random, 3]] as const) {
    let refused = 0;
    for (const one of cases) {
      const got = ours(one.call);
      if (got === "refused") {
        refused++;
        // Remotion writes such times as "NaN:NaN:NaN,NaN" or "-1:-1:-1,0-5", returns NaN, or throws as well.
        assert.ok(one.throws || /NaN|\n-1:/.test(JSON.stringify(one.returns).replaceAll("\\n", "\n")), JSON.stringify(one));
      } else assert.deepEqual(got, one.throws ? "throws" : read(one.returns), JSON.stringify(one.call));
    }
    assert.equal(refused, count);
    assert.equal(takeNoted().length, refused); // Each is in the report, also if a project catches it.
  }
});

test("says where a file is wrong", () => {
  const times = "00:00:01,000 --> 00:00:02,000";
  for (const [run, message] of [
    [() => parseSrt({ input: `1\n${times}\na\n\n2\n00:00:03 --> 00:00:04,000\nb` }), 'parseSrt: "00:00:03" in line 6 is not a time'],
    [() => parseVtt({ input: "WEBVTT\n\n00:01.000 --> 2\na" }), 'parseVtt: "2" in line 3 is not a time'],
    [() => parseSrt({ input: "", strict: true }), "parseSrt: the file has no cue"],
    [() => parseSrt({ input: `1\n${times}\na\n\nb`, strict: true }), "parseSrt: cue 2, line 5: expected the number of a cue"],
    [() => parseSrt({ input: `1\n${times}\na\n\n2`, strict: true }), "parseSrt: cue 2, line 6: expected two times such as 00:00:01,000 --> 00:00:02,000"],
    [() => parseSrt({ input: `1\n${times} b:1\na`, strict: true }), 'parseSrt: cue 1, line 2: unexpected "b:1" after the times'],
    [() => parseSrt({ input: "1\n00:00:02,000 --> 00:00:01,999\na", strict: true }), "parseSrt: cue 1, line 2: the end is before the start"],
    [() => parseSrt({ input: `1\n${times}\n\na`, strict: true }), "parseSrt: cue 1, line 2: the cue has no text"],
  ] as const) assert.throws(run, { name: "Error", message });
  assert.deepEqual(takeNoted(), []);
});

test("the time to read a cue grows with its length, not with the square of it", () => {
  const cue = "WEBVTT\n\n00:01.000 --> 00:02.000\n";
  const read = (text: string) => parseVtt({ input: cue + text }).captions[0]!.text;
  for (const [text, wanted] of [["a<b>c<d<e>f<g", "acf<g"], ["<".repeat(9) + ">a>", "a>"], ["a>b<c", "a>b<c"], [" \n\t\na\n \nb\n\t", "a\n \nb"], [" \n\t", "\t"]] as const) assert.equal(read(text), wanted);
  // With the square of the length each of these takes many seconds.
  const start = performance.now();
  assert.equal(read("<".repeat(200_000)), "<".repeat(200_000));
  assert.equal(read(" \n".repeat(200_000) + "a" + "\n ".repeat(200_000)), "a");
  assert.ok(performance.now() - start < 2000);
});

test("a written file is read back with the same text and times", () => {
  const lines = [[{ text: "a < b &amp; <i>", startMs: 1, endMs: 20, timestampMs: 10.5, confidence: 1 }], [{ text: " two\n\nlines ", startMs: 360_000_000, endMs: 360_000_001, timestampMs: 360_000_000.5, confidence: 1 }]];
  assert.deepEqual(parseVtt({ input: serializeVtt({ lines }) }).captions, lines.flat());
  assert.deepEqual(parseSrt({ input: serializeSrt({ lines: lines.slice(0, 1) }), strict: true }).captions, lines[0]);
});

test("works in a bundle in both engines, and says which time is not a number", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-subtitles-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plain = [...byHand, ...random].filter((one) => !JSON.stringify(one).includes('"#') && !one.throws && ours(one.call) !== "refused");
  takeNoted();
  assert.ok(plain.length > 900);
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(join(root, "cases.json"), JSON.stringify(plain.map((one) => one.call)));
  writeFileSync(
    join(root, "index.tsx"),
    `// @ts-nocheck
    import { parseSrt, parseVtt, serializeSrt, serializeVtt } from "@remotion/captions";
    import { Composition, registerRoot } from "remotion";
    import cases from "./cases.json";
    const functions = { parseSrt, parseVtt, serializeSrt, serializeVtt };
    const All = () => <p>{JSON.stringify(cases.map(([method, input]) => functions[method](input)))}</p>;
    const Refused = () => { try { parseVtt({ input: "a:01.000 --> 00:02.000" }); } catch {} try { serializeSrt({ lines: [[{ text: "a", startMs: -1, endMs: 1 }]] }); } catch {} return null; };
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
      ["BV3003", "error", "parseVtt()", '"a:01.000" in line 1 is not a time, and Remotion would return a caption at the time NaN'],
      ["BV3003", "error", "serializeSrt()", "the time -1 cannot be written, and Remotion would write a file that players cannot read"],
    ], engine);
  }
});
