// Runs the finished program on whole projects, as a user does.
//
//   node tools/end-to-end/end-to-end.mjs PROGRAM [--encoder ENCODE_FRAMES] [--update]
//
//  - The projects in fixtures/refusals stop with the problems in their expected.json, each with a code
//    and a fix. No folder appears, and frames that had the name stay as they were.
//  - The title card stops with exactly the problems in its unsupported.json, or renders all of its frames if that
//    list is empty, without a warning. --update writes the list.
//  - Ctrl-C while frames are written leaves the older frames as they were, and a whole render replaces them. A name that is in use by something else than frames is refused.
//  - With a remotion.config.ts, older frames are replaced only with --overwrite.
//  - A project that moves with a timer renders with one warning, and its frames follow the time of the video at any number of
//    workers.
//  - A project that asks for the time or for a random number stops with --strict-time, with one error that names the call and says what to
//    write instead.
//  - A project that sets a timer and leaves it renders with one warning if --strict-time is given, at any number of workers. A timer of 0 ms has fired by then.
//  - A project that asks whether there is a window goes the way of a browser, in the module, in a component, in an effect and in an npm package,
//    and without a warning. With --strict-time it goes the other way, with a warning. One that never asks, or only for a Blob, stays without the time.
//  - The name of an MP4 file stops before any work, and so does a wrong argument.
//  - On Linux, a small film in which every frame clearly moves becomes a WebM file. It passes every line of check-video, also the
//    order of the pictures. Two films with a wrong order, one with a swapped and one with a doubled frame, do not pass.
//  - The title card becomes a WebM file too, with the same bytes from 1 and from 4 workers. They are also the bytes that ENCODE_FRAMES, the
//    program of pkg/encode_frames, makes from the PNG frames in their order. It passes check-video but for the order, see docs/vp9.md:
//    hardly anything moves in some of its frames, and the encoder saves bits there. How many pictures that are is printed.
//  - A film with sound does not become a silent video: it stops with BV7001, and an older file stays.
//  - Ctrl-C and --overwrite=false leave an older video as it was, the second one also if it appears during the render. All of this needs ffmpeg.
//
// Exit code: 0 passed, 1 failed.
import { execFile, spawn } from "node:child_process";
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "../..");
const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { encoder: { type: "string" }, update: { type: "boolean", default: false } } });
if (positionals.length !== 1) {
  console.error("usage: node tools/end-to-end/end-to-end.mjs PROGRAM [--encoder ENCODE_FRAMES] [--update]");
  process.exit(1);
}
const program = resolve(positionals[0]);
const folder = mkdtempSync(join(tmpdir(), "end-to-end-"));
const FRAMES = 150;
const UNSUPPORTED = join(root, "fixtures/title-card/unsupported.json");
let failed = false;

/** Runs one part. Its problems are printed, and fail the script at the end. */
async function part(name, work) {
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
  if (asText.status !== 1) problems.push(`the exit code is ${asText.status}, not 1`);
  if (readdirSync(empty).length > 0) problems.push(`these files appeared: ${readdirSync(empty).join(", ")}`);

  if (asJson.status !== 1) problems.push(`with --json the exit code is ${asJson.status}, not 1`);
  if (!isDeepStrictEqual([readdirSync(used), readdirSync(join(used, "out"))], [["out"], ["000000.png"]])) problems.push(`beside the frames from before there is now: ${readdirSync(used, { recursive: true }).join(", ")}`);
  else if (readFileSync(join(used, "out/000000.png"), "utf8") !== "a frame from before") problems.push("the frame from before was changed");

  const { diagnostics } = JSON.parse(asJson.stdout);
  const found = problemsOf(asText, asJson).map(({ code, ...rest }) => rest);
  const wanted = unsupported.map(({ text, ...rest }) => rest);
  if (!isDeepStrictEqual(found, wanted)) problems.push(`found ${JSON.stringify(found)}`, `wanted ${JSON.stringify(wanted)}`);
  for (const d of diagnostics) if (!/^BV\d{4}$/.test(d.code) || d.severity !== "error" || d.fix === "") problems.push(`${d.feature} has no code, no fix, or is not an error`);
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
  const { status, stdout, stderr } = await render(entry, composition, join(at, "new/film.webm"), "--json", ...more);
  if (status !== 0) throw new Error(`the exit code is ${status}, with this text: ${stdout}${stderr}`);
  if (JSON.parse(stdout).diagnostics.length > 0) throw new Error(`it renders, but with warnings: ${stdout}`);
  const names = readdirSync(at, { recursive: true }).sort();
  if (!isDeepStrictEqual(names, ["new", join("new", "film.webm")])) throw new Error(`there is not only the video: ${names.join(", ")}`);
  return join(at, "new/film.webm");
}

