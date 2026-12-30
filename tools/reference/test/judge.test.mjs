import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, linkSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import pngjs from "pngjs";
import { encode, highest, lowest, score } from "../lib/compare.mjs";
import { save, sha256 } from "../lib/files.mjs";
import { compareFlat, judgeAll, judgeFrame, judgeProject, LINES } from "../lib/judge.mjs";
import { temporaryFolder } from "./folder.mjs";

const W = 240;
const H = 160;
const paint = (colour, width = W, height = H) => {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...colour(x, y), 255], (y * width + x) * 4);
  return { width, height, data };
};
// A pale page with a green card, and thin strokes like a short line of text. The text is so small that the
// SSIM of the whole frame hides a shift of it.
const PAGE = [246, 241, 231];
const page = (x, y) => {
  if (x >= 20 && x < 40 && y >= 20 && y < 30 && (x % 5 < 2 || y % 7 < 2)) return [20, 40, 46];
  return x >= 100 && x < 140 && y >= 40 && y < 80 ? [60, 140, 90] : PAGE;
};
const box = { x: 18, y: 18, width: 24, height: 14 };
const isText = (x, y) => x >= 18 && x < 42 && y >= 18 && y < 32;
const cardOff = (by) => (x, y) => (page(x, y)[1] === 140 ? [60, 140 + by, 90] : page(x, y));
const textShifted = (dx, dy) => (x, y) => (isText(x, y) ? page(x - dx, y - dy) : page(x, y));
const reference = paint(page);
const judge = (colour) => judgeFrame(reference, paint(colour), [box]);

test("the pass lines are the ones of the project, and cannot be changed", () => {
  assert.deepEqual({ ...LINES }, { ssim: 0.985, textSsim: 0.95, flat: 2 });
  assert.throws(() => { LINES.flat = 3; }, TypeError);
});

test("equal pictures pass", () => {
  const { failures, ssim, text, maxDifference, flat } = judge(page);
  assert.deepEqual([failures, ssim, text, maxDifference, flat.largest], [[], 1, [1], 0, 0]);
});

test("a flat area that is off by 3 fails, by 2 passes, and for this reason only", () => {
  for (const by of [3, -3]) assert.deepEqual(judge(cardOff(by)).failures, ["frame: flat areas differ by 3, more than 2"]);
  for (const by of [1, 2, -2]) assert.deepEqual(judge(cardOff(by)).failures, []);
});

test("a text box that is shifted by one pixel fails, although the whole frame passes", () => {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const { failures } = judge(textShifted(dx, dy));
    assert.equal(failures.length, 1, failures.join());
    assert.match(failures[0], /^text 1 at 18,18: SSIM 0\.\d+ is below 0.95$/);
  }
  // Without the box nothing finds it.
  assert.deepEqual(judgeFrame(reference, paint(textShifted(1, 0))).failures, []);
});

test("another size, missing text and an empty frame fail", () => {
  assert.deepEqual(judgeFrame(reference, paint(page, W, H - 1), [box]).failures, ["size is 240x159, expected 240x160"]);
  assert.match(judge((x, y) => (isText(x, y) ? PAGE : page(x, y))).failures.join(), /text 1 at 18,18: candidate is one flat colour/);
  assert.match(judge(() => PAGE).failures.join(), /frame: candidate is one flat colour/);
});

test("the reference alone says what is flat: 5 by 5 pixels of one colour", () => {
  const spot = (size, by) => paint((x, y) => (x >= 60 && x < 60 + size && y >= 100 && y < 100 + size ? [246 - by, 241, 231] : page(x, y)));
  assert.equal(compareFlat(reference, spot(5, 40)).largest, 40);
  assert.equal(compareFlat(reference, spot(1, 40)).largest, 40);
  // A texture that only ours has does not take the card out of the check.
  assert.equal(compareFlat(reference, paint((x, y) => (page(x, y)[1] === 140 ? [60, 143 + ((x + y) % 2), 90] : page(x, y)))).largest, 4);
  assert.equal(compareFlat(spot(4, 40), reference).largest, 0);
  assert.equal(compareFlat(spot(5, 40), reference).largest, 40);
  // The two outermost rows and columns have no full surroundings.
  const edges = compareFlat(paint(() => PAGE), paint((x, y) => (x < 2 || y < 2 || x >= W - 2 || y >= H - 2 ? [0, 0, 0] : PAGE)));
  assert.deepEqual(edges, { largest: 0, pixels: (W - 4) * (H - 4) });
  // Alpha counts too.
  const clear = paint(page);
  for (let i = 3; i < clear.data.length; i += 4) clear.data[i] = 250;
  assert.equal(compareFlat(reference, clear).largest, 5);
});

