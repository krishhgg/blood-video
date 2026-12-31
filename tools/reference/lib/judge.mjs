// Judges the frames of whole projects against reference frames, with the pass lines of the project.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, dirname, join, sep } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { compare, compareBox, decode, diffImage, encode, score, WINDOW } from "./compare.mjs";
import { save, sha256 } from "./files.mjs";

/** The pass lines. They are the same as in docs/drawing.md and docs/css.md. No option changes them. */
export const LINES = Object.freeze({ ssim: 0.985, textSsim: 0.95, flat: 2 });
/** Our render has to give the same pixels with each of these numbers of workers. */
export const WORKERS = Object.freeze([1, 4, 8]);

const pixels = ({ data, width, height }) => new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + width * height * 4));

/** 1 for each pixel whose 5 by 5 pixels around have one colour. Pixels less than 2 px from the edge never do. */
function flatMap(colours, width, height) {
  const flat = new Uint8Array(width * height);
  const across = new Uint32Array(width); // How many pixels to the left have this colour, in this row.
  const down = new Uint32Array(width); // How many rows above have 5 such pixels of this colour.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      across[x] = x > 0 && colours[at] === colours[at - 1] ? across[x - 1] + 1 : 1;
      down[x] = across[x] < 5 ? 0 : y > 0 && colours[at] === colours[at - width] ? down[x] + 1 : 1;
      if (down[x] >= 5) flat[at - 2 * width - 2] = 1;
    }
  }
  return flat;
}

/**
 * Compares flat areas. The reference alone says what is flat, so a texture that only ours has counts as a
 * difference. `pixels` counts the flat pixels, and `largest` is the largest channel difference among them.
 */
export function compareFlat(reference, candidate) {
  const { width, height } = reference;
  const [a, b] = [pixels(reference), pixels(candidate)];
  const flat = flatMap(a, width, height);
  const result = { largest: 0, pixels: 0 };
  for (let at = 0; at < a.length; at++) {
    if (!flat[at]) continue;
    result.pixels++;
    if (a[at] === b[at]) continue;
    for (let c = 0; c < 4; c++) result.largest = Math.max(result.largest, Math.abs(reference.data[at * 4 + c] - candidate.data[at * 4 + c]));
  }
  return result;
}

/** The same box, but at least as large as the window of SSIM, and inside the picture. */
function grown({ x, y, width, height }, picture) {
  const [w, h] = [Math.max(width, WINDOW), Math.max(height, WINDOW)];
  const start = (from, size, larger, end) => Math.max(0, Math.min(from - Math.floor((larger - size) / 2), end - larger));
  return { x: start(x, width, w, picture.width), y: start(y, height, h, picture.height), width: w, height: h };
}

/**
 * SSIM hardly notices the outermost pixels, because they are only ever at the rim of its window. So for text near the edge
 * the outermost pixels are repeated outwards, and the window goes over each pixel of the box itself. 1 for all other text.
 */
function edgeSsim(reference, candidate, { x, y, width, height }) {
  const rim = (WINDOW - 1) / 2;
  if (x >= rim && y >= rim && x + width + rim <= reference.width && y + height + rim <= reference.height) return 1;
  const larger = { x: 0, y: 0, width: width + 2 * rim, height: height + 2 * rim };
  const within = (value, end) => Math.max(0, Math.min(value, end - 1));
  const cut = (picture) => {
    const data = Buffer.alloc(larger.width * larger.height * 4);
    for (let row = 0; row < larger.height; row++) for (let column = 0; column < larger.width; column++) {
      const from = (within(y - rim + row, picture.height) * picture.width + within(x - rim + column, picture.width)) * 4;
      picture.data.copy(data, (row * larger.width + column) * 4, from, from + 4);
    }
    return { width: larger.width, height: larger.height, data };
  };
  return compareBox(cut(reference), cut(candidate), larger).ssim;
}

