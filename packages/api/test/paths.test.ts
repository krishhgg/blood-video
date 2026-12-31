// @remotion/paths. observed-paths.json holds what version 4.0.552 returned for paths made for the purpose, to 12 digits.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as paths from "../src/paths.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { frame, Replayer } from "./engine-host.ts";

const { evolvePath, getBoundingBox, getInstructionIndexAtLength, getLength, getPointAtLength, getSubpaths, getTangentAtLength, interpolatePath, parsePath, serializeInstructions } = paths;

type Text = string;
interface Observed {
  paths: { path: Text; length: number | "error"; instructions: unknown; normalized: Text; box: Text; reversed: Text; reset: Text; centered: Text; translated: Text; subpaths: unknown; scaled: Text; mirrored: Text; evolved: unknown[]; at: { share: number; point: unknown; tangent: unknown; index: unknown; cut: Text }[] }[];
  pairs: { first: Text; second: Text; at: [number, Text][] }[];
}
const observed: Observed = JSON.parse(readFileSync(new URL("observed-paths.json", import.meta.url), "utf8"));

const NUMBER = /-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g;
/** The same but for numbers, which may be `limit` apart. Spaces in a path do not count. */
function near(actual: unknown, expected: unknown, limit: number, name: string): void {
  if (typeof expected === "number" && typeof actual === "number") return assert.ok(Math.abs(actual - expected) <= limit, `${name}: ${actual}, recorded ${expected}`);
  if (typeof expected === "string" && typeof actual === "string") {
    const form = (text: string) => text.replace(NUMBER, "#").replaceAll(" ", "");
    assert.equal(form(actual), form(expected), `${name}: ${actual}, recorded ${expected}`);
    const wanted = expected.match(NUMBER) ?? [];
    return (actual.match(NUMBER) ?? []).forEach((number, i) => near(Number(number), Number(wanted[i]), limit, name));
  }
  if (typeof expected !== "object" || expected === null || typeof actual !== "object" || actual === null) return assert.deepEqual(actual, expected, name);
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), name);
  for (const [key, value] of Object.entries(expected)) near((actual as Record<string, unknown>)[key], value, limit, `${name} ${key}`);
}
function check(call: () => unknown, expected: unknown, limit: number, name: string): void {
  if (expected === "error") assert.throws(call, /Malformed path data|as many parts|less than 0/, name);
  else near(call(), expected, limit, name);
}

test("every function of @remotion/paths returns what was recorded", () => {
  for (const { path, ...is } of observed.paths) {
    const name = JSON.stringify(path);
    // Remotion makes curves of an arc before it measures or scales it, and those are a little beside it. It also has no exact lengths.
    const isCurved = /[acsqt]/i.test(path);
    const shape = /a/i.test(path) ? 0.1 : 1e-6;
    check(() => parsePath(path), is.instructions, 1e-9, `parsePath(${name})`);
    check(() => paths.normalizePath(path), is.normalized, 1e-9, `normalizePath(${name})`);
    check(() => paths.translatePath(path, 10, -20.5), is.translated, 1e-9, `translatePath(${name})`);
    check(() => getSubpaths(path), is.subpaths, 1e-9, `getSubpaths(${name})`);
    check(() => getBoundingBox(path).viewBox, is.box, shape, `getBoundingBox(${name})`);
    check(() => paths.resetPath(path), is.reset, shape, `resetPath(${name})`);
    check(() => paths.centerPath(path, { x: 100, y: 50 }), is.centered, shape, `centerPath(${name})`);
    check(() => paths.reversePath(path), is.reversed, shape, `reversePath(${name})`);
    check(() => paths.scalePath(path, 1, 2), is.scaled, 2 * shape, `scalePath(${name}, 1, 2)`);
    check(() => paths.scalePath(path, -1, 1), is.mirrored, shape, `scalePath(${name}, -1, 1)`);
    const length = typeof is.length === "number" ? is.length : 0;
    const far = isCurved ? 0.005 * length + 0.05 : 1e-9 * length + 1e-9;
    check(() => getLength(path), is.length, far, `getLength(${name})`);
    [0, 0.3, -0.5].forEach((progress, i) => check(() => evolvePath(progress, path), is.evolved[i], 2 * far, `evolvePath(${progress}, ${name})`));
    if (is.length === "error") continue;
    for (const { share, point, tangent, index, cut } of is.at) {
      // The file has 12 digits, and a place exactly between two lines counts to the first.
      const at = Math.max(0, length * share - 1e-8);
      check(() => getPointAtLength(path, at), point, far + 1e-6, `getPointAtLength(${name}, ${at})`);
      // Remotion says NaN where a path has no length, which JSON writes as text.
      if (!JSON.stringify(tangent).includes("NaN")) check(() => getTangentAtLength(path, at), tangent, isCurved ? 0.05 : 1e-6, `getTangentAtLength(${name}, ${at})`);
      check(() => getInstructionIndexAtLength(path, at), index, far + 1e-6, `getInstructionIndexAtLength(${name}, ${at})`);
      // An arc is not compared: it is cut by its angle, and Remotion makes other curves of the rest.
      if (!/a/i.test(path)) check(() => paths.cutPath(path, at), cut, isCurved ? 3 * far : 1e-6, `cutPath(${name}, ${at})`);
    }
  }
  for (const { first, second, at } of observed.pairs) {
    for (const [value, path] of at) check(() => interpolatePath(value, first, second), path, /a/i.test(first + second) ? 0.2 : 1e-6, `interpolatePath(${value}, ${first}, ${second})`);
  }
  assert.deepEqual([observed.paths.length, observed.pairs.length], [84, 29]);
});

