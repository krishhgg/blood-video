// Compares a PNG with a reference PNG, or a folder of frames with a folder of reference frames.
//
//   node tools/reference/compare.mjs REFERENCE CANDIDATE [options]
//
//   --box NAME=X,Y,WIDTH,HEIGHT   also compare this crop (repeat for more)
//   --boxes FILE                  the same from JSON: { "name": { "x": 0, "y": 0, "width": 0, "height": 0 } }
//   --min-ssim N                  fail when the whole-frame SSIM is lower
//   --min-box-ssim N              fail when the SSIM of a box is lower (default: --min-ssim)
//   --max-difference N            fail when any channel of any pixel differs by more, 0 to 255
//   --diff PATH                   write a diff PNG, or a folder of them for folders
//   --json FILE                   write every number
//
// Exit code: 0 passed, 1 failed, 2 could not compare, 3 no limit given so nothing was judged.
// A missing or extra frame, another size, or a flat candidate fails whatever the limits are.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { compare, decode, diffImage, encode } from "./lib/compare.mjs";
import { save } from "./lib/files.mjs";

function number(text, name, max) {
  if (text === undefined) return undefined;
  const value = Number(text);
  if (text.trim() === "" || !(value >= 0 && value <= max)) throw new Error(`${name} must be from 0 to ${max}, got "${text}"`);
  return value;
}

function main() {
  const { values: args, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      box: { type: "string", multiple: true, default: [] },
      boxes: { type: "string" },
      "min-ssim": { type: "string" },
      "min-box-ssim": { type: "string" },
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
    boxes[match[1]] = { x, y, width, height };
  }
  const limits = {
    ssim: number(args["min-ssim"], "--min-ssim", 1),
    boxSsim: number(args["min-box-ssim"], "--min-box-ssim", 1),
    maxDifference: number(args["max-difference"], "--max-difference", 255),
  };
  if (limits.boxSsim !== undefined && Object.keys(boxes).length === 0) throw new Error("--min-box-ssim needs a box");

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
        `${label}  SSIM ${r.ssim.toFixed(6)}  worst window ${r.worstWindow.toFixed(4)}  max difference ${r.maxDifference}  changed ${(r.changedShare * 100).toFixed(3)}%`,
      );
    if (frame) line(name, frame);
    for (const [box, r] of Object.entries(inBoxes)) line(`  ${box}`, r);
    for (const failure of failures) console.log(`  FAIL ${name}: ${failure}`);
  }
  const failed = results.filter((r) => r.pass === false).length;
  const verdict = failed > 0 ? "failed" : results.every((r) => r.pass) ? "passed" : "not judged";
  if (args.json) save(args.json, { verdict, limits, boxes, results });
  console.log(verdict === "not judged" ? "NOT JUDGED: give at least one limit" : `${verdict.toUpperCase()}: ${results.length - failed} of ${results.length} pictures passed`);
  return { passed: 0, failed: 1, "not judged": 3 }[verdict];
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