/** Compares places that have one colour in the reference, up to the edge of the picture. Returns what is wrong in ours. */
function comparePlain(reference, candidate, places) {
  return places.flatMap(({ x: left, y: top, width, height }) => {
    const first = (top * reference.width + left) * 4;
    let largest = 0;
    for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) for (let c = 0; c < 4; c++) {
      const at = (y * reference.width + x) * 4 + c;
      if (reference.data[at] !== reference.data[first + c]) throw new Error(`the reference has more than one colour in the plain place at ${left},${top}`);
      largest = Math.max(largest, Math.abs(reference.data[at] - candidate.data[at]));
    }
    return largest > LINES.flat ? [`plain place at ${left},${top}: differs by ${largest}, more than ${LINES.flat}`] : [];
  });
}

/**
 * Judges one frame. `boxes` are the places of its lines of text, and `plain` those of text that shows nothing in the
 * reference: [{ x, y, width, height }].
 */
export function judgeFrame(reference, candidate, boxes = [], plain = []) {
  const limits = { ssim: LINES.ssim, ...(boxes.length > 0 && { boxSsim: LINES.textSsim }) };
  const named = Object.fromEntries(boxes.map((box, i) => [`text ${i + 1} at ${box.x},${box.y}`, grown(box, reference)]));
  const { failures, frame, boxes: text } = compare(reference, candidate, { boxes: named, limits });
  if (!frame) return { failures };
  const flat = compareFlat(reference, candidate);
  if (flat.largest > LINES.flat) failures.push(`frame: flat areas differ by ${flat.largest}, more than ${LINES.flat}`);
  const edges = boxes.map((box) => edgeSsim(reference, candidate, box));
  for (const [i, name] of Object.keys(named).entries()) {
    if (edges[i] < LINES.textSsim && text[name].ssim >= LINES.textSsim) failures.push(`${name}: SSIM ${score(edges[i])} up to the edge is below ${LINES.textSsim}`);
  }
  failures.push(...comparePlain(reference, candidate, plain));
  return {
    failures,
    ssim: frame.ssim,
    maxDifference: frame.maxDifference,
    flat,
    text: Object.values(text).map((box, i) => Math.min(box.ssim, edges[i])),
    emptyText: Object.entries(text).flatMap(([name, box]) => (box.referenceFlat ? [name] : [])),
  };
}

/** The files of a folder by the number of their frame. `pattern` has the number in its first group. */
function frameFiles(dir, pattern) {
  const files = new Map();
  for (const name of readdirSync(dir).sort()) {
    const number = Number(name.match(pattern)?.[1] ?? Number.NaN);
    if (Number.isNaN(number)) throw new Error(`${name} is not the name of a frame`);
    if (files.has(number)) throw new Error(`frame ${number} is there twice, as ${files.get(number)} and ${name}`);
    files.set(number, name);
  }
  return files;
}
const REFERENCE_NAME = /^(?:frame-)?(\d+)\.png$/;
const OUR_NAME = /^(\d{6,})\.png$/;

/** Reads a report as docs/contracts/diagnostics.md describes it. */
function readReport(path) {
  const report = JSON.parse(readFileSync(path, "utf8"));
  if (report?.version !== 0 || !Array.isArray(report.diagnostics)) throw new Error("not a report of version 0");
  for (const { code, severity, first_frame: first, frames } of report.diagnostics) {
    if (!/^BV[1-9]\d{3}$/.test(code)) throw new Error(`unknown code ${JSON.stringify(code)}`);
    if (severity !== "error" && severity !== "warning") throw new Error(`unknown severity ${JSON.stringify(severity)}`);
    // Both keys are optional. The number of frames never comes without the first one.
    if ((first !== undefined && !isCount(first, 0)) || (frames !== undefined && (first === undefined || !isCount(frames, 1)))) {
      throw new Error(`${code} has wrong frames: first ${first}, number ${frames}`);
    }
  }
  return report.diagnostics;
}

/**
 * How one render ended: { stopped } with its error codes, { failure }, { wrongCall }, or { warnings } when
 * it has frames to compare. The exit codes are 0 for complete, 1 for a problem and 2 for wrong arguments.
 */