test("the fast search for flat pixels finds what a plain one finds", () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 40; round++) {
    const [w, h] = [1 + random(24), 1 + random(24)];
    const picture = paint(() => [random(24) === 0 ? 9 : 8, 0, 0], w, h);
    const colour = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : picture.data[(y * w + x) * 4]);
    let plain = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let same = true;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) same &&= colour(x + dx, y + dy) === colour(x, y);
      if (same) plain++;
    }
    assert.equal(compareFlat(picture, picture).pixels, plain, `${w}x${h}`);
  }
});

const problem = (code, severity = "error", more = {}) => ({ code, severity, feature: "f", message: "m", source: null, fix: "", ...more });
const report = (...diagnostics) => ({ version: 0, diagnostics });
const line = { characters: 4, width: 20, height: 10, box };

/** Writes a project of three frames that is right, lets `change` spoil it, and returns its description. */
function project(dir, name, change = () => {}) {
  const base = join(dir, name);
  const files = {
    put: (path, content) => save(join(base, path), content?.data ? encode(content) : content),
    remove: (path) => rmSync(join(base, path), { recursive: true }),
  };
  files.each = (action) => [1, 4, 8].forEach((workers) => action(`ours/${workers}`));
  // What the reference says about its text. The hashes are those of the pictures after `change`.
  files.text = { version: 0, source: "made by the test", width: W, height: H, frames: [0, 1, 2].map(() => ({ characters: 4, uncleared: 0, ink: 60, loose: 0, lines: [{ ...line, box: { ...box } }], plain: [] })) };
  files.put("reference/environment.json", { platform: "linux", arch: "x64" });
  for (let n = 0; n < 3; n++) files.put(`reference/frames/frame-${n}.png`, reference);
  files.each((run) => {
    files.put(`${run}.json`, report());
    for (let n = 0; n < 3; n++) files.put(`${run}/00000${n}.png`, reference);
  });
  const made = {
    name, width: W, height: H, frames: 3, reference: join(base, "reference"),
    runs: [1, 4, 8].map((workers) => ({ workers, frames: join(base, `ours/${workers}`), exitCode: 0, report: join(base, `ours/${workers}.json`) })),
  };
  change(files, made);
  if (files.text) {
    const hash = (n) => (existsSync(join(base, `reference/frames/frame-${n}.png`)) ? sha256(readFileSync(join(base, `reference/frames/frame-${n}.png`))) : "none");
    files.put("reference/text.json", { ...files.text, frames: files.text.frames.map((f, n) => ({ sha256: hash(n), again: hash(n), ...f })) });
  }
  return made;
}
/** All three renders end with this exit code and report, without frames. */
const ends = (exitCode, ...diagnostics) => ({ put, remove, each }, made) => {
  each((run) => { put(`${run}.json`, report(...diagnostics)); remove(run); });
  for (const run of made.runs) run.exitCode = exitCode;
};
const all = (action) => (files) => files.each((run) => action(files, run));
const noise = (x, y) => [(x * 7 + y * 13) % 5 + 100, 50, 50];

