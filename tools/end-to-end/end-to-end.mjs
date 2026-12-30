// Runs the finished program on whole projects, as a user does.
//
//   node tools/end-to-end/end-to-end.mjs PROGRAM [--encoder ENCODE_FRAMES] [--update] [--only TEXT]
//
//  - The projects in fixtures/refusals say what is in their expected.json, each with a code and a fix. If an error is
//    among it, they stop: no folder appears, and frames that had the name stay as they were. If there are only warnings,
//    all frames are there.
//  - The title card stops with exactly the problems in its unsupported.json, or renders all of its frames if that
//    list is empty, without a warning. --update writes the list.
//  - Ctrl-C while frames are written leaves the older frames as they were, and a whole render replaces them. A name that is in use by something else than frames is refused.
//  - The name of a video that this system does not write, MP4 on Linux and WebM on a Mac, stops before any work, and so does a wrong argument.
//  - A small film in which every frame clearly moves becomes a video, WebM on Linux and MP4 on a Mac. It passes every line of check-video, also the
//    order of the pictures, but for one known miss of the encoder of a Mac, see docs/h264.md. Two films with a wrong order, one with a swapped and one with a doubled frame, do not pass.
//  - The title card becomes a video too. On a Mac it passes every line of check-video. On Linux it has the same bytes from 1 and from 4 workers. They are also the bytes that ENCODE_FRAMES, the
//    program of pkg/encode_frames, makes from the PNG frames in their order. It passes check-video but for the order, see docs/vp9.md:
//    hardly anything moves in some of its frames, and the encoder saves bits there. How many pictures that are is printed.
//  - A film with a sound that begins late becomes a video that is silent until then, and then has the samples of the file.
//  - A film with a flash and a click in the first, the middle and the last frame: the flashes are in exactly these pictures, each click begins at
//    most 1 sample beside its picture, both tracks are 3 s long, and 1, 4 and 8 workers give the same bytes, or on a Mac three files that are all right. ffmpeg decodes both.
//  - A film with trims, a loop, a volume that changes and another speed has the samples that follow from its files, see tools/check-video.
//  - A loop whose trimAfter is behind the end of its file is an error (BV7003), and no video appears.
//  - Ctrl-C and --overwrite=false leave an older video as it was, the second one also if it appears during the render. All of this needs ffmpeg.
//
// --only runs just the parts with this text in their name.
//
// Exit code: 0 passed, 1 failed.
import { execFile, spawn } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { flatMisses, knownMiss, sumMisses } from "../check-video/flat-misses.mjs";
import { soundOf, soundProblems } from "../check-video/sound.mjs";

const root = resolve(import.meta.dirname, "../..");
const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { encoder: { type: "string" }, update: { type: "boolean", default: false }, only: { type: "string" } } });
if (positionals.length !== 1) {
  console.error("usage: node tools/end-to-end/end-to-end.mjs PROGRAM [--encoder ENCODE_FRAMES] [--update] [--only TEXT]");
  process.exit(1);
}
const program = resolve(positionals[0]);
const folder = mkdtempSync(join(tmpdir(), "end-to-end-"));
const FRAMES = 150;
/** The video that this system writes, and the one that it refuses. */
const [VIDEO, OTHER] = process.platform === "darwin" ? ["mp4", "webm"] : ["webm", "mp4"];
/** The line of check-video for flat colours. */
const FLAT_LINE = 4;
/** What the encoder of a Mac may miss of it in the film where every frame moves: the largest error, and the part of all flat pixels over the line. Measured: 6 and 0.00007%. */
const KNOWN = { error: 6, share: 0.000001 };
const UNSUPPORTED = join(root, "fixtures/title-card/unsupported.json");
let failed = false;
/** Known misses that were found. They are named at the end, also if everything else passed. */
const misses = [];
/** The names of all parts, and how many of them ran. */
const names = [];
let ran = 0;

/** Runs one part, unless --only names others. Its problems are printed, and fail the script at the end. */
async function part(name, work) {
  names.push(name);
  if (options.only !== undefined && !name.includes(options.only)) return;
  ran += 1;
  const start = performance.now();
  let problems;
  try {
    problems = await work();
  } catch (e) {
    problems = [e.message];
  }
  if (problems.length > 0) failed = true;
  console.log(`${problems.length > 0 ? "FAILED" : "ok"}: ${name} (${((performance.now() - start) / 1000).toFixed(1)} s)`);
  for (const problem of problems) console.log(`  ${problem}`);
}