export function outcome({ exitCode, report, frames }) {
  if (exitCode === 2) return { wrongCall: "the render command was called with wrong arguments (exit code 2)" };
  if (exitCode !== 0 && exitCode !== 1) return { failure: `the render crashed (exit code ${exitCode})` };
  let diagnostics;
  try {
    diagnostics = readReport(report);
  } catch (error) {
    return { failure: `the report cannot be read: ${error.message}` };
  }
  const codes = [...new Set(diagnostics.filter((d) => d.severity === "error").map((d) => d.code))].sort();
  const internal = codes.filter((code) => code.startsWith("BV9"));
  if (internal.length > 0) return { failure: `internal error ${internal.join(", ")}` };
  if (exitCode === 1) {
    if (codes.length === 0) return { failure: "exit code 1 without a named error" };
    if (existsSync(frames) && readdirSync(frames).length > 0) return { failure: `stopped with ${codes.join(", ")}, but left files behind` };
    return { stopped: codes };
  }
  if (codes.length > 0) return { failure: `exit code 0, but the report has the error ${codes.join(", ")}` };
  const all = diagnostics.map(({ code, feature, message, source, fix, first_frame, frames: count }) => [code, feature, message, source, fix, first_frame, count]);
  return { said: JSON.stringify(all), warnings: diagnostics.map(({ code, feature, first_frame: first, frames }) => ({ code, feature, firstFrame: first ?? null, frames: frames ?? null })) };
}

const isCount = (value, least) => Number.isInteger(value) && value >= least;
function checkKeys(object, keys, what) {
  for (const key of Object.keys(object)) if (!keys.includes(key)) throw new Error(`unknown key "${key}" in ${what}`);
  for (const key of keys) if (object[key] === undefined) throw new Error(`"${key}" is missing in ${what}`);
}
function checkProject(project) {
  checkKeys(project, ["name", "width", "height", "frames", "reference", "runs"], "the project");
  for (const key of ["width", "height", "frames"]) if (!isCount(project[key], 1)) throw new Error(`"${key}" must be a whole number from 1`);
  if (!Array.isArray(project.runs)) throw new Error('"runs" must be a list');
  for (const run of project.runs) checkKeys(run, ["workers", "frames", "exitCode", "report"], "a run");
  const workers = project.runs.map((run) => run.workers);
  if (workers.length !== WORKERS.length || workers.some((n, i) => n !== WORKERS[i])) throw new Error(`the runs must have ${WORKERS.join(", ")} workers, not ${JSON.stringify(workers)}`);
  checkPlaces(project);
}

/** Where a path leads after all links. The last parts need not exist. */
function real(path) {
  try {
    return realpathSync.native(path);
  } catch {
    return dirname(path) === path ? path : join(real(dirname(path)), basename(path));
  }
}
/** Every render needs a folder and a report of its own, and none of them may be the reference. */
function checkPlaces({ reference, runs }) {
  const isIn = (path, folder) => path === folder || path.startsWith(folder + sep);
  const folders = [{ what: "the reference", path: real(reference) }, ...runs.map((run) => ({ what: `the frames with ${run.workers} workers`, path: real(run.frames) }))];
  for (const [i, a] of folders.entries()) for (const b of folders.slice(0, i)) {
    if (isIn(a.path, b.path) || isIn(b.path, a.path)) throw new Error(`${a.what} and ${b.what} are in one folder`);
  }
  const reports = runs.map((run) => real(run.report));
  if (new Set(reports).size !== reports.length) throw new Error("two runs have the same report");
  if (reports.some((path) => isIn(path, folders[0].path))) throw new Error("a report is in the folder of the reference");
}
/** Links between files are not seen in the paths of their folders. */
function checkFiles(files) {
  const seen = new Set();
  for (const file of files) {
    const { dev, ino } = statSync(file, { bigint: true });
    if (seen.has(`${dev}:${ino}`)) throw new Error(`${basename(file)} is one file for two pictures or reports`);
    seen.add(`${dev}:${ino}`);
  }
}

/** Browsers draw text differently on other systems, so a right render could fail there. */
function checkSystem(reference) {
  const { platform, arch } = JSON.parse(readFileSync(join(reference, "environment.json"), "utf8"));
  if (platform !== "linux" || arch !== "x64") throw new Error(`the reference was made on ${platform} ${arch}, and only linux x64 counts`);
}