const cases = [
  ["equal", undefined, "passed", []],
  ["same-pixels-other-bytes", ({ put }) => put("ours/8/000001.png", pngjs.PNG.sync.write(Object.assign(new pngjs.PNG({ width: W, height: H }), { data: reference.data }), { deflateLevel: 0 })), "passed", []],
  ["warning", all(({ put }, run) => put(`${run}.json`, report(problem("BV5013", "warning", { first_frame: 1, frames: 2 })))), "passed", []],
  ["no-text", (files) => { files.text.frames = Array(3).fill({ characters: 0, uncleared: 0, ink: 0, loose: 0, lines: [], plain: [] }); }, "passed", []],
  ["one-frame-with-faint-text", (files) => { files.text.frames[1].ink = 0; }, "passed", []],

  ["flat-off-by-3", all(({ put }, run) => put(`${run}/000001.png`, paint(cardOff(3)))), "failed", ["frame 1: flat areas differ by 3, more than 2"]],
  ["text-shifted", all(({ put }, run) => put(`${run}/000002.png`, paint(textShifted(1, 0)))), "failed", [/^frame 2: text 1 at 18,18: SSIM 0\.\d+ is below 0.95$/]],
  // The check of flat areas does not reach the two outermost rows and columns.
  ["ink-at-the-edge", (files) => { files.text.frames[1].plain = [{ x: 0, y: 100, width: 2, height: 20 }]; all(({ put }, run) => put(`${run}/000001.png`, paint((x, y) => (x === 0 && y === 110 ? [145, 140, 130] : page(x, y)))))(files); }, "failed", ["frame 1: plain place at 0,100: differs by 101, more than 2"]],
  ["edge-off-by-2", (files) => { files.text.frames[1].plain = [{ x: 0, y: 100, width: 2, height: 20 }]; all(({ put }, run) => put(`${run}/000001.png`, paint((x, y) => (x === 0 && y === 110 ? [244, 241, 231] : page(x, y)))))(files); }, "passed", []],
  ["missing-frame", all(({ remove }, run) => remove(`${run}/000001.png`)), "failed", [1, 4, 8].map((n) => `with ${n} workers: frame 1 missing`)],
  ["last-frame-missing-once", ({ remove }) => remove("ours/1/000002.png"), "failed", ["with 1 workers: frame 2 missing"]],
  ["extra-frame", ({ put }) => put("ours/4/000003.png", reference), "failed", ["with 4 workers: frame 3 not in the reference"]],
  ["wrong-size", all(({ put }, run) => put(`${run}/000000.png`, paint(page, W + 1, H))), "failed", ["frame 0: size is 241x160, expected 240x160"]],
  ["damaged", ({ put }) => put("ours/4/000000.png", "not a picture"), "failed", [/^frame 0: cannot be read with 4 workers/]],
  ["wrong-name", ({ put }) => put("ours/1/frame-3.png", reference), "failed", ["with 1 workers: frame-3.png is not the name of a frame"]],
  ["no-folder", ({ remove }) => remove("ours/8"), "failed", [/^with 8 workers: .*no such file/]],
  ["workers-differ", ({ put }) => put("ours/8/000001.png", paint(cardOff(1))), "failed", ["frame 1: other pixels with 8 workers than with 1"]],
  ["workers-warn-differently", ({ put }) => put("ours/8.json", report(problem("BV5013", "warning"))), "failed", ["the number of workers changes the warnings"]],
  ...[{ message: "other" }, { source: { file: "a.tsx", line: 2 } }].map((other, i) => [`workers-warn-with-other-words-${i}`, ({ put, each }) => { each((run) => put(`${run}.json`, report(problem("BV5013", "warning")))); put("ours/8.json", report(problem("BV5013", "warning", other))); }, "failed", ["the number of workers changes the warnings"]]),
  ["textured-card", all(({ put }, run) => put(`${run}/000001.png`, paint((x, y) => (page(x, y)[1] === 140 ? [60, 143 + ((x + y) % 2), 90] : page(x, y))))), "failed", ["frame 1: flat areas differ by 4, more than 2"]],
  ["never-flat", all(({ put }, run) => { for (let n = 0; n < 3; n++) put(`${run}/00000${n}.png`, paint((x, y) => page(x, y).map((v, c) => (c === 2 ? v + 3 * ((x + y) % 2) : v)))); }), "failed", [0, 1, 2].flatMap((n) => [/SSIM 0\.\d+ is below 0.985$/, `frame ${n}: flat areas differ by 3, more than 2`])],

  // How a render ends.
  ["stopped", ends(1, problem("BV2003"), problem("BV2001"), problem("BV2003")), "stopped", []],
  ["stopped-with-files", all(({ put }, run) => put(`${run}.json`, report(problem("BV2001")))), "failed", Array(3).fill(/exit code 0, but the report has the error BV2001/)],
  ["left-files", ({ put, each }, made) => { each((run) => put(`${run}.json`, report(problem("BV2001")))); for (const run of made.runs) run.exitCode = 1; }, "failed", Array(3).fill(/stopped with BV2001, but left files behind/)],
  ["stopped-once", ({ put, remove }, made) => { put("ours/8.json", report(problem("BV2001"))); remove("ours/8"); made.runs[2].exitCode = 1; }, "failed", ["the number of workers changes how the render ends: 1: complete; 4: complete; 8: BV2001"]],
  ["no-named-error", ends(1), "failed", Array(3).fill(/exit code 1 without a named error/)],
  ["only-a-warning", ends(1, problem("BV5013", "warning")), "failed", Array(3).fill(/exit code 1 without a named error/)],
  ["internal", ends(1, problem("BV9002")), "failed", Array(3).fill(/internal error BV9002/)],
  ["crash", ends(139, problem("BV2001")), "failed", Array(3).fill(/the render crashed \(exit code 139\)/)],
  ["killed", ends(null), "failed", Array(3).fill(/the render crashed \(exit code null\)/)],
  ["no-report", ({ remove }) => remove("ours/4.json"), "failed", [/^with 4 workers: the report cannot be read/]],
  ["odd-report", ends(1, problem("BV2001", "fatal")), "failed", Array(3).fill(/unknown severity/)],
  ...[{ frames: 2 }, { first_frame: 0, frames: 0 }, { first_frame: -1 }, { first_frame: null }].map((more, i) => [`wrong-frames-${i}`, all(({ put }, run) => put(`${run}.json`, report(problem("BV5013", "warning", more)))), "failed", Array(3).fill(/BV5013 has wrong frames/)]),

  // Nothing that could be judged.
  ["wrong-call", ends(2), "not compared", [/wrong arguments/]],
  ["reference-from-a-mac", ({ put }) => put("reference/environment.json", { platform: "darwin", arch: "x64" }), "not compared", ["the reference was made on darwin x64, and only linux x64 counts"]],
  ["reference-from-arm", ({ put }) => put("reference/environment.json", { platform: "linux", arch: "arm64" }), "not compared", ["the reference was made on linux arm64, and only linux x64 counts"]],
  ["reference-from-nowhere", ({ remove }) => remove("reference/environment.json"), "not compared", [/no such file.*environment\.json/]],
  ["reference-short", ({ remove }) => remove("reference/frames/frame-2.png"), "not compared", ["the reference has no frame 2"]],
  ["both-short", ({ remove, each }) => { remove("reference/frames/frame-2.png"); each((run) => remove(`${run}/000002.png`)); }, "not compared", ["the reference has no frame 2"]],
  ["reference-long", ({ put }) => put("reference/frames/frame-3.png", reference), "not compared", ["the reference has 4 frames, not 3"]],
  ["reference-size", (files, made) => { made.width = files.text.width = 241; }, "not compared", ["frame 0: the reference is 240x160, not 241x160"]],
  ["reference-damaged", ({ put }) => put("reference/frames/frame-0.png", "x"), "not compared", [/^frame 0: cannot read the reference/]],
  // Text of which the reference does not say well enough where it is. Ours is shifted by one pixel in each case.
  ...[
    ["no-lines", (f) => { f.lines = []; }, "frame 1 shows 4 characters, but its text boxes have 0"],
    ["a-line-is-missing", (f) => { f.characters = 9; }, "frame 1 shows 9 characters, but its text boxes have 4"],
    ["ink-outside", (f) => { f.loose = 1; }, "frame 1 has 1 pixels that change with the text outside of every text box"],
    ["ink-without-any-character", (f) => { f.characters = 0; f.lines = []; f.loose = 60; }, "frame 1 has 60 pixels that change with the text outside of every text box"],
    ["text-that-stays-visible", (f) => { f.uncleared = 1; f.characters = 0; f.lines = []; f.ink = 0; }, "frame 1 has text that stays visible when all text is made transparent, so nothing proves where it is"],
    ["plain-place-outside", (f) => { f.plain = [{ x: 239, y: 0, width: 2, height: 2 }]; }, "frame 1 has a plain place that is empty or outside the 240x160 picture"],
    ["plain-place-with-text", (f) => { f.plain = [{ ...box }]; }, "frame 1: the reference has more than one colour in the plain place at 18,18"],
    ["ink-not-counted", (f) => { delete f.loose; }, '"loose" is missing in the text of frame 1'],
    ["no-characters-in-the-box", (f) => { f.lines[0].characters = 0; }, "frame 1 has an empty text box"],
    ["box-without-size", (f) => { f.lines[0].box.width = 0; }, "frame 1 has an empty text box"],
    ["box-over-the-card", (f) => { f.lines[0].box = { x: 10, y: 10, width: 140, height: 80 }; }, "frame 1 has a text box of 140x80 for characters that take 20x10"],
    ["box-over-everything", (f) => { f.lines[0].box = { x: 0, y: 0, width: W, height: H }; }, "frame 1 has a text box of 240x160 for characters that take 20x10"],
    ["box-too-wide", (f) => { f.lines[0].box.width = 27; }, "frame 1 has a text box of 27x14 for characters that take 20x10"],
    ["box-too-high", (f) => { f.lines[0].box.height = 20; }, "frame 1 has a text box of 24x20 for characters that take 20x10"],
    ["box-in-the-wrong-place", (f) => { f.lines[0].box.y = 120; }, "frame 1: the reference shows nothing in text 1 at 18,120"],
    ["box-outside", (f) => { f.lines[0].box.x = 230; }, "frame 1 has a text box outside the 240x160 picture"],
    ["reference-unsure", (f) => { f.again = "another hash"; }, "the two renders of the reference differ in frame 1"],
    ["text-of-another-picture", (f) => { f.sha256 = f.again = "another hash"; }, "frame 1: the picture of the reference is not the one that its text was read from"],
  ].map(([name, spoil, reason]) => [name, (files) => { spoil(files.text.frames[1]); files.each((run) => files.put(`${run}/000001.png`, paint(textShifted(1, 0)))); }, "not compared", [reason]]),
  ["text-that-cannot-be-hidden", (files) => { for (const f of files.text.frames) f.ink = 0; }, "not compared", ["the reference looks the same without its text, so nothing proves where it is"]],
  ["text-of-other-length", (files) => { files.text.frames.pop(); }, "not compared", ["the text is for 2 frames, not 3"]],
  ["text-of-other-size", (files) => { files.text.width = 100; }, "not compared", ["the text is for 100x160, not 240x160"]],
  ["text-from-nowhere", (files) => { files.text.source = " "; }, "not compared", ["the text of the reference does not say where it comes from"]],
  ["no-text-file", (files) => { files.text = null; }, "not compared", [/no such file.*text\.json/]],
  ["text-in-the-list", (_, made) => { made.text = "text.json"; }, "not compared", ['unknown key "text" in the project']],

  // Runs that are not three renders of ours.
  ["workers-in-one-text", (_, made) => { made.runs = [{ ...made.runs[0], workers: "1,4,8" }]; }, "not compared", ['the runs must have 1, 4, 8 workers, not ["1,4,8"]']],
  ["workers-as-text", (_, made) => { made.runs[1].workers = "4"; }, "not compared", ['the runs must have 1, 4, 8 workers, not [1,"4",8]']],
  ["ours-is-the-reference", (_, made) => { for (const run of made.runs) Object.assign(run, { frames: join(made.reference, "frames"), report: made.runs[0].report }); }, "not compared", ["the frames with 1 workers and the reference are in one folder"]],
  ["ours-is-around-the-reference", (_, made) => { made.runs[2].frames = join(made.reference, ".."); }, "not compared", ["the frames with 8 workers and the reference are in one folder"]],
  ["one-folder-twice", (_, made) => { made.runs[2].frames = `${made.runs[0].frames}/../1`; }, "not compared", ["the frames with 8 workers and the frames with 1 workers are in one folder"]],
  ["one-report-twice", (_, made) => { made.runs[2].report = made.runs[1].report; }, "not compared", ["two runs have the same report"]],
  ["folder-is-a-link", ({ remove }, made) => { remove("ours/8"); symlinkSync(join(made.reference, "frames"), made.runs[2].frames); }, "not compared", ["the frames with 8 workers and the reference are in one folder"]],
  ["report-is-a-link", ({ remove }, made) => { remove("ours/8.json"); symlinkSync(made.runs[0].report, made.runs[2].report); }, "not compared", ["two runs have the same report"]],
  ["report-in-the-reference", (_, made) => { copyFileSync(made.runs[0].report, join(made.reference, "r.json")); made.runs[0].report = join(made.reference, "r.json"); }, "not compared", ["a report is in the folder of the reference"]],
  ...[["frame-is-a-link", symlinkSync], ["frame-is-a-hard-link", linkSync]].map(([name, link]) => [name, ({ remove }, made) => { remove("ours/4/000001.png"); link(join(made.reference, "frames/frame-1.png"), join(made.runs[1].frames, "000001.png")); }, "not compared", ["000001.png is one file for two pictures or reports"]]),
  ["nothing-flat", ({ put, each }) => { for (let n = 0; n < 3; n++) { put(`reference/frames/frame-${n}.png`, paint(noise)); each((run) => put(`${run}/00000${n}.png`, paint(noise))); } }, "not compared", ["the reference has no flat area"]],
  ["two-runs", (_, made) => { made.runs.pop(); }, "not compared", ["the runs must have 1, 4, 8 workers, not [1,4]"]],
  ["unknown-key", (_, made) => { made.minSsim = 0.5; }, "not compared", ['unknown key "minSsim" in the project']],
];

