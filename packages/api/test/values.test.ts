import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { interpolateColors } from "../src/colors.ts";
import { Easing } from "../src/easing.ts";
import { interpolate } from "../src/interpolate.ts";
import { measureSpring, spring } from "../src/spring.ts";
import { problem, takeNoted } from "../src/problem.ts";
import { staticFile } from "../src/static-file.ts";
import { observe, type Observed, real } from "./fixtures/observe/src/evaluate.ts";

const LIMIT = 1e-6;
const api = { Easing, interpolate, interpolateColors, measureSpring, spring, staticFile };

const failed = (value: unknown) => typeof value === "object" && value !== null && "error" in value;

/** Why `ours` does not match what the installed Remotion returned, or null. */
function mismatch(theirs: unknown, ours: unknown): string | null {
  // The wording of an error is our own.
  if (failed(theirs) || failed(ours)) return failed(theirs) === failed(ours) ? null : "only one of them throws";
  const [expected, found] = [real(theirs), real(ours)];
  if (typeof expected !== "number" || typeof found !== "number") return expected === found ? null : "different";
  if (Object.is(expected, found) || expected === found) return null;
  if (Number.isInteger(expected)) return "an integer that is not exact";
  return Math.abs(expected - found) <= LIMIT ? null : "more than 1e-6 apart";
}

/** The frame rate, and whether this spring() or measureSpring() needs the length of a spring that swings. */
function springOf(item: Observed, input: unknown) {
  if (item.call !== "spring" && item.call !== "measureSpring") return null;
  const options = { ...(real(item.options) as Record<string, unknown>) };
  const [outer = "", inner] = item.vary.split(".");
  options[outer] = inner === undefined ? real(input) : { ...(options[outer] as object), [inner]: real(input) };
  const { damping = 10, mass = 1, stiffness = 100 } = (options["config"] ?? {}) as Record<string, number>;
  const needsLength = item.call === "measureSpring" || options["durationInFrames"] !== undefined || options["reverse"] === true;
  return { fps: options["fps"] as number, needsLength, swings: damping < 2 * Math.sqrt(mass * stiffness) };
}