/**
 * Reads what capture-project.mjs wrote about the text of its frames. Each frame has the hash of its picture,
 * the number of its visible characters, its lines, and the pixels that change when the text is transparent (`ink`) and are
 * in no box (`loose`). `uncleared` counts what could not be made transparent. The boxes must hold all characters and
 * pixels, and none may be much larger than the characters in it: a large box hides a shift. `plain` has the places where
 * text could show and does not.
 */
function readText({ reference, width, height, frames: count }) {
  const text = JSON.parse(readFileSync(join(reference, "text.json"), "utf8"));
  checkKeys(text, ["version", "source", "width", "height", "frames"], "the text of the reference");
  if (text.version !== 0) throw new Error("the text of the reference is not of version 0");
  if (typeof text.source !== "string" || text.source.trim() === "") throw new Error("the text of the reference does not say where it comes from");
  if (text.width !== width || text.height !== height) throw new Error(`the text is for ${text.width}x${text.height}, not ${width}x${height}`);
  if (!Array.isArray(text.frames) || text.frames.length !== count) throw new Error(`the text is for ${text.frames?.length} frames, not ${count}`);
  for (const [n, frame] of text.frames.entries()) {
    checkKeys(frame, ["sha256", "again", "characters", "uncleared", "ink", "loose", "lines", "plain"], `the text of frame ${n}`);
    if (!isCount(frame.characters, 0) || !isCount(frame.ink, 0) || !isCount(frame.loose, 0) || !isCount(frame.uncleared, 0) || !Array.isArray(frame.lines) || !Array.isArray(frame.plain)) throw new Error(`the text of frame ${n} has a wrong entry`);
    const isInside = (box) => isCount(box.x, 0) && isCount(box.y, 0) && box.x + box.width <= width && box.y + box.height <= height;
    for (const box of frame.plain) {
      checkKeys(box, ["x", "y", "width", "height"], `a plain place of frame ${n}`);
      if (!isCount(box.width, 1) || !isCount(box.height, 1) || !isInside(box)) throw new Error(`frame ${n} has a plain place that is empty or outside the ${width}x${height} picture`);
    }
    for (const line of frame.lines) {
      checkKeys(line, ["characters", "width", "height", "box"], `a line of frame ${n}`);
      checkKeys(line.box, ["x", "y", "width", "height"], `a text box of frame ${n}`);
      const { box } = line;
      if (!isCount(line.characters, 1) || !(line.width > 0) || !(line.height > 0) || !isCount(box.width, 1) || !isCount(box.height, 1)) throw new Error(`frame ${n} has an empty text box`);
      if (!isInside(box)) throw new Error(`frame ${n} has a text box outside the ${width}x${height} picture`);
      // Whole pixels add up to 2, and parts of a line may stand a little higher than others.
      if (box.width > line.width * 1.1 + 4 || box.height > line.height * 1.5 + 4) {
        throw new Error(`frame ${n} has a text box of ${box.width}x${box.height} for characters that take ${Math.ceil(line.width)}x${Math.ceil(line.height)}`);
      }
    }
    const inLines = frame.lines.reduce((sum, line) => sum + line.characters, 0);
    if (frame.uncleared > 0) throw new Error(`frame ${n} has text that stays visible when all text is made transparent, so nothing proves where it is`);
    if (frame.loose > 0) throw new Error(`frame ${n} has ${frame.loose} pixels that change with the text outside of every text box`);
    if (inLines !== frame.characters) throw new Error(`frame ${n} shows ${frame.characters} characters, but its text boxes have ${inLines}`);
  }
  if (text.frames.some((f) => f.characters > 0) && text.frames.every((f) => f.ink === 0)) throw new Error("the reference looks the same without its text, so nothing proves where it is");
  const unsure = text.frames.flatMap((frame, n) => (frame.sha256 === frame.again ? [] : [n]));
  if (unsure.length > 0) throw new Error(`the two renders of the reference differ in frame ${numbers(unsure)}`);
  return text;
}

