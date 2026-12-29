// Compares our title card with the frames of the installed Remotion. Needs `npm --prefix tools/reference ci`.
// Our frames are 000000.png and up, the reference has frame-000.png and up.
import { once } from "node:events";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { compare, decode, diffImage, encode } from "../reference/lib/compare.mjs";
import { hashList } from "../reference/lib/files.mjs";

// The pass lines, for the whole frame, for a box around text, and for flat areas in steps of 255.
const FRAME = 0.985;
const TEXT = 0.95;
const FLAT = 2;
/** How many failed frames are kept. */
const KEPT = 4;

/** The largest difference at pixels where the 5 by 5 pixels around have one colour, in both pictures. */
export function flatDifference(a, b) {
  const { width, height } = a;
  const colours = [a, b].map(({ data }) => new Uint32Array(data.buffer, data.byteOffset, width * height));
  // For each column, how many rows up to this one end there in the same five equal pixels.
  const rows = colours.map(() => new Uint32Array(width));
  let worst = 0;
  for (let y = 0; y < height; y++) {
    for (const [i, c] of colours.entries()) {
      for (let x = 0, run = 0; x < width; x++) {
        const at = y * width + x;
        run = x > 0 && c[at] === c[at - 1] ? run + 1 : 1;
        // Five equal pixels in this row, and the same five one row higher.
        const joined = y > 0 && c[at] === c[at - width];
        rows[i][x] = run < 5 ? 0 : joined ? rows[i][x] + 1 : 1;
      }
    }
    if (y < 4) continue;
    for (let x = 4; x < width; x++) {
      if (rows[0][x] < 5 || rows[1][x] < 5) continue;
      const at = ((y - 2) * width + x - 2) * 4;
      for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs(a.data[at + k] - b.data[at + k]));
    }
  }
  return worst;
}

/** Compares the files in `folder` with the lines of `sums` for frames/. A missing or extra file is a problem too. */
export function differencesFrom(sums, folder) {
  const parse = (text) => new Map(text.trim().split("\n").map((line) => line.split("  ").reverse()));
  const wanted = new Map([...parse(sums)].filter(([file]) => file.startsWith("frames/")).map(([file, hash]) => [file.slice("frames/".length), hash]));
  if (wanted.size === 0) throw new Error("The list has no frames");
  const files = readdirSync(folder).sort();
  const found = files.length > 0 ? parse(hashList(folder, files)) : new Map();
  const problems = [...new Set([...wanted.keys(), ...files])].sort().flatMap((file) => {
    if (!found.has(file)) return [`${file} is missing`];
    if (!wanted.has(file)) return [`${file} is not in the list`];
    return found.get(file) === wanted.get(file) ? [] : [`${file} has another hash`];
  });
  return { count: wanted.size, problems };
}

/** The problems of one frame, and its numbers. `boxes` has the boxes around text. */
export function judge(reference, candidate, boxes) {
  const { failures, frame, boxes: inBoxes } = compare(reference, candidate, { boxes, limits: { ssim: FRAME, boxSsim: TEXT } });
  if (!frame) return { failures };
  const flat = flatDifference(reference, candidate);
  if (flat > FLAT) failures.push(`flat: channel difference ${flat} is above ${FLAT}`);
  return { failures, ssim: frame.ssim, text: Math.min(...Object.values(inBoxes).map((b) => b.ssim)), flat };
}

/** Compares all frames and prints the worst numbers. Returns the problems. The worst failed frames go to the folder `keep`. */
export async function compareFrames(reference, candidate, crops, keep) {
  const list = (path) => readdirSync(path).filter((name) => name.endsWith(".png")).sort();
  const [wanted, found] = [list(reference), list(candidate)];
  const [wantedNames, foundNames] = [wanted.map((_, i) => `frame-${String(i).padStart(3, "0")}.png`), wanted.map((_, i) => `${String(i).padStart(6, "0")}.png`)];
  if (wanted.length === 0 || wanted.join() !== wantedNames.join()) return [`${reference} does not hold frame-000.png and up without gaps`];
  if (found.join() !== foundNames.join()) return [`there are ${found.length} frames, not ${wanted.length} from 000000.png on`];

  const { picture, ...boxes } = crops; // The picture has no text, so the line of the whole frame is for it.
  const results = [];
  let next = 0;
  const count = Math.min(4, availableParallelism(), wanted.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { boxes } });
      try {
        while (next < wanted.length) {
          const at = next++;
          worker.postMessage([join(reference, wanted[at]), join(candidate, found[at])]);
          [results[at]] = await once(worker, "message"); // An error in the worker is thrown here.
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
  const measured = results.filter((r) => r.ssim !== undefined);
  if (measured.length > 0) {
    const worst = (name, pick) => pick(...measured.map((r) => r[name]));
    console.log(`  ${measured.length} frames: lowest SSIM ${worst("ssim", Math.min).toFixed(5)}, lowest in text ${worst("text", Math.min).toFixed(5)}, largest difference in flat areas ${worst("flat", Math.max)}`);
  }
  if (keep) {
    // The distance from each line, added up, so that frames with the same flat difference still have an order.
    // Without numbers the size was wrong.
    const badness = (r) => (r.ssim === undefined ? Infinity : (1 - r.ssim) / (1 - FRAME) + (1 - r.text) / (1 - TEXT) + r.flat / FLAT);
    const failed = results.map((r, i) => ({ ...r, i })).filter((r) => r.failures.length > 0);
    for (const { i, ssim } of failed.sort((a, b) => badness(b) - badness(a)).slice(0, KEPT)) {
      const [theirs, ours] = [join(reference, wanted[i]), join(candidate, found[i])];
      const at = (kind) => join(keep, `${String(i).padStart(3, "0")}-${kind}.png`);
      mkdirSync(keep, { recursive: true });
      copyFileSync(theirs, at("reference"));
      copyFileSync(ours, at("ours"));
      if (ssim !== undefined) writeFileSync(at("difference"), encode(diffImage(decode(readFileSync(theirs)), decode(readFileSync(ours)))));
    }
  }
  return results.flatMap(({ failures }, i) => failures.map((failure) => `frame ${i}: ${failure}`));
}

if (!isMainThread && workerData?.boxes) {
  parentPort.on("message", (paths) => {
    const [reference, candidate] = paths.map((path) => decode(readFileSync(path)));
    parentPort.postMessage(judge(reference, candidate, workerData.boxes));
  });
}