test("a length on a curve is the length of the many short lines in it", () => {
  for (const { path, length } of observed.paths) {
    if (length === "error" || !(length > 1)) continue;
    const own = getLength(path);
    let [sum, last, along] = [0, getPointAtLength(path, 0)!, 0];
    const steps = 4000;
    for (let i = 1; i <= steps; i++) {
      const point = getPointAtLength(path, (own * i) / steps)!;
      const step = Math.hypot(point.x - last.x, point.y - last.y);
      // A new part starts somewhere else, and an arc of an ellipse goes by its angle.
      if (step < (3 * own) / steps) [sum, along] = [sum + step, along + 1];
      last = point;
    }
    if (!/a/i.test(path) && !/m.*m/is.test(path)) assert.ok(Math.abs(sum - own) < 0.001 * own, `${path}: ${own}, ${along} lines are ${sum}`);
  }
  // A curve on a line that turns around twice, at t = 1/2 ± √5/10. Its speed has a corner at both places.
  const x = (t: number) => 600 * t * (1 - t) * (1 - t) - 300 * t * t * (1 - t) + 100 * t * t * t;
  const back = x(0.5 - Math.sqrt(5) / 10) - x(0.5 + Math.sqrt(5) / 10);
  assert.ok(Math.abs(getLength("M 0 0 C 200 0 -100 0 100 0") - (100 + 2 * back)) < 1e-9);
  // An arc whose radii are too small gets half an ellipse, which becomes two curves. Then half a circle, and a quarter of one.
  assert.ok(Math.abs(getLength("M 0 0 A 5 5 0 0 1 100 0") - 50 * Math.PI) < 1e-9);
  assert.equal(paths.reversePath("M 0 0 A 5 5 0 0 1 100 0").match(/C/g)?.length, 2);
  assert.ok(Math.abs(getLength("M 0 0 A 50 50 0 0 1 100 0") - 50 * Math.PI) < 1e-9);
  assert.ok(Math.abs(getLength("M 0 0 a 50 50 0 0 1 50 50") - 25 * Math.PI) < 1e-9);
  // 1/4 + asinh(1)/4 for y = x² from 0 to 1/2, https://en.wikipedia.org/wiki/Parabola#Arc_length: (√2 + asinh 1) / 4.
  assert.ok(Math.abs(getLength("M 0 0 Q 0.25 0 0.5 0.25") - (Math.SQRT2 + Math.asinh(1)) / 4) < 1e-12);
});

test("places beyond a path, broken paths and options", () => {
  const path = "M 0 0 L 100 0";
  assert.equal(getPointAtLength(path, 100.1), null);
  assert.deepEqual(getPointAtLength(path, 100.00000000000001), { x: 100, y: 0 });
  assert.equal(getTangentAtLength(path, 100.1), null);
  assert.throws(() => getInstructionIndexAtLength(path, 105), /105 was passed .* only 100/);
  assert.throws(() => getPointAtLength(path, -1), /cannot be less than 0, but got -1/);
  assert.deepEqual(getPointAtLength(path, NaN), { x: 0, y: 0 });
  // Recorded.
  assert.deepEqual(evolvePath(1, path), { strokeDasharray: "100 100", strokeDashoffset: 0 });
  // The direction on an arc points backwards, as in Remotion.
  assert.ok(getTangentAtLength("M 0 0 A 50 50 0 0 1 100 0", 0)!.y > 0.999);
  for (const [broken, why] of [["L 10 10", /has to start with M or m, at place 0/], ["M 10 10 X 5 5", /"X" is no command, at place 8/], ["M 10", /M needs 2 numbers, at place 4/], ["", /the path is empty/]] as const) assert.throws(() => getLength(broken), why);
  assert.throws(() => getLength(undefined as never), /a path is a text, but got undefined/);
  assert.throws(() => interpolatePath(0.5, "M 0 0 L 1 1 M 2 2", "M 0 0 L 1 1"), /one has 2 and the other 1/);
  assert.throws(() => serializeInstructions([{ type: "X" } as never]), /type "X", which is none of SVG/);
  // Recorded, but for the spaces: what follows a Z without a move is a part of its own.
  assert.equal(paths.reversePath("M 0 0 L 100 0 Z L 50 50"), "M 100 0 L 0 0 Z M 50 50 L 0 0");
  // Docs, extend-viewbox, reduce-instructions and center-path.
  assert.equal(paths.extendViewBox("0 0 1000 1000", 2), "-500 -500 2000 2000");
  assert.throws(() => paths.extendViewBox("0 0 10", 2), /four numbers/);
  assert.throws(() => paths.extendViewBox("0 0 -5 10", 2), /not less than 0/);
  assert.deepEqual(paths.reduceInstructions([{ type: "m", dx: 10, dy: 10 }, { type: "h", dx: 100 }]), [{ type: "M", x: 10, y: 10 }, { type: "L", x: 110, y: 10 }]);
  assert.equal(paths.centerPath("M 10 10 L 20 20"), "M -5 -5 L 5 5");
});

