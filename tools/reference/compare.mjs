// Compares a PNG with a reference PNG, or a folder of frames with a folder of reference frames.
//
//   node tools/reference/compare.mjs REFERENCE CANDIDATE [options]
//
//   --box NAME=X,Y,WIDTH,HEIGHT   also compare this crop (repeat for more)
//   --boxes FILE                  the same from JSON: { "name": { "x": 0, "y": 0, "width": 0, "height": 0 } }
//   --min-ssim N                  fail when the whole-frame SSIM is lower
//   --min-box-ssim N              fail when the SSIM of a box is lower (default: --min-ssim)
//   --min-worst-window N          fail when any single SSIM window scores lower, in the frame or a box
//   --max-difference N            fail when any channel of any pixel differs by more, a whole number from 0 to 255
//   --diff PATH                   write a diff PNG, or a folder of them for folders
//   --json FILE                   write every number
//
// Exit code: 0 passed, 1 failed, 2 could not compare, 3 no limit given so nothing was judged.
// A missing or extra frame, another size, or a flat candidate fails whatever the limits are.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { compare, decode, diffImage, encode, score } from "./lib/compare.mjs";
import { save } from "./lib/files.mjs";

function main() {
  const { values: args, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      box: { type: "string", multiple: true, default: [] },
      boxes: { type: "string" },
      "min-ssim": { type: "string" },
      "min-box-ssim": { type: "string" },
      "min-worst-window": { type: "string" },
      "max-difference": { type: "string" },
      diff: { type: "string" },
      json: { type: "string" },
    },
  });
  if (positionals.length !== 2) throw new Error("Give a reference and a candidate");
  const [reference, candidate] = positionals;

  const boxes = args.boxes ? JSON.parse(readFileSync(args.boxes, "utf8")) : {};
  for (const text of args.box) {
    const match = text.match(/^([^=]+)=(\d+),(\d+),(\d+),(\d+)$/);
    if (!match) throw new Error(`Bad --box "${text}"`);
    const [x, y, width, height] = match.slice(2).map(Number);
    if (Object.hasOwn(boxes, match[1])) throw new Error(`There are two boxes named "${match[1]}"`);
    boxes[match[1]] = { x, y, width, height };
  }
  // compare() checks the values. An empty text would become 0, so it is turned into NaN here.
  const flags = { ssim: "min-ssim", boxSsim: "min-box-ssim", worstWindow: "min-worst-window", maxDifference: "max-difference" };
  const limits = {};
  for (const [name, flag] of Object.entries(flags)) {
    if (args[flag] !== undefined) limits[name] = args[flag].trim() === "" ? Number.NaN : Number(args[flag]);
  }

  const folders = [reference, candidate].map((path) => statSync(path).isDirectory());
  if (folders[0] !== folders[1]) throw new Error("Compare two files or two folders");
  const isFolder = folders[0];
  const list = (path) => (isFolder ? readdirSync(path).filter((f) => f.endsWith(".png")).sort() : [basename(path)]);
  const expected = list(reference);
  if (expected.length === 0) throw new Error(`No PNG files in ${reference}`);
  const found = isFolder ? new Set(list(candidate)) : null;

  const results = expected.map((name) => {
    if (found && !found.has(name)) return { name, pass: false, failures: ["missing from the candidate"], frame: null, boxes: {} };
    const a = decode(readFileSync(isFolder ? join(reference, name) : reference));
    const b = decode(readFileSync(isFolder ? join(candidate, name) : candidate));
    const result = { name, ...compare(a, b, { boxes, limits }) };
    if (args.diff && result.frame) save(isFolder ? join(args.diff, name) : args.diff, encode(diffImage(a, b)));
    return result;
  });
  for (const name of found ?? []) {
    if (!expected.includes(name)) results.push({ name, pass: false, failures: ["not in the reference"], frame: null, boxes: {} });
  }

  for (const { name, frame, boxes: inBoxes, failures } of results) {
    const line = (label, r) =>
      console.log(
        `${label}  SSIM ${score(r.ssim)}  worst window ${score(r.worstWindow, 4)}  max difference ${r.maxDifference}  changed ${(r.changedShare * 100).toFixed(3)}%`,
      );
    if (frame) line(name, frame);
    for (const [box, r] of Object.entries(inBoxes)) line(`  ${box}`, r);
    for (const failure of failures) console.log(`  FAIL ${name}: ${failure}`);
  }
  const failed = results.filter((r) => r.pass === false).length;
  const passed = results.filter((r) => r.pass === true).length;
  const unjudged = results.length - failed - passed;
  const verdict = failed > 0 ? "failed" : unjudged === 0 ? "passed" : "not judged";
  if (args.json) save(args.json, { verdict, limits, boxes, results });
  console.log(`${verdict.toUpperCase()}: ${passed} passed, ${failed} failed, ${unjudged} not judged`);
  if (unjudged > 0) console.log("Give at least one limit to judge a picture");
  return { passed: 0, failed: 1, "not judged": 3 }[verdict];
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
