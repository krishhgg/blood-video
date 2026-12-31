// @remotion/animation-utils. observed-animation-utils.json holds what version 4.0.552 returned for cases chosen by hand, and
// observed-animation-utils-random.json for random ones, recorded after the code was written. observed-animation-utils-urls.json has addresses and texts in quotes. observe-package.mjs has the command that records
// them again.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as utils from "../src/animation-utils.ts";
import { refusalOf, takeNoted } from "../src/problem.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, type ReplayedNode, Replayer } from "./engine-host.ts";

const { interpolateStyles, makeTransform, rotate, skew, translate, translateY } = utils;
type Method = keyof typeof utils;
interface Case {
  call: [method: Method, ...args: unknown[]];
  returns?: unknown;
  throws?: true;
}
const casesOf = (name: string): Case[] => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")).cases;
const byHand = casesOf("observed-animation-utils.json");
const random = casesOf("observed-animation-utils-random.json");
const urls = casesOf("observed-animation-utils-urls.json");

/** JSON has no undefined, NaN or infinity, see observe-package.mjs. */
const ODD = new Map<unknown, unknown>([["#undefined", undefined], ["#NaN", NaN], ["#Infinity", Infinity], ["#-Infinity", -Infinity], ["#-0", -0]]);
function read(value: unknown): unknown {
  if (ODD.has(value)) return ODD.get(value);
  if (Array.isArray(value)) return value.map(read);
  return value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, read(one)])) : value;
}
function ours([method, ...args]: Case["call"]): unknown {
  try {
    return (utils[method] as (...all: unknown[]) => unknown)(...(read(args) as unknown[]));
  } catch (error) {
    return refusalOf(error) === null ? "throws" : "refused";
  }
}
/** Compares everything that we return, and gives back the calls that only Remotion answers. */
function onlyTheirs(cases: Case[]): { refused: Case[]; thrown: Case[] } {
  const found: ReturnType<typeof onlyTheirs> = { refused: [], thrown: [] };
  let noted = 0;
  for (const one of cases) {
    const got = ours(one.call);
    if (got === "refused") noted++;
    if (one.throws) assert.ok(got === "throws" || got === "refused", JSON.stringify(one.call));
    else if (got === "refused") found.refused.push(one);
    else if (got === "throws") found.thrown.push(one);
    else assert.deepEqual(got, read(one.returns), JSON.stringify(one.call));
  }
  assert.equal(takeNoted().length, noted); // Each is in the report, also if a project catches it.
  return found;
}

test("returns what was recorded, apart from what makes no sense", () => {
  const { refused, thrown } = onlyTheirs(byHand);
  // Numbers that are none, and a way to extrapolate that does not exist.
  for (const { call } of thrown) assert.match(JSON.stringify(call), /"(--5|5\.5\.5)(px|%|deg)"|"extrapolateLeft":("foo"|null)/);
  assert.equal(thrown.length, 13);
  for (const { call } of refused) assert.equal(call[0], "interpolateStyles");
  assert.equal(refused.length, 29); // Three of them have a text in quotes that Remotion changes, see below.
  const later = onlyTheirs(random);
  assert.deepEqual(later.thrown, []);
  assert.deepEqual(later.refused.map(({ call }) => call[0]), Array(later.refused.length).fill("interpolateStyles"));
  assert.ok(later.refused.length < 5);
});

test("an address or a text in quotes stays as it is, or is an error by name", () => {
  const { refused, thrown } = onlyTheirs(urls);
  assert.deepEqual(thrown, []);
  // In each of these Remotion returns something else than the first style has.
  for (const { call, returns } of refused) assert.notDeepEqual(returns, (call[3] as unknown[])[0], JSON.stringify(call));
  assert.deepEqual([urls.length, urls.filter((one) => one.throws).length, refused.length], [257, 6, 143]);
  const same = (value: string) => interpolateStyles(0.5, [0, 1], [{ backgroundImage: value }, { backgroundImage: value }]).backgroundImage;
  for (const value of ['url("data:image/png;base64,AAAA")', "url(data:image/png;base64,AAAA)", 'url("a(1).png")', "url(1.50)", 'url("a.png"), url("b,c.png")', '"a  b']) assert.throws(() => same(value), /returns another one/, value);
  for (const value of ['url("a.png")', "url(a.png)", 'url("a  b.png")', 'url("a, b.png")', "linear-gradient(red, blue)"]) assert.equal(same(value), value);
  assert.equal(same("url( a.png )"), "url(a.png)");
  assert.equal(takeNoted().length, 6);
  // A message does not repeat a whole picture.
  const picture = (letter: string) => `url("data:image/png;base64,${letter.repeat(200_000)}")`;
  assert.throws(() => same(picture("A")), (error: Error) => error.message.length < 1000 && error.message.includes("AAA…"));
  assert.throws(() => interpolateStyles(0.5, [0, 1], [{ backgroundImage: picture("A") }, { backgroundImage: picture("B") }]), (error: Error) => error.message.length < 1000 && error.message.includes("BBB…"));
  for (const space of ["", " "]) assert.throws(() => same(`"${space}  ${"👋".repeat(200)}"`), (error: Error) => !error.message.includes("\ufffd"));
  assert.ok(takeNoted().every(({ message }) => message.length < 1000));
  // Reading a long one takes time that grows with its length.
  const start = performance.now();
  for (const value of [`url("data:image/png;base64, ${"A".repeat(3e6)}")`, `"${'\\"'.repeat(3e5)}`]) assert.equal(same(value), value);
  assert.ok(performance.now() - start < 2000);
});