test("each project gets the right verdict for the right reason", async (t) => {
  const dir = temporaryFolder(t);
  for (const [name, change, verdict, reasons] of cases) {
    const result = await judgeProject(project(dir, name, change), { jobs: 2 });
    assert.equal(result.verdict, verdict, `${name}: ${result.failures.join("; ")}`);
    assert.equal(result.failures.length, reasons.length, `${name}: ${result.failures.join("; ")}`);
    for (const [i, reason] of reasons.entries()) (typeof reason === "string" ? assert.equal : assert.match)(result.failures[i], reason, name);
    if (name === "stopped") assert.deepEqual(result.codes, ["BV2001", "BV2003"]);
  }
});

test("a score below the line never reads as if it held the line", () => {
  const below = 0.985 - 1e-9;
  assert.equal(score(0.98499951), "0.984999");
  assert.equal(score(0.984999, 5), "0.98499");
  for (const digits of [5, 6]) assert.ok(Number(score(below, digits)) < 0.985);
  // Cutting off at 4 digits gives 0.9000 here, because 0.8999999999999999 * 10000 is 9000.
  assert.equal(score(0.8999999999999999, 4), "0.8999999999999999");
  assert.equal(score(1, 5), "1.00000");
});

test("the lowest and highest value are found in a list of any length", () => {
  const values = Array.from({ length: 300_000 }, (_, i) => (i === 250_000 ? 0.5 : i === 7 ? 3 : 1));
  assert.deepEqual([lowest(values), highest(values)], [0.5, 3]);
});