/** What check-video finds wrong with a video, and which pictures miss the line for the order. */
async function compare(frames, video) {
  const json = `${video}.json`;
  const { status, stdout, stderr } = await run(process.execPath, [join(root, "tools/check-video/check-video.mjs"), frames, video, "--format", "webm", "--rate", "30/1", "--json", json]);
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

/** The small film passes every line. The same frames in a wrong order do not. */
async function order() {
  const at = join(folder, "moving");
  const entry = join(root, "tools/end-to-end/moving/index.ts");
  const frames = join(at, "frames");
  const { status, stderr } = await render(entry, "Moving", `${frames}/`);
  if (status !== 0) return [`the frames ended with ${status}: ${stderr}`];
  const right = await compare(frames, await film(join(at, "right"), entry, "Moving"));
  const problems = right.problems.map((problem) => `the right film: ${problem}`);

  if (options.encoder === undefined) {
    skipped("The two films with a wrong order", "--encoder is not given.");
    return problems;
  }
  const name = (n) => `${String(n).padStart(6, "0")}.png`;
  for (const [wrong, from] of [["swapped", { 20: 21, 21: 20 }], ["doubled", { 31: 30 }]]) {
    const files = join(at, wrong);
    mkdirSync(files);
    for (const file of readdirSync(frames)) copyFileSync(join(frames, name(from[Number.parseInt(file)] ?? Number.parseInt(file))), join(files, file));
    await encode(files, `${files}.webm`, 640, 360);
    const { wrongOrder } = await compare(frames, `${files}.webm`);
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
  if (!readFileSync(one).equals(readFileSync(four))) problems.push("1 and 4 workers give files with different bytes");
  if (options.encoder === undefined) skipped("The comparison of the title card's bytes", "--encoder is not given.");
  else {
    const own = join(at, "own.webm");
    await encode(join(folder, "title-card"), own, 1920, 1080);
    if (!readFileSync(own).equals(readFileSync(four))) problems.push("the encoder makes other bytes from the PNG frames in their order");
  }
  const { others, wrongOrder } = await compare(join(folder, "title-card"), four);
  problems.push(...others);
  console.log(`  missed, as docs/vp9.md says: ${wrongOrder.length} of ${FRAMES} pictures of the title card are closer to the frame before or after${wrongOrder.length > 0 ? `: ${wrongOrder.join(", ")}` : ""}`);
  return problems;
}

/** As long as a video has no sound, a film with one stops. It begins late, so the first frames alone do not show it. */
async function withSound() {
  const at = join(folder, "sound");
  mkdirSync(at);
  writeFileSync(join(at, "used.webm"), "from before");
  const problems = [];
  for (const name of ["new.webm", "used.webm"]) {
    const { status, stdout, stderr } = await render("refusals/late-audio/src/index.ts", "LateAudio", join(at, name), "--json");
    if (status !== 1) problems.push(`${name}: the exit code is ${status}, with this text: ${stdout}${stderr}`);
    const found = JSON.parse(stdout).diagnostics.map(({ code, severity, feature }) => [code, severity, feature]);
    if (!isDeepStrictEqual(found, [["BV7001", "error", "Audio"]])) problems.push(`${name}: found ${JSON.stringify(found)}`);
    if (!isDeepStrictEqual(readdirSync(at), ["used.webm"]) || readFileSync(join(at, "used.webm"), "utf8") !== "from before") problems.push(`${name}: the folder did not stay as it was: ${readdirSync(at).join(", ")}`);
  }
  return problems;
}

/** An older file stays if the render may not replace it, and after Ctrl-C. A whole render replaces it. */
async function olderVideo() {
  const at = join(folder, "older");
  const film = join(at, "film.webm");
  mkdirSync(at);
  writeFileSync(film, "from before");
  const problems = [];
  const same = (when) => {
    if (!isDeepStrictEqual(readdirSync(at), ["film.webm"]) || readFileSync(film, "utf8") !== "from before") problems.push(`${when} the older file did not stay as it was: ${readdirSync(at).join(", ")}`);
  };
  // The name is still free at the start, and taken as soon as the encoder has begun.
  const late = join(folder, "late");
  mkdirSync(late);
  const rendering = render("title-card/src/index.ts", "TitleCard", join(late, "film.webm"), "--overwrite=false");
  let isOver = false;
  void rendering.then(() => (isOver = true), () => (isOver = true));
  while (!isOver && !readdirSync(late, { withFileTypes: true }).some((entry) => entry.isFile())) await new Promise((next) => setTimeout(next, 5));
  if (isOver) problems.push("the render was over before the encoder began");
  writeFileSync(join(late, "film.webm"), "from another program");
  const beaten = await rendering;
  if (beaten.status !== 1 || !beaten.stderr.includes("BV6020") || !beaten.stderr.includes("something with this name exists")) problems.push(`for a name that is taken during the render the exit code is ${beaten.status}, with this text: ${beaten.stderr}`);
  if (!isDeepStrictEqual(readdirSync(late), ["film.webm"]) || readFileSync(join(late, "film.webm"), "utf8") !== "from another program") problems.push(`the file of another program did not stay as it was: ${readdirSync(late).join(", ")}`);
  const refused = await render("title-card/src/index.ts", "TitleCard", film, "--overwrite=false");
  if (refused.status !== 1 || !refused.stderr.includes("BV6020")) problems.push(`the exit code is ${refused.status}, with this text: ${refused.stderr}`);
  same("without the right to replace it");

  // The bundle's folder is there from the start. A file beside the older one means that the encoder has begun.
  const writes = () => readdirSync(at, { withFileTypes: true }).some((entry) => entry.isFile() && entry.name !== "film.webm");
  const { status, text } = await stoppedWhen(writes, film);
  if (status !== 130 || !text.includes("BV6021")) problems.push(`after Ctrl-C the exit code is ${status}, with this text: ${text}`);
  same("after Ctrl-C");

  const again = await render("title-card/src/index.ts", "TitleCard", film, "--frames=0-1");
  if (again.status !== 0 || !isDeepStrictEqual(readdirSync(at), ["film.webm"]) || !readFileSync(film).subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) problems.push(`a render over the older file ended with ${again.status}: ${again.stderr}`);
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

/** A config could say that older frames have to stay, and the bundler does not read that. */
async function withConfig() {
  const at = join(folder, "config");
  const project = join(at, "project");
  cpSync(join(root, "fixtures/title-card"), project, { recursive: true });
  writeFileSync(join(project, "remotion.config.ts"), 'import { Config } from "@remotion/cli/config";\nConfig.setOverwriteOutput(false);\n');
  const out = join(at, "frames");
  const old = join(out, "000150.png");
  mkdirSync(out);
  writeFileSync(old, "from before");
  const problems = [];
  const kept = await render(join(project, "src/index.ts"), "TitleCard", `${out}/`, "--frames=0");
  if (kept.status !== 1 || !kept.stderr.includes("BV6020") || !kept.stderr.includes("--overwrite")) problems.push(`the exit code is ${kept.status}, with this text: ${kept.stderr}`);
  if (!isDeepStrictEqual(readdirSync(out), ["000150.png"]) || readFileSync(old, "utf8") !== "from before") problems.push("the older frames did not stay as they were");
  if (JSON.parse(readFileSync(UNSUPPORTED, "utf8")).length > 0) return problems;
  for (const [name, ...more] of [["frames", "--overwrite"], ["new"]]) {
    const { status, stderr } = await render(join(project, "src/index.ts"), "TitleCard", `${join(at, name)}/`, "--frames=0", ...more);
    if (status !== 0 || !isDeepStrictEqual(readdirSync(join(at, name)), ["000000.png"])) problems.push(`${name}: the exit code is ${status}, with this text: ${stderr}`);
  }
  return problems;
}

/** The error of a project that asks for something that differs between runs. The text is the one from before a video could have a time of its own. */
async function time() {
  const at = join(folder, "time");
  mkdirSync(at);
  const problems = await Promise.all([
    ["Now", "Date.now()", "the time", "Calculate the time from the frame: frame / fps is the time in seconds, with frame from useCurrentFrame() and fps from useVideoConfig(). Pass a real date in as a prop."],
    ["Random", "Math.random()", "the value", 'Use random("a name") from remotion, which gives the same number in every render, or pass the value in as a prop.'],
  ].map(async ([film, feature, what, fix]) => {
    const { status, stdout } = await render(join(root, "tools/end-to-end/clock/index.ts"), film, `${join(at, film)}/`, "--json", "--strict-time");
    const wanted = [{ code: "BV3008", severity: "error", feature, message: `${what} differs between runs, so this frame cannot be repeated`, source: null, fix, first_frame: 0, frames: 12 }];
    return status === 1 && isDeepStrictEqual(JSON.parse(stdout).diagnostics, wanted) ? [] : [`${film}: the exit code is ${status}, with ${stdout}`];
  }));
  return [...problems.flat(), ...readdirSync(at).map((name) => `it left ${name}`)];
}

/** A box moves by 10 px in every tenth of a second, so in every third frame. */
async function clock() {
  const at = join(folder, "clock");
  mkdirSync(at);
  const entry = join(root, "tools/end-to-end/clock/index.ts");
  const [one, four] = await Promise.all([
    render(entry, "Clock", `${join(at, "one")}/`, "--json", "--workers=1"),
    render(entry, "Clock", `${join(at, "four")}/`, "--json", "--workers=4"),
  ]);
  const problems = [];
  const codes = ({ stdout }) => JSON.parse(stdout).diagnostics.map((d) => `${d.severity} ${d.code}`).join(", ");
  for (const [name, r] of Object.entries({ one, four })) if (r.status !== 0 || codes(r) !== "warning BV3033") problems.push(`${name}: the exit code is ${r.status}, with ${codes(r)}`);
  if (!isDeepStrictEqual(readdirSync(at).sort(), ["four", "one"])) return [...problems, `there is: ${readdirSync(at).join(", ")}`];
  const frames = (name) => readdirSync(join(at, name)).sort().map((file) => readFileSync(join(at, name, file)).toString("base64"));
  const [a, b] = [frames("one"), frames("four")];
  if (a.length !== 12 || !isDeepStrictEqual(a, b)) problems.push("the frames depend on the number of workers");
  const changes = a.flatMap((frame, n) => (n > 0 && frame !== a[n - 1] ? [n] : []));
  if (!isDeepStrictEqual(changes, [3, 6, 9])) problems.push(`the picture changes in the frames ${changes.join(", ")}, not in 3, 6 and 9`);
  return problems;
}

/** Asking for a window starts the render again, with the time of the video. Then there is one. */
async function looksForWindow() {
  const at = join(folder, "window");
  cpSync(join(root, "tools/end-to-end/window"), at, { recursive: true });
  mkdirSync(join(at, "node_modules/asks-window"), { recursive: true });
  writeFileSync(join(at, "package.json"), '{ "private": true }');
  writeFileSync(join(at, "node_modules/asks-window/package.json"), '{ "name": "asks-window", "main": "index.js" }');
  writeFileSync(join(at, "node_modules/asks-window/index.js"), 'exports.looks = () => typeof window !== "undefined";\nexports.fills = () => (globalThis.window ??= { own: 1 }).own !== 1;\nexports.writes = () => { globalThis.window = { own: 1 }; return window.own !== 1; };\n');
  // Bundled once. The bundler leaves these questions to the render, and only speaks about Blob.
  const made = await run(process.execPath, [join(root, "packages/dev-bundler/src/cli.ts"), join(at, "index.ts"), "--out", join(at, "b"), "--json"]);
  const atBundling = JSON.parse(made.stdout).diagnostics.diagnostics.map((d) => `${d.code} ${d.feature}`);
  if (made.status !== 0 || !isDeepStrictEqual(atBundling, ["BV1021 typeof Blob"])) return [`the bundler ended with ${made.status} and ${JSON.stringify(atBundling)}`];
  let count = 0;
  const film = async (id, ...more) => {
    const out = join(at, `out${count++}`);
    const { status, stdout } = await run(program, ["render", join(at, "b"), id, `${out}/`, "--json", ...more]);
    const said = JSON.parse(stdout).diagnostics.map((d) => `${d.severity} ${d.code} ${d.feature}`);
    return { status, said, pictures: existsSync(out) ? readdirSync(out).sort().map((file) => readFileSync(join(out, file)).toString("base64")) : [] };
  };
  const problems = [];
  const same = (what, found, wanted) => {
    if (!isDeepStrictEqual(found, wanted)) problems.push(`${what}: the exit code is ${found.status}, with ${found.pictures.length} frames and "${found.said.join(", ")}". Wanted: ${wanted.status}, ${wanted.pictures.length} and "${wanted.said.join(", ")}"${isDeepStrictEqual(found.pictures, wanted.pictures) ? "" : ", and other pictures"}`);
  };
  const [yes, no] = await Promise.all([film("Yes"), film("No")]);
  if (yes.pictures.length !== 2 || no.pictures.length !== 2 || yes.pictures[0] === no.pictures[0]) return ["the two pictures to compare with are not there, or are the same"];

  const warned = (name) => ({ ...no, said: [`warning BV3018 ${name}`] });
  const STRICT = { window: warned("window"), document: yes, canvas: warned("HTMLCanvasElement"), global: warned("window"), package: warned("window"), method: warned("document.createElement"), key: warned("window"), fills: warned("window"), writes: no, frames: warned("requestAnimationFrame") };
  for (const guard of ["window", "document", "canvas", "in", "global", "package", "create", "method", "key", "fills", "writes", "frames"]) {
    await Promise.all(["module", "body", "effect"].map(async (place) => {
      const props = `--props={"guard":"${guard}","place":"${place}"}`;
      const [usual, strict] = await Promise.all([film("Guard", props), film("Guard", props, "--strict-time")]);
      same(`${guard} in the ${place}`, usual, yes);
      // Whoever uses the window itself gets an error, as for every name that is not there. While the module loads the bundle stops.
      const stops = { status: 1, said: [place === "module" ? "error BV3030 JavaScript" : guard === "create" ? "error BV3007 document.createElement" : "error BV3007 window"], pictures: [] };
      same(`${guard} in the ${place} with --strict-time`, strict, STRICT[guard] ?? stops);
    }));
  }
  // The box stands still, so no frame knows of the one before.
  const [never, blob] = await Promise.all([film("Made"), film("Blobs")]);
  if (never.status !== 0 || never.said.length > 0 || never.pictures.length !== 2 || never.pictures[0] !== never.pictures[1]) problems.push(`no look at all: the exit code is ${never.status}, with ${never.pictures.length} frames and "${never.said.join(", ")}"`);
  same("a look for Blob", blob, never);
  const wrong = { status: 1, said: ["error BV3001 component"], pictures: [] };
  same("a misspelled variable", await film("Misspelled"), wrong);
  same("a misspelled variable with --strict-time", await film("Misspelled", "--strict-time"), wrong);

  const [one, four, eight, late] = await Promise.all([film("Late", "--workers=1"), film("Late", "--workers=4"), film("Late", "--workers=8"), film("Late", "--frames=7-11", "--workers=4")]);
  if (one.status !== 0 || one.said.length > 0 || new Set(one.pictures).size !== 12) problems.push(`a look in frame 5: the exit code is ${one.status}, with ${new Set(one.pictures).size} different frames of 12 and "${one.said.join(", ")}"`);
  same("a look in frame 5, 4 workers", four, one);
  same("a look in frame 5, 8 workers", eight, one);
  same("a look in frame 5, from frame 7 on", late, { ...one, pictures: one.pictures.slice(7) });
  return problems;
}

/** Timers that have not fired when a frame is complete. They are stopped, and the picture is the one without them. A timer of 0 ms has fired. */
async function leftTimers() {
  const at = join(folder, "left-timers");
  mkdirSync(at);
  const entry = join(root, "tools/end-to-end/clock/index.ts");
  const pictures = (name) => readdirSync(join(at, name)).sort().map((file) => readFileSync(join(at, name, file)).toString("base64"));
  const still = Object.fromEntries(
    await Promise.all([0, 20, 40].map(async (left) => {
      const { status, stdout } = await render(entry, `Still${left}`, `${join(at, `still${left}`)}/`, "--json");
      if (status !== 0) throw new Error(`Still${left}: the exit code is ${status}, with ${stdout}`);
      return [left, pictures(`still${left}`)[0]];
    })),
  );
  const warning = (feature) => ({
    code: "BV3014", severity: "warning", feature, message: "it had not fired when everything else was done, so it was stopped. It goes by real time and not by the frame, so the picture may differ", source: null,
    fix: "To show something later, compare the frame: frame >= 30 is true from second 1 on at 30 fps, with frame from useCurrentFrame(). To wait for data, call delayRender() first and continueRender() at the end. Stop a time limit with clearTimeout() once it is not needed.",
    first_frame: 0, frames: 12,
  });
  const films = [["Clock", 0, [warning("setInterval()")]], ["Later", 0, [warning("setTimeout()")]], ["Unseen", 20, [warning("setTimeout()")]], ["AtOnce", 40, []]];
  const problems = await Promise.all(films.flatMap(([film, left, wanted]) => [1, 4].map(async (workers) => {
    const name = `${film}-${workers}`;
    const { status, stdout } = await render(entry, film, `${join(at, name)}/`, "--json", "--strict-time", `--workers=${workers}`);
    if (status !== 0 || !isDeepStrictEqual(JSON.parse(stdout).diagnostics, wanted)) return [`${name}: the exit code is ${status}, with ${stdout}`];
    const frames = pictures(name);
    return frames.length === 12 && frames.every((frame) => frame === still[left]) ? [] : [`${name}: ${frames.length} frames, and they are not all the picture with the box at ${left}`];
  })));
  return problems.flat();
}

/** Arguments that stop the command before any work. */
async function early() {
  const at = join(folder, "early");
  mkdirSync(at);
  const problems = [];
  const entry = "title-card/src/index.ts";
  for (const [code, text, output, ...more] of [
    [1, `blood-video render ${join(root, "fixtures", entry)} TitleCard ${join(at, "a")}.webm --crf=18`, "a.mp4", "--crf=18"],
    [2, "error[BV6023]: --scale", "a/", "--scale", "2"],
    [2, "error[BV6023]: --new", "a/", "--new=2"],
  ]) {
    const { status, stderr } = await render(entry, "TitleCard", join(at, output.replace("/", "")) + (output.endsWith("/") ? "/" : ""), ...more);
    if (status !== code || !stderr.includes(text)) problems.push(`${output} ${more.join(" ")}: the exit code is ${status}, with this text: ${stderr}`);
  }
  const { status, stderr } = await run(program, ["render", "TitleCard", `${join(at, "a")}/`]);
  if (status !== 2 || !stderr.includes("error[BV6023]: entry") || stderr.includes("npm ci")) problems.push(`without an entry file the exit code is ${status}, with this text: ${stderr}`);
  if (readdirSync(at).length > 0) problems.push(`files appeared: ${readdirSync(at).join(", ")}`);
  return problems;
}

try {
  await Promise.all([part("a name that is in use", inUse), part("a config", withConfig), part("arguments", early), part("a project that asks for the time", time), part("timers that are left", leftTimers), part("time that follows the video", clock), part("a project that asks for a window", looksForWindow), ...readdirSync(join(root, "fixtures/refusals")).map((project) => part(`refusal of ${project}`, () => refusal(project))), part("title card", titleCard)]);
  if (JSON.parse(readFileSync(UNSUPPORTED, "utf8")).length > 0) skipped("Ctrl-C and videos", "the title card cannot be rendered yet.");
  else {
    await part("Ctrl-C", interrupted);
    if (process.platform === "linux") {
      await part("a video where every frame moves", order);
      await part("a video of the title card", video);
      await part("a video over an older file", olderVideo);
      await part("a video of a film with sound", withSound);
    }
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