test("the examples of the documentation", () => {
  assert.equal(makeTransform([rotate(45), translate(50, 50)]), "rotate(45deg) translate(50px, 50px)");
  assert.equal(translate(0, "%", 10, "%"), "translate(0%, 10%)");
  assert.equal(translate("10px", "30%"), "translate(10px, 30%)");
  assert.equal(skew(45), "skew(45deg, 45deg)");
  const styles = [-50, 0, 50].map((y, index) => ({ opacity: index % 2, transform: makeTransform([translateY(y)]) }));
  assert.deepEqual(interpolateStyles(15, [0, 30, 60], styles), { opacity: 0.5, transform: "translateY(-25px)" });
});

test("an easing for each segment, and colours that never leave their range", () => {
  // Recorded by hand with 4.0.552: JSON has no functions.
  const styles = [{ left: 0, width: "0px", color: "#000" }, { left: 10, width: "10px", color: "#fff" }, { left: 30, width: "30px", color: "#000" }];
  const square = (t: number) => t * t;
  const half = (t: number) => t / 2 + 0.25;
  const at = (input: number, easing: ((t: number) => number) | ((t: number) => number)[]) => Object.values(interpolateStyles(input, [0, 10, 20], styles, { easing }));
  const grey = (level: number) => `rgba(${level}, ${level}, ${level}, 1)`;
  assert.deepEqual(at(-5, square), [2.5, "2.5px", grey(0)]);
  assert.deepEqual(at(25, square), [55, "55px", grey(0)]);
  assert.deepEqual(at(5, [square, half]), [2.5, "2.5px", grey(64)]);
  assert.deepEqual(at(10, [square, half]), [15, "15px", grey(191)]); // Between two segments the second counts.
  assert.deepEqual(at(25, [square, half]), [30, "30px", grey(64)]);
  assert.deepEqual(at(-5, half), [0, "0px", grey(64)]);
  assert.throws(() => at(5, [square]));
});

test("says which property does not fit", () => {
  const between = (from: unknown, to: unknown) => () => interpolateStyles(5, [0, 10], [{ transform: from }, { transform: to }] as never);
  assert.throws(between("scale(1)", "rotate(3deg)"), /cannot go from "scale\(1\)" to "rotate\(3deg\)" in "transform"/);
  assert.throws(between(10, "20px"), /cannot go from 10 to "20px"/);
  assert.throws(between("0", "red"), /transform: "0" to "red" has a number where the other has a word, a colour or a function/);
  assert.throws(between([1], [2]), /transform: \[1\] to \[2\] is not between numbers or texts/);
  assert.throws(() => interpolateStyles(0 / 0, [0, 1], [{}, {}]), /the input is NaN/);
  assert.deepEqual(takeNoted().map(({ code }) => code), ["BV3003", "BV3003", "BV3003"]);
});

test("works in a bundle in both engines", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-animation-utils-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plain = [...byHand, ...random].filter((one) => !JSON.stringify(one).includes('"#') && !one.throws && !["throws", "refused"].includes(ours(one.call) as string));
  takeNoted();
  assert.ok(plain.length > 1300);
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(join(root, "cases.json"), JSON.stringify(plain.map((one) => one.call)));
  writeFileSync(
    join(root, "index.tsx"),
    `// @ts-nocheck
    import * as utils from "@remotion/animation-utils";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    import cases from "./cases.json";
    const { interpolateStyles, makeTransform, translateY } = utils;
    const All = () => <p>{JSON.stringify(cases.map(([method, ...args]) => utils[method](...args)))}</p>;
    const Moving = () => <div style={interpolateStyles(useCurrentFrame(), [0, 8], [{ opacity: 0, transform: makeTransform([translateY(-50)]) }, { opacity: 1, transform: makeTransform([translateY(0)]) }])} />;
    const Refused = () => { try { interpolateStyles(0, [0, 1], [{ left: 0 }, { left: "auto" }]); } catch {} return null; };
    const film = { width: 6, height: 4, fps: 30, durationInFrames: 9 };
    registerRoot(() => <><Composition id="All" component={All} {...film} /><Composition id="Moving" component={Moving} {...film} /><Composition id="Refused" component={Refused} {...film} /></>);`,
  );
  const script = await bundled(join(root, "index.tsx"));
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
  for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
    const host = await load(realm, script);
    const { bytes, diagnostics } = await frame(host, "All", 0);
    assert.deepEqual(diagnostics, [], engine);
    const replayer = new Replayer();
    assert.deepEqual(JSON.parse(textOf(replayer.apply(bytes).tree())), plain.map((one) => one.returns), engine);
    const moving = await frame(host, "Moving", 2);
    assert.deepEqual(moving.diagnostics, [], engine);
    const [box] = replayer.apply(moving.bytes).tree();
    assert.match(JSON.stringify(box), /translateY\(-37\.5px\)/, engine);
    const refused = await ask(host, { kind: "frame", composition: "Refused", props: "{}", frame: 0 });
    assert.deepEqual(refused.diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV3003", "error", "interpolateStyles()"]], engine);
  }
});