function skipped(what, why) {
  const text = `${what} did NOT run: ${why}`;
  console.log(process.env.GITHUB_ACTIONS ? `::warning title=Part of the end-to-end check did not run::${text}` : `SKIPPED: ${text}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

/** Runs a program to its end. `status` is the exit code, or the signal that ended it. */
const run = (file, args) =>
  new Promise((done, fail) => {
    execFile(file, args, { cwd: root, maxBuffer: 1 << 26 }, (error, stdout, stderr) => {
      if (typeof error?.code === "string") fail(new Error(`${file} cannot be run: ${error.message}`));
      else done({ status: error ? (error.code ?? error.signal) : 0, stdout, stderr });
    });
  });

const render = (entry, composition, output, ...more) => run(program, ["render", resolve(root, "fixtures", entry), composition, output, ...more]);

/** The first frame of each problem in the text form. It is not printed for a problem that belongs to no frame. */
const firstFrames = (text) => {
  const frames = [];
  for (const line of text.split("\n")) {
    if (/^(\S.*: )?(error|warning)\[BV\d{4}\]/.test(line)) frames.push(0);
    const first = line.match(/^ {2}(?:in \d+ frames, first in|first in|in) frame (\d+)$/);
    if (first) frames[frames.length - 1] = Number(first[1]);
  }
  return frames;
};

/** The problems of one project, from its two renders. Both have to name the same first frames. */
function problemsOf(asText, asJson) {
  const frames = firstFrames(asText.stderr);
  const { diagnostics } = JSON.parse(asJson.stdout);
  if (frames.length !== diagnostics.length) throw new Error(`the text form has ${frames.length} problems, --json has ${diagnostics.length}`);
  const inJson = diagnostics.map((d) => d.first_frame ?? 0);
  if (!isDeepStrictEqual(frames, inJson)) throw new Error(`the first frames are ${frames} in the text form and ${inJson} with --json`);
  return diagnostics.map((d, i) => ({ code: d.code, feature: d.feature, firstFrame: frames[i], file: d.source?.file, line: d.source?.line }));
}

async function refusal(project) {
  const { composition, unsupported } = JSON.parse(readFileSync(join(root, "fixtures/refusals", project, "expected.json"), "utf8"));
  const entry = `refusals/${project}/src/index.ts`;
  const problems = [];

  const [empty, used] = [join(folder, project, "empty"), join(folder, project, "used")];
  for (const path of [empty, used]) mkdirSync(path, { recursive: true });
  mkdirSync(join(used, "out"));
  writeFileSync(join(used, "out/000000.png"), "a frame from before");
  const [asText, asJson] = await Promise.all([render(entry, composition, `${join(empty, "out")}/`), render(entry, composition, `${join(used, "out")}/`, "--json")]);
  const stops = unsupported.some(({ severity }) => severity !== "warning");
  if (asText.status !== (stops ? 1 : 0)) problems.push(`the exit code is ${asText.status}`);
  if (!stops) {
    const [drawn, replaced] = [empty, used].map((path) => readdirSync(join(path, "out")).map((name) => readFileSync(join(path, "out", name))));
    if (drawn.length !== 60 || !isDeepStrictEqual(drawn, replaced)) problems.push(`there are ${drawn.length} and ${replaced.length} frames, not twice the same 60`);
  } else if (readdirSync(empty).length > 0) problems.push(`these files appeared: ${readdirSync(empty).join(", ")}`);

  if (asJson.status !== asText.status) problems.push(`with --json the exit code is ${asJson.status}`);
  if (stops && !isDeepStrictEqual([readdirSync(used), readdirSync(join(used, "out"))], [["out"], ["000000.png"]])) problems.push(`beside the frames from before there is now: ${readdirSync(used, { recursive: true }).join(", ")}`);
  else if (stops && readFileSync(join(used, "out/000000.png"), "utf8") !== "a frame from before") problems.push("the frame from before was changed");

  const { diagnostics } = JSON.parse(asJson.stdout);
  const found = problemsOf(asText, asJson).map(({ code, ...rest }) => rest);
  const wanted = unsupported.map(({ text, severity, ...rest }) => rest);
  if (!isDeepStrictEqual(found, wanted)) problems.push(`found ${JSON.stringify(found)}`, `wanted ${JSON.stringify(wanted)}`);
  for (const [i, d] of diagnostics.entries()) if (!/^BV\d{4}$/.test(d.code) || d.severity !== (unsupported[i]?.severity ?? "error") || d.fix === "") problems.push(`${d.feature} has no code or no fix, or is ${d.severity}`);
  return problems;
}

/** What keeps the title card from being rendered must be in the repository, so that a change to it is seen. */
async function titleCard() {
  const pictures = join(folder, "title-card");
  const [asText, asJson] = await Promise.all([render("title-card/src/index.ts", "TitleCard", `${pictures}/`), render("title-card/src/index.ts", "TitleCard", `${pictures}-json/`, "--json")]);
  if (asText.status !== asJson.status) return [`the exit code is ${asText.status}, but ${asJson.status} with --json`];
  // JSON leaves out a missing file or line.
  const found = asText.status === 0 ? [] : JSON.parse(JSON.stringify(problemsOf(asText, asJson)));
  if (asText.status !== 0 && found.length === 0) return [`the render ended with ${asText.status} and named no problem`];
  if (options.update) writeFileSync(UNSUPPORTED, `[${found.map((p) => `\n  ${JSON.stringify(p)}`).join(",")}${found.length > 0 ? "\n" : ""}]\n`);
  const wanted = JSON.parse(readFileSync(UNSUPPORTED, "utf8"));
  if (!isDeepStrictEqual(found, wanted)) return ["fixtures/title-card/unsupported.json has other problems than the render", ...found.map((p) => `found ${JSON.stringify(p)}`), ...wanted.map((p) => `wanted ${JSON.stringify(p)}`)];

  if (found.length > 0) {
    if (existsSync(pictures) || existsSync(`${pictures}-json`)) return ["frames appeared, although the title card cannot be rendered"];
    skipped("The title card", `${found.length} things in it are not supported yet: ${[...new Set(found.map((p) => p.feature))].join(", ")}.`);
    return [];
  }
  const { diagnostics } = JSON.parse(asJson.stdout);
  if (diagnostics.length > 0) return [`it renders, but with warnings: ${JSON.stringify(diagnostics)}`];
  for (const at of [pictures, `${pictures}-json`]) {
    const [names, wanted] = [readdirSync(at).sort(), Array.from({ length: FRAMES }, (_, n) => `${String(n).padStart(6, "0")}.png`)];
    if (!isDeepStrictEqual(names, wanted)) return [`${at} has ${names.length} files, not the ${FRAMES} frames`];
  }
  const different = readdirSync(pictures).filter((name) => !readFileSync(join(pictures, name)).equals(readFileSync(join(`${pictures}-json`, name))));
  return different.length > 0 ? [`two renders differ in ${different.length} frames: ${different.slice(0, 10).join(", ")}`] : [];
}

/** Renders a video. It has to be the only thing in its folder, and nothing may be reported. */
async function film(at, entry, composition, ...more) {
  const { status, stdout, stderr } = await render(entry, composition, join(at, `new/film.${VIDEO}`), "--json", ...more);
  if (status !== 0) throw new Error(`the exit code is ${status}, with this text: ${stdout}${stderr}`);
  if (JSON.parse(stdout).diagnostics.length > 0) throw new Error(`it renders, but with warnings: ${stdout}`);
  const names = readdirSync(at, { recursive: true }).sort();
  if (!isDeepStrictEqual(names, ["new", join("new", `film.${VIDEO}`)])) throw new Error(`there is not only the video: ${names.join(", ")}`);
  return join(at, `new/film.${VIDEO}`);
}

/** What check-video finds wrong with a video, and which pictures miss the line for the order. */
async function compare(frames, video) {
  const json = `${video}.json`;
  const { status, stdout, stderr } = await run(process.execPath, [join(root, "tools/check-video/check-video.mjs"), frames, video, "--format", VIDEO, "--rate", "30/1", "--json", json]);
  // It writes the file only after it has compared all pictures.
  if (!existsSync(json)) throw new Error(`check-video ended with ${status}: ${stdout}${stderr}`);
  const { passed, problems, results } = JSON.parse(readFileSync(json, "utf8"));
  if (passed !== (status === 0) || passed !== (problems.length === 0)) throw new Error(`check-video ended with ${status}, and its file says: ${problems.join("; ")}`);
  const wrongOrder = results.filter((r) => r.order !== null && !(r.order >= 1)).map((r) => r.name);
  const ofOrder = (text) => text.startsWith("the frame before or after is closer") || text.startsWith("about the order:");
  if (problems.some(ofOrder) !== wrongOrder.length > 0) throw new Error(`check-video says something else about the order than its pictures: ${problems.join("; ")}`);
  return { problems, others: problems.filter((text) => !ofOrder(text)), wrongOrder };
}

/** Makes a video from the PNG files with the encoder's own program, which gets them one after the other. */
async function encode(frames, video, width, height) {
  const reader = spawn("ffmpeg", ["-v", "error", "-i", join(frames, "%06d.png"), "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const encoder = spawn(resolve(options.encoder), [video, `${width}`, `${height}`, "30/1"], { stdio: [reader.stdout, "ignore", "inherit"] });
  // Only the encoder reads it.
  reader.stdout.destroy();
  const ends = [reader, encoder].map((child) => new Promise((done, fail) => child.on("error", fail).on("close", (code, signal) => done(code ?? signal))));
  const [read, encoded] = await Promise.all(ends);
  if (read !== 0 || encoded !== 0) throw new Error(`ffmpeg ended with ${read}, and the encoder with ${encoded}`);
}

/** The pixels of a video or of PNG files, all pictures one after the other. */
const pixels = (input, format) =>
  new Promise((done, fail) => {
    execFile("ffmpeg", ["-v", "error", "-i", input, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", format, "-"], { encoding: "buffer", maxBuffer: 1 << 28 }, (error, stdout) => (error ? fail(error) : done(stdout)));
  });

/** What is wrong with the flat colours of a video from the encoder of a Mac, beyond what is known. */
async function flatProblems(name, frames, video, width, height) {
  const [own, found] = [await pixels(join(frames, "%06d.png"), "rgba"), await pixels(video, "yuv420p")];
  const [ownSize, foundSize] = [width * height * 4, (width * height * 3) / 2];
  const count = own.length / ownSize;
  if (count === 0 || !Number.isInteger(count) || found.length !== foundSize * count) throw new Error(`ffmpeg decodes ${own.length} and ${found.length} bytes`);
  const each = Array.from({ length: count }, (_, i) => flatMisses(own.subarray(i * ownSize, (i + 1) * ownSize), found.subarray(i * foundSize, (i + 1) * foundSize), width, height, FLAT_LINE));
  const { problems, text } = knownMiss(sumMisses(each), FLAT_LINE, KNOWN);
  misses.push(`${name}: ${text}`);
  return problems;
}

/** The small film passes every line. On a Mac its flat colours may have the known miss. The same frames in a wrong order do not. */
async function order() {
  const at = join(folder, "moving");
  const entry = join(root, "tools/end-to-end/moving/index.ts");
  const frames = join(at, "frames");
  const { status, stderr } = await render(entry, "Moving", `${frames}/`);
  if (status !== 0) return [`the frames ended with ${status}: ${stderr}`];
  const right = await film(join(at, "right"), entry, "Moving");
  const found = (await compare(frames, right)).problems;
  const known = (problem) => VIDEO === "mp4" && problem.startsWith("a flat colour is off");
  const problems = found.filter((problem) => !known(problem));
  if (found.some(known)) problems.push(...(await flatProblems("the film where every frame moves", frames, right, 640, 360)));
  for (const [i, problem] of problems.entries()) problems[i] = `the right film: ${problem}`;

  if (options.encoder === undefined) {
    skipped("The two films with a wrong order", "--encoder is not given.");
    return problems;
  }
  const name = (n) => `${String(n).padStart(6, "0")}.png`;
  for (const [wrong, from] of [["swapped", { 20: 21, 21: 20 }], ["doubled", { 31: 30 }]]) {
    const files = join(at, wrong);
    mkdirSync(files);
    for (const file of readdirSync(frames)) copyFileSync(join(frames, name(from[Number.parseInt(file)] ?? Number.parseInt(file))), join(files, file));
    await encode(files, `${files}.${VIDEO}`, 640, 360);
    const { wrongOrder } = await compare(frames, `${files}.${VIDEO}`);
    const wanted = Object.keys(from).map((n) => name(Number(n)));
    if (!isDeepStrictEqual(wrongOrder, wanted)) problems.push(`the film with ${wrong} frames: the order is wrong in ${wanted.join(", ")}, but these were found: ${wrongOrder.join(", ") || "none"}`);
  }
  return problems;
}

/** The title card as a video, beside its frames, which are there from before. */
async function video() {
  const at = join(folder, "video");
  const [one, four] = [await film(join(at, "one"), "title-card/src/index.ts", "TitleCard", "--workers=1"), await film(join(at, "four"), "title-card/src/index.ts", "TitleCard", "--workers=4")];
  const problems = [];
  // The encoder of a Mac gives other bytes each time, so there both files are compared with the frames.
  if (VIDEO === "mp4") problems.push(...(await compare(join(folder, "title-card"), one)).problems.map((problem) => `with 1 worker: ${problem}`));
  else if (!readFileSync(one).equals(readFileSync(four))) problems.push("1 and 4 workers give files with different bytes");
  if (VIDEO === "mp4") skipped("The comparison of the title card's bytes", "the encoder of a Mac gives other bytes each time.");
  else if (options.encoder === undefined) skipped("The comparison of the title card's bytes", "--encoder is not given.");
  else {
    const own = join(at, "own.webm");
    await encode(join(folder, "title-card"), own, 1920, 1080);
    if (!readFileSync(own).equals(readFileSync(four))) problems.push("the encoder makes other bytes from the PNG frames in their order");
  }
  const { others, wrongOrder } = await compare(join(folder, "title-card"), four);
  problems.push(...others);
  if (VIDEO === "mp4") {
    if (wrongOrder.length > 0) problems.push(`the frame before or after is closer in ${wrongOrder.join(", ")}`);
    return problems;
  }
  console.log(`  missed, as docs/vp9.md says: ${wrongOrder.length} of ${FRAMES} pictures of the title card are closer to the frame before or after${wrongOrder.length > 0 ? `: ${wrongOrder.join(", ")}` : ""}`);
  return problems;
}

/**
 * The sound of a video. The film plays a file from frame 30 on: before that it has to be silent, and from there on it has to be
 * that file. An `Audio` of `remotion` plays a file with one channel 0.7071 as loud on each side, see docs/contracts/audio-timeline.md.
 */
async function withSound() {
  const video = await film(join(folder, "sound"), "refusals/late-audio/src/index.ts", "LateAudio");
  const decoder = spawn("ffmpeg", ["-v", "error", "-i", video, "-map", "0:a", "-f", "f32le", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const parts = [];
  for await (const part of decoder.stdout) parts.push(part);
  const bytes = Buffer.concat(parts);
  const heard = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  // The header of this file has 44 bytes. It has one channel with 48,000 samples a second, as many as the video.
  const file = readFileSync(join(root, "fixtures/refusals/late-audio/public/chime.wav")).subarray(44);
  const problems = [];
  if (heard.length !== 2 * 96000) problems.push(`it has ${heard.length / 2} samples on each side, not 96000`);
  for (const side of [0, 1]) {
    let [loudest, wanted, error] = [0, 0, 0];
    // The encoder works in blocks, so what begins at 1 s can be heard a little before.
    for (let i = 0; i < 48000 - (VIDEO === "mp4" ? SPREAD : 1000); i++) loudest = Math.max(loudest, Math.abs(heard[2 * i + side]));
    for (let i = 0; i < 48000; i++) {
      const want = (file.readInt16LE(2 * i) / 32768) * 0.7071;
      wanted += want ** 2;
      error += (heard[2 * (48000 + i) + side] - want) ** 2;
    }
    const below = 10 * Math.log10(wanted / error);
    console.log(`     side ${side}: the error of the sound is ${below.toFixed(1)} dB below it, and ${loudest.toFixed(6)} is the loudest before it begins`);
    if (loudest > 0.001) problems.push(`side ${side} is not silent before the sound begins: ${loudest}`);
    if (!(below > 20)) problems.push(`side ${side} is another sound than the file: its error is only ${below} dB below it`);
  }
  return problems;
}

/** By its first bytes. */
const isVideo = (path) => (VIDEO === "mp4" ? readFileSync(path).toString("latin1", 4, 8) === "ftyp" : readFileSync(path).subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])));

/** Left and right in turn, from -1 to 1. The files of this film have a header of 44 bytes. */
function samplesOf(name) {
  const file = readFileSync(join(root, "tools/end-to-end/sound/public", name)).subarray(44);
  return Float64Array.from({ length: file.length / 2 }, (_, i) => file.readInt16LE(i * 2) / 32768);
}

/** How far an encoder spreads a click, in samples: Opus works in blocks of 20 ms, and a block of AAC reaches over 2048. */
const SPREAD = VIDEO === "mp4" ? 2048 : 960;
const SOUND = join(root, "tools/end-to-end/sound/index.ts");
/** Samples in one frame, at 30 frames a second. */
const STEP = 1600;

/** Pictures and sound belong together at the start, in the middle and at the end. */
async function clicks() {
  const at = join(folder, "clicks");
  const videos = [];
  for (const workers of [1, 4, 8]) videos.push(await film(join(at, `${workers}`), SOUND, "Clicks", `--workers=${workers}`));
  const problems = [];
  const [one, four, eight] = videos.map((name) => readFileSync(name));
  // The encoder of a Mac gives other bytes each time, so there each file is checked.
  if (VIDEO === "mp4") for (const video of videos) problems.push(...(await clicksOf(video)).map((problem) => `${video.slice(at.length + 1)}: ${problem}`));
  else {
    if (!one.equals(four) || !one.equals(eight)) problems.push("1, 4 and 8 workers give files with different bytes");
    problems.push(...(await clicksOf(videos[0])));
  }
  return problems;
}

async function clicksOf(video) {
  const problems = [];
  const probe = await run("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "packet=pts_time:format=duration", "-of", "json", video]);
  const { packets, format } = JSON.parse(probe.stdout);
  const times = packets.map((p) => Number(p.pts_time)).sort((a, b) => a - b);
  // WebM has whole milliseconds.
  if (times.length !== 90 || times.some((t, i) => Math.abs(t - i / 30) > 0.001)) problems.push(`the pictures are not at their 90 times: ${times.join(", ")}`);
  if (Math.abs(Number(format.duration) - 3) > 0.001) problems.push(`the file is ${format.duration} s long, not 3`);
  const decoder = spawn("ffmpeg", ["-v", "error", "-i", video, "-map", "0:v", "-vf", "scale=1:1:flags=area", "-pix_fmt", "gray", "-f", "rawvideo", "-fps_mode", "passthrough", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const light = [];
  for await (const part of decoder.stdout) light.push(...part);
  const flashes = light.flatMap((y, n) => (y > 128 ? [n] : []));
  if (light.length !== 90 || !isDeepStrictEqual(flashes, [0, 45, 89])) problems.push(`of ${light.length} pictures these are bright: ${flashes.join(", ")}`);

  const heard = soundOf(video);
  const click = samplesOf("click.wav");
  if (heard.length !== 90 * STEP * 2) problems.push(`the sound has ${heard.length / 2} samples, not ${90 * STEP}`);
  const shifts = [0, 45, 89].map((frame) => {
    let [best, shift] = [0, undefined];
    for (let s = -960; s <= 960; s++) {
      let sum = 0;
      for (let i = 0; i < click.length; i++) sum += click[i] * (heard[(frame * STEP + s) * 2 + i] ?? 0);
      if (sum > best) [best, shift] = [sum, s];
    }
    return shift;
  });
  console.log(`     the clicks are ${shifts.join(", ")} samples beside their pictures`);
  if (!shifts.every((s) => Math.abs(s) <= 1)) problems.push("a click is more than 1 sample beside its picture");
  // An encoder works in blocks, so a click can be heard a little before and after.
  const quiet = (i) => [0, 45, 89].every((frame) => i < frame * STEP - SPREAD || i >= frame * STEP + 480 + SPREAD);
  let loudest = 0;
  for (let i = 0; i < heard.length / 2; i++) if (quiet(i)) loudest = Math.max(loudest, Math.abs(heard[i * 2]), Math.abs(heard[i * 2 + 1]));
  console.log(`     ${loudest.toFixed(6)} is the loudest sample away from the clicks`);
  if (loudest > 0.01) problems.push(`away from the clicks it is not silent: ${loudest}`);
  return problems;
}

/** The sounds of the second film, from their files alone. */
async function settings() {
  const video = await film(join(folder, "settings"), SOUND, "Settings", "--workers=4");
  const [music, wanted] = [samplesOf("music.wav"), new Float64Array(90 * STEP * 2)];
  /** `from`, `count` in frames of the film. `place` and `volume` get the samples since the start of the sound. */
  const play = (from, count, place, volume) => {
    for (let i = 0; i < count * STEP; i++) for (const side of [0, 1]) wanted[(from * STEP + i) * 2 + side] += music[place(i) * 2 + side] * volume(i);
  };
  play(0, 9, (i) => 4 * STEP + i, () => 0.5);
  play(20, 25, (i) => 3 * STEP + (i % (8 * STEP)), () => 0.4);
  play(40, 15, (i) => i, (i) => Math.floor(i / STEP) / 15);
  // At 1.5 times the speed the tone of 440 Hz is one of 660, and half a second takes a third.
  for (let i = 0; i < 16000; i++) for (const side of [0, 1]) wanted[(70 * STEP + i) * 2 + side] += 0.5 * Math.sin((2 * Math.PI * 660 * i) / 48000);
  return soundProblems(soundOf(video), wanted);
}

/** The mixer finds this error, and only when it has read the file. */
async function tooLong() {
  const at = join(folder, "too-long");
  mkdirSync(at);
  const { status, stdout } = await render(SOUND, "TooLong", join(at, `film.${VIDEO}`), "--json");
  const found = JSON.parse(stdout).diagnostics.map((d) => `${d.severity} ${d.code} ${d.feature}`);
  const problems = [];
  if (status !== 1 || !isDeepStrictEqual(found, ["error BV7003 <Audio trimAfter>"])) problems.push(`the exit code is ${status}, with ${found.join(", ")}`);
  if (readdirSync(at).length > 0) problems.push(`these files appeared: ${readdirSync(at).join(", ")}`);
  return problems;
}

/** An older file stays if the render may not replace it, and after Ctrl-C. A whole render replaces it. */
async function olderVideo() {
  const at = join(folder, "older");
  const film = join(at, `film.${VIDEO}`);
  mkdirSync(at);
  writeFileSync(film, "from before");
  const problems = [];
  const same = (when) => {
    if (!isDeepStrictEqual(readdirSync(at), [`film.${VIDEO}`]) || readFileSync(film, "utf8") !== "from before") problems.push(`${when} the older file did not stay as it was: ${readdirSync(at).join(", ")}`);
  };
  // The name is still free at the start, and taken as soon as the encoder has begun.
  const late = join(folder, "late");
  mkdirSync(late);
  const rendering = render("title-card/src/index.ts", "TitleCard", join(late, `film.${VIDEO}`), "--overwrite=false");
  let isOver = false;
  void rendering.then(() => (isOver = true), () => (isOver = true));
  while (!isOver && !readdirSync(late, { withFileTypes: true }).some((entry) => entry.isFile())) await new Promise((next) => setTimeout(next, 5));
  if (isOver) problems.push("the render was over before the encoder began");
  writeFileSync(join(late, `film.${VIDEO}`), "from another program");
  const beaten = await rendering;
  if (beaten.status !== 1 || !beaten.stderr.includes("BV6020") || !beaten.stderr.includes("something with this name exists")) problems.push(`for a name that is taken during the render the exit code is ${beaten.status}, with this text: ${beaten.stderr}`);
  if (!isDeepStrictEqual(readdirSync(late), [`film.${VIDEO}`]) || readFileSync(join(late, `film.${VIDEO}`), "utf8") !== "from another program") problems.push(`the file of another program did not stay as it was: ${readdirSync(late).join(", ")}`);
  const refused = await render("title-card/src/index.ts", "TitleCard", film, "--overwrite=false");
  if (refused.status !== 1 || !refused.stderr.includes("BV6020")) problems.push(`the exit code is ${refused.status}, with this text: ${refused.stderr}`);
  same("without the right to replace it");

  // The bundle's folder is there from the start. A file beside the older one means that the encoder has begun.
  const writes = () => readdirSync(at, { withFileTypes: true }).some((entry) => entry.isFile() && entry.name !== `film.${VIDEO}`);
  const { status, text } = await stoppedWhen(writes, film);
  if (status !== 130 || !text.includes("BV6021")) problems.push(`after Ctrl-C the exit code is ${status}, with this text: ${text}`);
  same("after Ctrl-C");

  const again = await render("title-card/src/index.ts", "TitleCard", film, "--frames=0-1");
  if (again.status !== 0 || !isDeepStrictEqual(readdirSync(at), [`film.${VIDEO}`]) || !isVideo(film)) problems.push(`a render over the older file ended with ${again.status}: ${again.stderr}`);
  return problems;
}

/** Renders the title card with one worker, and sends Ctrl-C as soon as `begun` says so. */
async function stoppedWhen(begun, output) {
  const child = spawn(program, ["render", join(root, "fixtures/title-card/src/index.ts"), "TitleCard", output, "--workers", "1"], { cwd: root, stdio: ["ignore", "ignore", "pipe"] });
  let text = "";
  child.stderr.on("data", (more) => (text += more));
  const ended = new Promise((done, fail) => child.on("error", fail).on("close", (code, signal) => done(code ?? signal)));
  let status;
  void ended.then((s) => (status = s), () => (status = "none"));
  while (status === undefined && !begun()) await new Promise((next) => setTimeout(next, 20));
  if (status !== undefined) throw new Error(`the render ended with ${status} before anything was stored: ${text}`);
  child.kill("SIGINT");
  return { status: await ended, text };
}

/** Sends Ctrl-C as soon as the first frames are stored. */
async function interrupted() {
  const at = join(folder, "interrupted");
  // One frame more than the new render has.
  const old = join(at, "frames", "000150.png");
  mkdirSync(join(at, "frames"), { recursive: true });
  writeFileSync(old, "from before");
  const stored = () => readdirSync(at).some((name) => name.endsWith(".part") && readdirSync(join(at, name)).length > 1);
  const { status, text } = await stoppedWhen(stored, `${join(at, "frames")}/`);
  const problems = [];
  if (status !== 130) problems.push(`the exit code is ${status}, not 130`);
  if (!text.includes("BV6021")) problems.push(`the text does not say that the user stopped it: ${text}`);
  if (!isDeepStrictEqual(readdirSync(at, { recursive: true }).sort(), ["frames", join("frames", "000150.png")]) || readFileSync(old, "utf8") !== "from before") problems.push(`the older frames did not stay as they were: ${readdirSync(at, { recursive: true }).join(", ")}`);
  const again = await render("title-card/src/index.ts", "TitleCard", `${join(at, "frames")}/`, "--frames=0-1");
  const now = readdirSync(at, { recursive: true }).sort();
  if (again.status !== 0 || !isDeepStrictEqual(now, ["frames", ...["000000.png", "000001.png"].map((name) => join("frames", name))])) problems.push(`after a render over older frames there is: ${now.join(", ")}, with exit code ${again.status}`);
  return problems;
}

async function inUse() {
  const at = join(folder, "in-use");
  const problems = [];
  for (const [name, file, ...more] of [["mine", "notes.txt"], ["frames", "000000.png", "--overwrite=false"]]) {
    mkdirSync(join(at, name), { recursive: true });
    writeFileSync(join(at, name, file), "from before");
    const { status, stderr } = await render("title-card/src/index.ts", "TitleCard", `${join(at, name)}/`, ...more);
    if (status !== 1 || !stderr.includes("BV6020")) problems.push(`${name}: the exit code is ${status}, with this text: ${stderr}`);
    if (!isDeepStrictEqual(readdirSync(join(at, name)), [file]) || readFileSync(join(at, name, file), "utf8") !== "from before") problems.push(`${name} was changed`);
  }
  if (!isDeepStrictEqual(readdirSync(at).sort(), ["frames", "mine"])) problems.push(`files appeared: ${readdirSync(at).join(", ")}`);
  return problems;
}

/** Arguments that stop the command before any work. */
async function early() {
  const at = join(folder, "early");
  mkdirSync(at);
  const problems = [];
  const entry = "title-card/src/index.ts";
  for (const [code, text, output, ...more] of [
    [1, `blood-video render ${join(root, "fixtures", entry)} TitleCard ${join(at, "a")}.${VIDEO} --crf=18`, `a.${OTHER}`, "--crf=18"],
    [2, "error[BV6023]: --scale", "a/", "--scale", "2"],
    [2, "error[BV6023]: --new", "a/", "--new=2"],
  ]) {
    const { status, stderr } = await render(entry, "TitleCard", join(at, output.replace("/", "")) + (output.endsWith("/") ? "/" : ""), ...more);
    if (status !== code || !stderr.includes(text)) problems.push(`${output} ${more.join(" ")}: the exit code is ${status}, with this text: ${stderr}`);
  }
  if (readdirSync(at).length > 0) problems.push(`files appeared: ${readdirSync(at).join(", ")}`);
  return problems;
}

try {
  await Promise.all([part("a name that is in use", inUse), part("arguments", early), ...readdirSync(join(root, "fixtures/refusals")).map((project) => part(`refusal of ${project}`, () => refusal(project))), part("title card", titleCard)]);
  if (JSON.parse(readFileSync(UNSUPPORTED, "utf8")).length > 0) skipped("Ctrl-C and videos", "the title card cannot be rendered yet.");
  else {
    await part("Ctrl-C", interrupted);
    if (process.platform === "linux" || process.platform === "darwin") {
      await part("a video where every frame moves", order);
      await part("a video of the title card", video);
      await part("a video over an older file", olderVideo);
      await part("a video of a film with sound", withSound);
      await part("clicks and flashes together", clicks);
      await part("trims, a loop, a volume that changes and a speed", settings);
      await part("a loop that is longer than its file", tooLong);
    }
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
for (const miss of misses) console.log(`KNOWN MISS, not passed: ${miss}`);
if (ran === 0) {
  console.log(`FAILED: no part has "${options.only}" in its name. The parts are:\n  ${names.join("\n  ")}`);
  failed = true;
}
process.exitCode = failed ? 1 : 0;