test("an unexpected error in one project ends neither the others nor turns into a pass", async (t) => {
  t.mock.method(console, "log", () => {});
  const shown = [];
  const judge = async ({ name, verdict }) => {
    if (!verdict) throw new Error("cannot judge");
    return { name, verdict, failures: verdict === "failed" ? ["a reason"] : [] };
  };
  const show = ({ name }) => {
    if (name.endsWith("-odd")) throw new RangeError("cannot print");
    shown.push(name);
  };
  const results = await judgeAll([{ name: "a" }, { name: "b-odd", verdict: "passed" }, { name: "c-odd", verdict: "failed" }, { name: "d", verdict: "passed" }], judge, show);
  assert.deepEqual(results.map(({ name, verdict, failures }) => [name, verdict, failures.join("; ")]), [
    ["a", "not compared", "unexpected error: cannot judge"],
    ["b-odd", "not compared", "unexpected error: cannot print"],
    ["c-odd", "failed", "a reason; unexpected error: cannot print"],
    ["d", "passed", ""],
  ]);
  assert.deepEqual(shown, ["a", "d"]);
});

test("a line narrower than the window of SSIM is judged with its surroundings", () => {
  const narrow = { x: 0, y: 24, width: 2, height: 3 };
  const mark = (dx) => paint((x, y) => (x === dx && y >= 24 && y < 27 ? [0, 0, 0] : PAGE));
  assert.deepEqual(judgeFrame(mark(0), mark(0), [narrow]).failures, []);
  assert.match(judgeFrame(mark(0), mark(1), [narrow]).failures.join(), /text 1 at 0,24: SSIM/);
});