test("numbers that cannot be calculated with are an error that says where, and never run without end", () => {
  for (const [path, where] of [
    ["M 0 0 C 1e400 0 5 5 9 9", "2, C"],
    ["M 0 0 C 1e308 0 -1e308 5 9 9", "2, C"],
    ["M 0 0 L 5 5 Q 1e308 1e308 -1e308 5", "3, Q"],
    ["M 0 0 A 1e400 5 0 0 1 9 9", "2, A"],
    ["M 0 0 L 1e308 0 L -1e308 0", "3, L"],
    // All of it is finite, but the rounding is so large that no two calculations agree.
    ["M 466.19 127.88 A 9.373e+11 3.054e+6 62.8 0 1 794.53 309.78", "2, A"],
    ["M 375.46 854.45 A 1.811e+8 2.944e+15 232.6 0 0 559.04 340.44", "2, A"],
  ] as const) {
    const why = new RegExp(`too large or too small to calculate with: its command ${where}, has`);
    for (const call of [() => getLength(path), () => evolvePath(0.5, path), () => paths.cutPath(path, 5), () => getPointAtLength(path, 5)]) assert.throws(call, why, path);
  }
  assert.throws(() => paths.reversePath("M 0 0 A 1e400 5 0 0 1 9 9"), /its command 2, A/);
  // SVG, implementation notes, B.2.5: radii that are too small grow until they fit, here to half a circle.
  for (const radius of ["1e-20", "1e-160", "1e-320"]) assert.ok(Math.abs(getLength(`M 0 0 A ${radius} ${radius} 0 0 1 100 0`) - 50 * Math.PI) < 1e-9, radius);
  assert.ok(Math.abs(getLength("M 0 0 A 10 5 0 0 1 100 0") - getLength("M 0 0 A 50 25 0 0 1 100 0")) < 1e-9, "both radii grow by the same factor");
  // Ends that are almost the same point: rounding leaves no angle between them.
  for (const [end, radius] of [["1e-30", 50], ["1e-17", 50], ["5e-16", 1000]] as const) {
    const path = `M 0 0 a ${radius} ${radius} 0 0 1 ${end} 0`;
    for (const made of [paths.reversePath(path), paths.cutPath(path, 1), paths.scalePath(path, 2, 2)]) assert.doesNotMatch(made, /NaN|Infinity/, path);
  }
});

test("a bundled project gets the same path in V8 and in QuickJS, and the bundler names what is missing", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "blood-video-paths-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), "{}");
  const source = (names: string, text: string) => `// @ts-nocheck
    import { ${names} } from "@remotion/paths";
    import { createElement } from "react";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    const Line = () => ${text};
    registerRoot(() => createElement(Composition, { id: "Line", component: Line, width: 6, height: 4, fps: 30, durationInFrames: 9 }));`;
  writeFileSync(join(root, "index.ts"), source("evolvePath, interpolatePath", '{ const path = interpolatePath(useCurrentFrame() / 8, "M 0 0 C 50 0 50 50 100 50", "M 0 0 A 50 30 30 0 1 80 40"); return path + " " + evolvePath(0.3, path).strokeDashoffset.toFixed(6); }'));
  const text = await bundled(join(root, "index.ts"));
  const path = interpolatePath(0.5, "M 0 0 C 50 0 50 50 100 50", "M 0 0 A 50 30 30 0 1 80 40");
  const quick = await quickJsRealm();
  t.after(() => quick.dispose());
  for (const realm of [bareRealm(), quick]) {
    const answer = await frame(await load(realm, text), "Line", 4);
    assert.deepEqual(answer.diagnostics, []);
    near(new Replayer().apply(answer.bytes).tree()[0]!.text, `${path} ${evolvePath(0.3, path).strokeDashoffset.toFixed(6)}`, 1e-6, "text");
  }
  writeFileSync(join(root, "missing.ts"), source("warpPath", "warpPath"));
  await assert.rejects(bundled(join(root, "missing.ts")), /warpPath/);
});