/** Why this value is not compared. The README explains each reason, and the counts below keep any other value from joining them. */
function reason(item: Observed, input: unknown, refused: string[]): string | null {
  if (refused.some((feature) => feature.includes(" with a damping of "))) return "refused: length of a spring that swings";
  if (refused.some((feature) => feature.endsWith("for a spring of more than 5 seconds"))) return "refused: length of more than 5 seconds";
  const rate = refused.map((feature) => / at ([\d.]+) fps$/.exec(feature)?.[1]).find((found) => found !== undefined);
  if (rate !== undefined) return Number(rate) < 23 ? "refused below 23 fps" : "refused: length above 120 fps";
  if (item.call === "staticFile") return typeof input === "string" && /[!'()*]/.test(input) ? "encoding" : null;
  if (item.call === "spring" && item.vary === "delay" && input === "#NaN") return "delay NaN";
  if (/"(bezier|ease)"/.test(JSON.stringify(item)) && (input === "#NaN" || input === "#undefined")) return "bezier NaN";
  if (item.call === "interpolateColors" && input === "#NaN" && item.inputRange.length > 1) return "colour at NaN";
  if (item.call === "interpolateColors" && item.outputRange.includes("hwb(120 10 10)")) return "hwb() without %";
  if (item.call === "interpolate" && [item.options?.["extrapolateLeft"], item.options?.["extrapolateRight"]].includes("bogus")) return "unknown extrapolate";
  return null;
}
const NOT_COMPARED: Record<string, Record<string, number>> = {
  "development easing": { "bezier NaN": 14, "refused: length of a spring that swings": 180 },
  "development interpolate": { "unknown extrapolate": 6 },
  "development spring": { "refused: length of a spring that swings": 226, "refused below 23 fps": 1, "delay NaN": 1 },
  "development measureSpring": { "refused: length of a spring that swings": 24, "refused: length of more than 5 seconds": 1, "refused below 23 fps": 2 },
  "development staticFile": { encoding: 1 },
  "heldout interpolate": { "refused: length of a spring that swings": 20 },
  "heldout spring": { "refused: length of a spring that swings": 420, "refused below 23 fps": 380 },
  "heldout measureSpring": { "refused below 23 fps": 30, "refused: length of a spring that swings": 95 },
  "confirm easing": { "refused: length of a spring that swings": 20 },
  "confirm interpolate": { "refused: length of a spring that swings": 72 },
  "confirm spring": { "refused below 23 fps": 300, "refused: length of a spring that swings": 780 },
  "confirm measureSpring": { "refused below 23 fps": 20, "refused: length of a spring that swings": 55 },
  "confirm2 interpolate": { "refused: length of a spring that swings": 16 },
  "confirm2 spring": { "refused: length of a spring that swings": 220, "refused below 23 fps": 20 },
  "confirm2 measureSpring": { "refused below 23 fps": 5, "refused: length of a spring that swings": 15 },
  "confirm3 spring": { "refused: length of a spring that swings": 80, "refused below 23 fps": 40 },
  "confirm3 measureSpring": { "refused below 23 fps": 5, "refused: length of a spring that swings": 10 },
  "springs spring": { "refused: length of a spring that swings": 1340, "refused: length above 120 fps": 120 },
  "springs measureSpring": { "refused: length of a spring that swings": 1890, "refused: length above 120 fps": 140 },
  "springs60 measureSpring": { "refused: length of a spring that swings": 2150, "refused: length of more than 5 seconds": 44 },
  "springs50 measureSpring": { "refused: length of a spring that swings": 7504, "refused: length of more than 5 seconds": 14 },
  "limits measureSpring": { "refused: length of a spring that swings": 15561, "refused: length of more than 5 seconds": 70 },
  "colors interpolateColors": { "colour at NaN": 1, "hwb() without %": 1 },
  "steady spring": { "refused: length of more than 5 seconds": 368 },
  "steady measureSpring": { "refused: length of more than 5 seconds": 1438 },
};

test("the places where we differ on purpose do what the README says", () => {
  assert.ok(Number.isNaN(Easing.bezier(0.42, 0, 1, 1)(NaN)));
  for (const side of ["extrapolateLeft", "extrapolateRight"]) assert.throws(() => interpolate(5, [0, 1], [0, 1], { [side]: "bogus" }), /bogus/);
  assert.throws(() => spring({ frame: 4, fps: 30, delay: NaN }), /delay/);
  assert.equal(staticFile("logo (1)'s*!.svg"), "/public/logo%20%281%29%27s%2A%21.svg");
});

const STEADY = { damping: 20 };
const SLOW = { damping: 200, mass: 60 };

test("what is not supported is refused with a diagnostic", () => {
  const refused: [() => unknown, string][] = [
    [() => spring({ frame: 0, fps: 22.99 }), "spring() at 22.99 fps"],
    [() => measureSpring({ fps: 12 }), "measureSpring() at 12 fps"],
    [() => measureSpring({ fps: 30 }), "measureSpring() with a damping of 10"],
    [() => measureSpring({ fps: 30, config: { damping: 19.999 } }), "measureSpring() with a damping of 19.999"],
    [() => spring({ frame: 0, fps: 30, durationInFrames: 10 }), "spring({ durationInFrames }) with a damping of 10"],
    [() => spring({ frame: 0, fps: 30, durationInFrames: 10, reverse: true }), "spring({ durationInFrames }) with a damping of 10"],
    [() => spring({ frame: 0, fps: 30, reverse: true }), "spring({ reverse }) with a damping of 10"],
    [() => Easing.spring(), "Easing.spring() with a damping of 10"],
    [() => measureSpring({ fps: 120.01, config: STEADY }), "measureSpring() at 120.01 fps"],
    [() => spring({ frame: 0, fps: 144, config: STEADY, reverse: true }), "spring({ reverse }) at 144 fps"],
    [() => measureSpring({ fps: 30, config: SLOW }), "measureSpring() for a spring of more than 5 seconds"],
    [() => spring({ frame: 0, fps: 30, config: SLOW, durationInFrames: 10 }), "spring({ durationInFrames }) for a spring of more than 5 seconds"],
    [() => Easing.spring(SLOW), "Easing.spring() for a spring of more than 5 seconds"],
    [() => Easing.spring({ allowTail: true }), "Easing.spring({ allowTail })"],
    [() => interpolate(0, [0, 1], [0, 1], { outputType: "scale" } as object), "interpolate({ outputType })"],
    [() => interpolate(0, [0, 1], ["0px", "1px"] as never), "interpolate() to a string"],
    [() => interpolate(0, [0, 1], [[0, 1], [1, 0]] as never), "interpolate() to a tuple"],
    [() => interpolate(0, [0, 1], [true, false] as never), "interpolate() to a boolean"],
  ];
  for (const [run, feature] of refused) {
    takeNoted();
    assert.throws(run, { name: "Refusal" }, feature);
    assert.deepEqual(takeNoted().map(({ code, severity, feature }) => [code, severity, feature]), [["BV3003", "error", feature]]);
  }
  assert.equal(typeof spring({ frame: 9, fps: 30, config: { mass: 40 } }), "number", "without a length, a long spring is fine");
  assert.equal(typeof spring({ frame: 9, fps: 23.976 }), "number");
  assert.equal(typeof spring({ frame: 9, fps: 240 }), "number");
  for (const fps of [23, 120]) assert.equal(typeof measureSpring({ fps, config: STEADY }), "number");
  assert.equal(typeof Easing.spring(STEADY)(0.5), "number");
  assert.deepEqual(takeNoted(), []);
});

test("the diagnostic for a spring that swings names the smallest damping that works", () => {
  for (const [mass, stiffness] of [[1, 100], [0.9, 90], [3.547, 22.04], [0.05, 5]] as const) {
    takeNoted();
    assert.throws(() => measureSpring({ fps: 30, config: { mass, stiffness, damping: 0.1 } }), { name: "Refusal" });
    const [{ fix }] = takeNoted() as unknown as [{ fix: string }];
    assert.match(fix, /spring\(\) without durationInFrames and reverse/);
    const damping = Number(/damping of ([\d.]+) or more/.exec(fix)?.[1]);
    assert.ok(damping - 2 * Math.sqrt(mass * stiffness) < 0.021);
    assert.equal(typeof measureSpring({ fps: 30, config: { mass, stiffness, damping }, threshold: 0.1 }), "number");
  }
});

test("the damping that the diagnostic suggests is never refused for being too small", () => {
  const damping = (mass: number, stiffness: number, given: number): number | null => {
    takeNoted();
    try {
      measureSpring({ fps: 30, config: { mass, stiffness, damping: given } });
    } catch {
      // What was noted counts.
    }
    const swings = takeNoted().find(({ feature }) => feature.includes(" with a damping of "));
    return swings ? Number(/damping of (\S+) or more/.exec(swings.fix)![1]) : null;
  };
  assert.equal(damping(1, 0.055225, 0.001), 0.48);
  // Squares of hundredths, whose border is a number of hundredths, or just beside one.
  const springs = Array.from({ length: 5000 }, (_, i) => [1, ((i + 1) / 100) ** 2]).concat([[0.07, 3.3], [1, 2.0564384999999999e27], [1e300, 1e9], [1e-9, 1e-9]]) as [number, number][];
  for (const [mass, stiffness] of springs) {
    const suggested = damping(mass, stiffness, 1e-300);
    assert.ok(suggested !== null && damping(mass, stiffness, suggested) === null, `mass ${mass}, stiffness ${stiffness}: ${suggested}`);
  }
});

test("what has no answer is an error", () => {
  for (const options of [{ delay: -Infinity }, { delay: Infinity, reverse: true }, { durationInFrames: 10, durationRestThreshold: 0, config: STEADY }, { reverse: true, durationRestThreshold: 0, config: STEADY }]) {
    assert.throws(() => spring({ frame: 4, fps: 30, ...options }), /^Error: spring\(\): /, JSON.stringify(options));
  }
  for (const stiffness of [0, -1]) assert.throws(() => measureSpring({ fps: 30, config: { stiffness } }), /never comes to rest/);
});

test("a diagnostic never has half of a surrogate pair", () => {
  const { feature, message, fix } = problem("apiPart", "a\ud83d", "\ude00b", "\ud83d\ude00 c\ud83d");
  assert.deepEqual([feature, message, fix], ["a\ufffd", "\ufffdb", "\ud83d\ude00 c\ufffd"]);
});

test("the quick check of the usual case lets no mistake through", () => {
  const wrong: [number[], unknown[], object, RegExp][] = [
    [[0, 0], [0, 1], {}, /increasing/], [[1, 0], [0, 1], {}, /increasing/], [[0, 2, 1], [0, 1, 2], {}, /increasing/], [[0, NaN], [0, 1], {}, /finite/], [[0, 1], [0, Infinity], {}, /finite/],
    [[0, 1], [0], {}, /length/], [[], [], {}, /at least 1/], [[0, 1], ["0", "1"], {}, /only numbers/], [[0, 1], [0, 1], { outputType: "color" }, /only numbers/], [[0, 1], [0, 1], { extrapolateRight: "none" }, /none/],
    [[0, 1], [0, 1], { posterize: 0 }, /posterize/], [[0, 1], [0, 1], { output: "x" }, /output/], [[0, 1], [0, 1], { easing: [] }, /easing/], [[0, 1], [0, 1], { easing: 123 }, /easing/], [[0, 1], [0, 1], { easing: null }, /easing/],
  ];
  for (const [input, output, options, message] of wrong) assert.throws(() => interpolate(0.5, input, output as number[], options), message, JSON.stringify([input, output, options]));
  for (const [options, message] of [[{ fps: 0 }, /fps/], [{ fps: 22.9 }, /22.9 fps/], [{ fps: NaN }, /fps/], [{ config: { damping: 0 } }, /damping/], [{ config: { damping: -1 } }, /damping/], [{ durationRestThreshold: -1 }, /threshold/], [{ durationRestThreshold: NaN }, /threshold/]] as const) {
    assert.throws(() => spring({ frame: 4, fps: 30, ...options }), message, JSON.stringify(options));
  }
});

for (const set of ["development", "heldout", "confirm", "confirm2", "confirm3", "springs", "springs60", "springs50", "limits", "steady", "colors", "colors2"]) {
  const file = join(import.meta.dirname, `observed-${set}.json`);
  if (!existsSync(file)) continue;
  const { cases } = JSON.parse(readFileSync(file, "utf8")) as { cases: Observed[] };
  for (const call of ["easing", "interpolate", "interpolateColors", "spring", "measureSpring", "staticFile"]) {
    const items = cases.filter((item) => item.call === call);
    if (items.length === 0) continue;
    test(`${call} matches the ${set} set`, (t) => {
      const wrong: string[] = [];
      let compared = 0;
      let largest = 0;
      const left: Record<string, number> = {};
      for (const item of items) {
        for (const [index, input] of item.inputs.entries()) {
          takeNoted();
          const [theirs, mine] = [item.outputs[index], observe(api, { ...item, inputs: [input] } as Observed)[0]];
          const refused = takeNoted().map(({ feature }) => feature);
          const why = mismatch(theirs, mine);
          const skipped = reason(item, input, refused);
          const spring = springOf(item, input);
          if (spring && spring.fps >= 23 && !failed(theirs)) {
            const both = spring.needsLength && spring.swings;
            assert.equal(skipped === "refused: length of a spring that swings", both, `${JSON.stringify(item)} at ${String(input)}: exactly the lengths of springs that swing are refused for it`);
          }
          if (skipped !== null && (why !== null || refused.length > 0)) {
            left[skipped] = (left[skipped] ?? 0) + 1;
            if (skipped.startsWith("refused")) assert.ok(failed(mine) && refused.length === 1, `${JSON.stringify(item)} at ${String(input)} must be refused`);
            continue;
          }
          compared++;
          if (typeof theirs === "number" && typeof mine === "number") largest = Math.max(largest, Math.abs(theirs - mine));
          const { outputs: _, inputs: __, ...setup } = item;
          if (why) wrong.push(`${JSON.stringify(setup)} at ${String(input)}: ${why}. Remotion ${JSON.stringify(theirs)}, ours ${JSON.stringify(mine)}`);
        }
      }
      t.diagnostic(`${compared} values, largest difference ${largest}, not compared ${JSON.stringify(left)}`);
      assert.deepEqual(left, NOT_COMPARED[`${set} ${call}`] ?? {}, "the values that are not compared");
      assert.deepEqual(wrong, [], `${wrong.length} of ${compared} values differ`);
    });
  }
}

/** Recorded with version 4.0.550, and the same with 4.0.552. */
const ALPHAS: [input: number, inputRange: number[], colors: string[], returned: string][] = [
  [7, [0, 2000], ["#000f", "#0000"], "rgba(0, 0, 0, 0.997)"],
  [1993, [0, 2000], ["#000f", "#0000"], "rgba(0, 0, 0, 0.003)"],
  [11, [0, 2000], ["#0000", "#000f"], "rgba(0, 0, 0, 0.005)"],
  [65, [0, 2000], ["#12345633", "#654321cc"], "rgba(21, 52, 84, 0.22)"],
  [75, [0, 2000], ["#12345633", "#654321cc"], "rgba(21, 53, 84, 0.223)"],
  [1235, [0, 2000], ["rgba(9, 9, 9, 0.1)", "tomato"], "rgba(161, 65, 47, 0.657)"],
  [7, [0, 2000], ["tomato", "transparent"], "rgba(254, 99, 71, 0.997)"],
  [9, [0, 2000], ["tomato", "transparent"], "rgba(254, 99, 71, 0.996)"],
  [44, [25, 31.25, 51.25], ["red", "#fff", "transparent"], "rgba(92, 92, 92, 0.363)"],
  [2100, [0, 2000], ["#0000", "#000f"], "rgba(0, 0, 0, 1)"],
  [-5, [0, 2000], ["rgba(1, 2, 3, 0.3)", "red"], "rgba(1, 2, 3, 0.302)"],
];
test("alpha between two thousandths is rounded as recorded", () => {
  for (const [input, inputRange, colors, returned] of ALPHAS) assert.equal(interpolateColors(input, inputRange, colors), returned, `${input}: ${colors}`);
});