/**
 * Judges a project. The verdict is "passed", "failed", "stopped" (every render ended with the same named
 * errors) or "not compared" (no valid reference, nothing to judge, or wrong settings). Only "passed" is a pass.
 */
export async function judgeProject(project, { jobs = availableParallelism(), diff } = {}) {
  const end = (verdict, failures, more = {}) => ({ name: project.name, verdict, failures, ...more });
  try {
    checkProject(project);
    checkSystem(project.reference);
    const pictures = join(project.reference, "frames");
    const reference = frameFiles(pictures, REFERENCE_NAME);
    const all = [...Array(project.frames).keys()];
    const gone = all.filter((n) => !reference.has(n));
    if (gone.length > 0) throw new Error(`the reference has no frame ${numbers(gone)}`);
    if (reference.size !== project.frames) throw new Error(`the reference has ${reference.size} frames, not ${project.frames}`);
    const text = readText(project);

    const ends = project.runs.map(outcome);
    const wrongCall = ends.find((e) => e.wrongCall);
    if (wrongCall) throw new Error(wrongCall.wrongCall);
    const failures = ends.flatMap((e, i) => (e.failure ? [`with ${project.runs[i].workers} workers: ${e.failure}`] : []));
    if (failures.length > 0) return end("failed", failures);
    const kinds = new Set(ends.map((e) => (e.stopped ? `stopped with ${e.stopped.join(", ")}` : "complete")));
    if (kinds.size > 1) return end("failed", [`the number of workers changes how the render ends: ${ends.map((e, i) => `${WORKERS[i]}: ${e.stopped?.join(", ") ?? "complete"}`).join("; ")}`]);
    if (ends[0].stopped) return end("stopped", [], { codes: ends[0].stopped });
    const [{ warnings }] = ends;
    if (new Set(ends.map((e) => e.said)).size > 1) failures.push("the number of workers changes the warnings");

    const ours = [];
    for (const run of project.runs) {
      try {
        ours.push(frameFiles(run.frames, OUR_NAME));
      } catch (error) {
        return end("failed", [...failures, `with ${run.workers} workers: ${error.message}`], { warnings });
      }
    }
    for (const [i, files] of ours.entries()) {
      const missing = all.filter((n) => !files.has(n));
      const extra = [...files.keys()].filter((n) => !reference.has(n)).sort((a, b) => a - b);
      if (missing.length > 0) failures.push(`with ${WORKERS[i]} workers: frame ${numbers(missing)} missing`);
      if (extra.length > 0) failures.push(`with ${WORKERS[i]} workers: frame ${numbers(extra)} not in the reference`);
    }

    checkFiles([
      ...[...reference.values()].map((file) => join(pictures, file)),
      ...ours.flatMap((files, i) => [...files.values()].map((file) => join(project.runs[i].frames, file))),
      ...project.runs.map((run) => run.report),
    ]);

    const pairs = all.filter((n) => ours.some((files) => files.has(n))).map((n) => ({
      frame: n,
      reference: join(pictures, reference.get(n)),
      sha256: text.frames[n].sha256,
      ours: ours.flatMap((files, i) => (files.has(n) ? [{ workers: WORKERS[i], path: join(project.runs[i].frames, files.get(n)) }] : [])),
      boxes: text.frames[n].lines.map((line) => line.box),
      plain: text.frames[n].plain,
    }));
    const frames = await judgePairs(pairs, { width: project.width, height: project.height, diff }, jobs);
    const broken = frames.find((f) => f.broken);
    if (broken) throw new Error(`frame ${broken.frame}: ${broken.broken}`);
    for (const f of frames) for (const failure of f.failures) failures.push(`frame ${f.frame}: ${failure.replace(/^frame: /, "")}`);

    // A line that nothing was measured against proves nothing.
    const compared = frames.filter((f) => f.flat);
    const sum = (value) => compared.reduce((total, f) => total + value(f), 0);
    const summary = {
      warnings,
      textFrom: text.source,
      characters: text.frames.reduce((total, f) => total + f.characters, 0),
      textBoxes: sum((f) => f.text.length),
      flatPixels: sum((f) => f.flat.pixels),
      frames,
    };
    const empty = compared.find((f) => f.emptyText.length > 0);
    if (empty) return end("not compared", [`frame ${empty.frame}: the reference shows nothing in ${empty.emptyText.join(", ")}`], summary);
    if (failures.length === 0 && summary.flatPixels === 0) return end("not compared", ["the reference has no flat area"], summary);
    return end(failures.length > 0 ? "failed" : "passed", failures, summary);
  } catch (error) {
    return end("not compared", [error.message]);
  }
}