test("text of which only the outermost pixels show is judged up to the edge", () => {
  // The dark end of a letter comes in, one pixel after its soft edge.
  const letter = (edge, by) => paint((x, y) => {
    const inside = edge === 0 ? by - x : by - (W - 1 - x);
    return y >= 110 && y < 112 && inside >= 0 && inside < 2 ? [[200, 200, 200], [18, 18, 18]][inside] : page(x, y);
  });
  for (const edge of [0, W - 1]) {
    const place = { x: edge, y: 98, width: 1, height: 48 };
    assert.deepEqual(judgeFrame(letter(edge, 0), letter(edge, 0), [place]).failures, []);
    // Nothing else of the judge finds it, as the only failure shows.
    assert.match(judgeFrame(letter(edge, 0), letter(edge, 1), [place]).failures.join(), /^text 1 at \d+,98: SSIM 0\.\d+ up to the edge is below 0.95$/);
  }
});

test("command line: every project is printed, with warnings, browsers, exit codes, JSON and diff pictures", (t) => {
  const dir = temporaryFolder(t);
  const made = Object.fromEntries(["warning", "stopped", "flat-off-by-3", "reference-short"].map((name) => [name, project(dir, name, cases.find((c) => c[0] === name)[1])]));
  made.uncounted = project(dir, "uncounted", all(({ put }, run) => put(`${run}.json`, report(problem("BV3008", "warning"), problem("BV3017", "warning", { first_frame: 0 })))));
  const browsers = { "these projects": "Chromium 158.0.8127.2", "fixtures/layout": "Chrome Headless Shell 161.0.8219.4" };
  const run = (list, ...more) => {
    const file = join(dir, "list.json");
    writeFileSync(file, JSON.stringify(list));
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, "../judge.mjs"), file, "--jobs", "2", ...more], { cwd: dir, encoding: "utf8" });
    return [status, stdout + stderr];
  };
  // Paths may start at the folder of the list.
  const [status, printed] = run({ browsers, projects: [{ ...made.warning, reference: "warning/reference" }] });
  assert.equal(status, 0);
  assert.equal(printed, `Compared with Chromium 158.0.8127.2. The pages of fixtures/layout are from another one: Chrome Headless Shell 161.0.8219.4.
PASSED  warning
  3 frames: lowest SSIM 1.00000, lowest text SSIM 1.00000, flat areas differ by 0
  measured on 3 text boxes (made by the test) and ${3 * compareFlat(reference, reference).pixels} flat pixels
  warning BV5013: f, in 2 frames, first in frame 1
Not checked: the video file and its sound. Only the drawn frames were compared.
1 of 1 passed, 0 stopped, 0 failed, 0 not compared
`);
  const stopped = run({ browsers, projects: [made.uncounted, made.stopped] });
  assert.equal(stopped[0], 4);
  assert.match(stopped[1], /warning BV3008: f, number of frames not in the report\n.*warning BV3017: f, number of frames not in the report, first in frame 0\n/);
  assert.match(stopped[1], /STOPPED {2}stopped {2}BV2001, BV2003\n.*\n1 of 2 passed, 1 stopped, 0 failed, 0 not compared\n$/);
  assert.equal(run({ browsers, projects: [made.warning, made.stopped, made["flat-off-by-3"]] }, "--json", "out.json", "--diff", "diff")[0], 1);
  const saved = JSON.parse(readFileSync(join(dir, "out.json"), "utf8"));
  assert.deepEqual(saved.results.map((r) => r.verdict), ["passed", "stopped", "failed"]);
  assert.deepEqual(saved.browsers, browsers);
  assert.deepEqual([0, 1, 2].map((n) => existsSync(join(dir, `diff/flat-off-by-3/${n}.png`))), [false, true, false]);
  // A failed project wins over all others, and one that was not compared over one that stopped.
  assert.equal(run({ browsers, projects: [made["reference-short"], made.stopped, made["flat-off-by-3"], made.warning] })[0], 1);
  assert.equal(run({ browsers, projects: [made.stopped, made["reference-short"], made.warning] })[0], 2);

  // A project with an entry that nobody expected does not keep the next one from its verdict, nor the report from its file.
  const odd = run({ browsers, projects: [{ ...made.stopped, runs: [null] }, made["flat-off-by-3"], made.warning] }, "--json", "odd.json");
  assert.equal(odd[0], 1);
  assert.match(odd[1], /NOT COMPARED {2}stopped\n {2}unexpected error: .*\nFAILED {2}flat-off-by-3\n[^]*\nPASSED {2}warning\n/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "odd.json"), "utf8")).results.map((r) => r.verdict), ["not compared", "failed", "passed"]);

  const one = [made.warning];
  for (const list of [{ browsers, projects: [] }, { projects: one }, { browsers: { "these projects": "158" }, projects: one }, { browsers, projects: [{ ...made.warning, name: ".." }] }, { browsers, projects: [...one, ...one] }]) assert.equal(run(list)[0], 2);
  assert.equal(run({ browsers, projects: one }, "--jobs", "0")[0], 2);
  assert.equal(run({ browsers, projects: one }, "--min-ssim", "0.5")[0], 2);
});

