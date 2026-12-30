// Judges the frames of whole projects against reference frames, with the pass lines of the project.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { compare, decode, diffImage, encode } from "./compare.mjs";
import { save } from "./files.mjs";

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
 * Compares flat areas. `inReference` counts the flat pixels of the reference, `inBoth` those that are flat in
 * both pictures, and `largest` is the largest channel difference among the latter.
 */
export function compareFlat(reference, candidate) {
  const { width, height } = reference;
  const [a, b] = [pixels(reference), pixels(candidate)];
  const [flatA, flatB] = [flatMap(a, width, height), flatMap(b, width, height)];
  const result = { largest: 0, inReference: 0, inBoth: 0 };
  for (let at = 0; at < a.length; at++) {
    if (!flatA[at]) continue;
    result.inReference++;
    if (!flatB[at]) continue;
    result.inBoth++;
    if (a[at] === b[at]) continue;
    for (let c = 0; c < 4; c++) result.largest = Math.max(result.largest, Math.abs(reference.data[at * 4 + c] - candidate.data[at * 4 + c]));
  }
  return result;
}

/** Judges one frame. `boxes` are the places of its lines of text: [{ x, y, width, height }]. */
export function judgeFrame(reference, candidate, boxes = []) {
  const limits = { ssim: LINES.ssim, ...(boxes.length > 0 && { boxSsim: LINES.textSsim }) };
  const named = Object.fromEntries(boxes.map((box) => [`text at ${box.x},${box.y}`, box]));
  if (Object.keys(named).length !== boxes.length) throw new Error("two text boxes start at one place");
  const { failures, frame, boxes: text } = compare(reference, candidate, { boxes: named, limits });
  if (!frame) return { failures };
  const flat = compareFlat(reference, candidate);
  if (flat.largest > LINES.flat) failures.push(`frame: flat areas differ by ${flat.largest}, more than ${LINES.flat}`);
  return {
    failures,
    ssim: frame.ssim,
    maxDifference: frame.maxDifference,
    flat,
    text: Object.values(text).map((box) => box.ssim),
    visibleText: Object.values(text).filter((box) => !box.referenceFlat).length,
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
  return { warnings: diagnostics.map(({ code, feature, first_frame: first, frames }) => ({ code, feature, firstFrame: first ?? null, frames: frames ?? null })) };
}

const isCount = (value, least) => Number.isInteger(value) && value >= least;
function checkKeys(object, keys, what) {
  for (const key of Object.keys(object)) if (!keys.includes(key)) throw new Error(`unknown key "${key}" in ${what}`);
  for (const key of keys) if (object[key] === undefined) throw new Error(`"${key}" is missing in ${what}`);
}
function checkProject(project) {
  checkKeys(project, ["name", "width", "height", "frames", "reference", "text", "runs"], "the project");
  for (const key of ["width", "height", "frames"]) if (!isCount(project[key], 1)) throw new Error(`"${key}" must be a whole number from 1`);
  if (!Array.isArray(project.runs)) throw new Error('"runs" must be a list');
  for (const run of project.runs) checkKeys(run, ["workers", "frames", "exitCode", "report"], "a run");
  const workers = project.runs.map((run) => run.workers);
  if (workers.join() !== WORKERS.join()) throw new Error(`the runs must have ${WORKERS.join(", ")} workers, not ${workers.join(", ")}`);
}

/** Reads where the text of each frame is: { source, frames: [{ characters, boxes }] }, one entry per frame. */
function readText(path, count) {
  const text = JSON.parse(readFileSync(path, "utf8"));
  checkKeys(text, ["source", "frames"], "the text boxes");
  if (typeof text.source !== "string" || text.source.trim() === "") throw new Error("the text boxes do not say where they come from");
  if (!Array.isArray(text.frames) || text.frames.length !== count) throw new Error(`the text boxes are for ${text.frames?.length} frames, not ${count}`);
  for (const frame of text.frames) {
    checkKeys(frame, ["characters", "boxes"], "the text boxes");
    if (!isCount(frame.characters, 0) || !Array.isArray(frame.boxes)) throw new Error("the text boxes have a wrong entry");
    if (frame.characters === 0 && frame.boxes.length > 0) throw new Error("there is a text box in a frame without text");
  }
  if (text.frames.some((f) => f.characters > 0) && text.frames.every((f) => f.boxes.length === 0)) throw new Error("the project has text, but there is no text box");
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
    const reference = frameFiles(project.reference, REFERENCE_NAME);
    const all = [...Array(project.frames).keys()];
    const gone = all.filter((n) => !reference.has(n));
    if (gone.length > 0) throw new Error(`the reference has no frame ${numbers(gone)}`);
    if (reference.size !== project.frames) throw new Error(`the reference has ${reference.size} frames, not ${project.frames}`);
    const text = readText(project.text, project.frames);

    const ends = project.runs.map(outcome);
    const wrongCall = ends.find((e) => e.wrongCall);
    if (wrongCall) throw new Error(wrongCall.wrongCall);
    const failures = ends.flatMap((e, i) => (e.failure ? [`with ${project.runs[i].workers} workers: ${e.failure}`] : []));
    if (failures.length > 0) return end("failed", failures);
    const kinds = new Set(ends.map((e) => (e.stopped ? `stopped with ${e.stopped.join(", ")}` : "complete")));
    if (kinds.size > 1) return end("failed", [`the number of workers changes how the render ends: ${ends.map((e, i) => `${WORKERS[i]}: ${e.stopped?.join(", ") ?? "complete"}`).join("; ")}`]);
    if (ends[0].stopped) return end("stopped", [], { codes: ends[0].stopped });
    const [{ warnings }] = ends;
    if (new Set(ends.map((e) => JSON.stringify(e.warnings))).size > 1) failures.push("the number of workers changes the warnings");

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

    const pairs = all.filter((n) => ours.some((files) => files.has(n))).map((n) => ({
      frame: n,
      reference: join(project.reference, reference.get(n)),
      ours: ours.flatMap((files, i) => (files.has(n) ? [{ workers: WORKERS[i], path: join(project.runs[i].frames, files.get(n)) }] : [])),
      boxes: text.frames[n].boxes,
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
      flatPixels: sum((f) => f.flat.inBoth),
      frames,
    };
    if (failures.length === 0) {
      if (sum((f) => f.flat.inReference) === 0) return end("not compared", ["the reference has no flat area"], summary);
      if (summary.characters > 0 && sum((f) => f.visibleText) === 0) return end("not compared", ["no text box shows anything in the reference"], summary);
      if (summary.flatPixels === 0) failures.push("no flat area of the reference is flat in ours");
    }
    return end(failures.length > 0 ? "failed" : "passed", failures, summary);
  } catch (error) {
    return end("not compared", [error.message]);
  }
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

function judgeFiles({ frame, reference: path, ours, boxes }, { width, height, diff }) {
  let reference;
  try {
    reference = decode(readFileSync(path));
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
    const result = judgeFrame(reference, first.picture, boxes);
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