/**
 * Judges one project after the other and shows each result. An unexpected error in one ends neither the others nor the report:
 * that project is "not compared". Only a failure that was found already stays one.
 */
export async function judgeAll(projects, judge, show) {
  const results = [];
  const unexpected = (error) => `unexpected error: ${error?.message ?? error}`;
  for (const project of projects) {
    let result;
    try {
      result = await judge(project);
    } catch (error) {
      result = { name: project.name, verdict: "not compared", failures: [unexpected(error)] };
    }
    try {
      show(result);
    } catch (error) {
      const verdict = result.verdict === "failed" ? "failed" : "not compared";
      result = { ...result, verdict, failures: [...result.failures, unexpected(error)] };
      console.log(`${verdict.toUpperCase()}  ${project.name}\n  ${unexpected(error)}`);
    }
    results.push(result);
  }
  return results;
}

const numbers = (list) => (list.length > 8 ? `${list.slice(0, 8).join(", ")} and ${list.length - 8} more` : list.join(", "));

/** Judges the frames in several threads. The result does not depend on their number. */
async function judgePairs(pairs, settings, jobs) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, pairs.length) }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { judge: settings } });
    const give = () => worker.postMessage(pairs[next++] ?? null);
    worker.on("message", (result) => {
      results.push(result);
      give();
    });
    worker.on("error", reject);
    worker.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`a thread ended with ${code}`))));
    give();
  })));
  if (results.length !== pairs.length) throw new Error(`judged ${results.length} of ${pairs.length} frames`);
  return results.sort((a, b) => a.frame - b.frame);
}

function judgeFiles({ frame, reference: path, sha256: hash, ours, boxes, plain }, { width, height, diff }) {
  let reference;
  try {
    const bytes = readFileSync(path);
    if (sha256(bytes) !== hash) return { frame, broken: "the picture of the reference is not the one that its text was read from" };
    reference = decode(bytes);
  } catch (error) {
    return { frame, broken: `cannot read the reference: ${error.message}` };
  }
  if (reference.width !== width || reference.height !== height) {
    return { frame, broken: `the reference is ${reference.width}x${reference.height}, not ${width}x${height}` };
  }
  const pictures = [];
  for (const { workers, path: file } of ours) {
    try {
      const bytes = readFileSync(file);
      // The same bytes are the same picture. Others may still have the same pixels.
      const same = pictures.find((p) => p.bytes.equals(bytes));
      pictures.push({ workers, bytes, picture: same?.picture ?? decode(bytes) });
    } catch (error) {
      return { frame, failures: [`cannot be read with ${workers} workers: ${error.message}`] };
    }
  }
  const [first, ...others] = pictures;
  const isSame = ({ picture: a }) => a === first.picture || (a.width === first.picture.width && a.height === first.picture.height && a.data.equals(first.picture.data));
  const changed = others.filter((other) => !isSame(other)).map((other) => other.workers);
  try {
    const result = judgeFrame(reference, first.picture, boxes, plain);
    if (diff && result.failures.length > 0 && result.flat) save(join(diff, `${frame}.png`), encode(diffImage(reference, first.picture)));
    if (changed.length > 0) result.failures.push(`other pixels with ${changed.join(" and ")} workers than with ${first.workers}`);
    return { frame, ...result };
  } catch (error) {
    return { frame, broken: error.message };
  }
}

if (!isMainThread && workerData?.judge) {
  parentPort.on("message", (pair) => (pair ? parentPort.postMessage(judgeFiles(pair, workerData.judge)) : parentPort.close()));
}