test("only projects in fixtures/ can be captured, and the error says so", () => {
  const capture = (...args) => spawnSync(process.execPath, [join(import.meta.dirname, "../capture-project.mjs"), ...args], { encoding: "utf8" });
  for (const project of ["../my-film", "/tmp/my-film", "no-such-project", "fonts"]) {
    const { status, stderr } = capture("--project", project, "--composition", "A");
    assert.equal(status, 1);
    assert.ok(stderr.includes(`must be the name of a folder in fixtures/ with a src/Root.tsx, not "${project}"`), stderr);
  }
  assert.match(capture("--project", "harbour-notes").stderr, /Give --project and --composition/);
});

test("a capture never touches a folder that has something in it", (t) => {
  const dir = temporaryFolder(t);
  save(join(dir, "mine/notes.txt"), "keep me");
  save(join(dir, "file"), "keep me");
  symlinkSync(join(dir, "mine"), join(dir, "link"));
  const capture = (cwd, out) => spawnSync(process.execPath, [join(import.meta.dirname, "../capture-project.mjs"), "--project", "harbour-notes", "--composition", "Small", "--out", out], { cwd, encoding: "utf8" });
  for (const [cwd, out] of [[dir, "."], [dir, "mine"], [join(dir, "mine"), "."], [dir, "link"], [dir, "file"], [dir, join(dir, "mine")]]) {
    const { status, stderr } = capture(cwd, out);
    assert.equal(status, 1);
    assert.match(stderr, /already exists and is not an empty folder/, out);
  }
  assert.equal(readFileSync(join(dir, "mine/notes.txt"), "utf8"), "keep me");
  assert.equal(readFileSync(join(dir, "file"), "utf8"), "keep me");
});
