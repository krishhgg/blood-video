// Runs the finished program on whole projects, as a user does.
//
//   node tools/end-to-end/end-to-end.mjs PROGRAM [--update] [--encode]
//   node tools/end-to-end/end-to-end.mjs PROGRAM --reference FRAMES [--worst FOLDER]
//
//  - The projects in fixtures/refusals stop with the problems in their expected.json, each with a code
//    and a fix. No file appears, and a video that had the name stays as it was.
//  - The raw pixels of every frame of fixtures/first have the SHA-256 in its frames.sha256, with 1, 4 and
//    8 workers. All platforms compare with this one file. --update writes it instead.
//  - The title card stops with exactly the problems in its unsupported.json, or renders if that list is empty.
//    --update writes the list. With --reference this is the only part that runs, and the frames are compared
//    with the ones in that folder. --worst keeps the worst frames that fail.
//  - A video of the boxes, and one whose frames are not opaque, pass tools/check-video.
//
// Without Cisco's OpenH264 library there is no video on Linux. The script then says that this part did
// not run. macOS uses the hardware encoder of the machine. A hanging encoder can take the whole system
// down, so outside CI the videos are only made with --encode. There a missing video is a failure.
//
// Exit code: 0 passed, 1 failed.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "../..");
const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { update: { type: "boolean", default: false }, encode: { type: "boolean", default: false }, reference: { type: "string" }, worst: { type: "string" } } });
if (positionals.length !== 1) {
  console.error("usage: node tools/end-to-end/end-to-end.mjs PROGRAM [--update] [--encode] [--reference FRAMES [--worst FOLDER]]");
  process.exit(1);
}
const program = resolve(positionals[0]);
const folder = mkdtempSync(join(tmpdir(), "end-to-end-"));
const HASHES = join(root, "fixtures/first/frames.sha256");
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

const render = (entry, composition, output, ...more) => run(program, ["render", join(root, "fixtures", entry), composition, output, ...more]);

/** Renders, and throws what the program said if that fails. */
async function mustRender(...args) {
  const done = await render(...args);
  if (done.status !== 0) throw new Error(`the render ended with ${done.status}: ${done.stderr.trim()}`);
}

/** The first frame of each problem in the text form. Frame 0 is not printed. */
const firstFrames = (text) => {
  const frames = [];
  for (const line of text.split("\n")) {
    if (/^(\S.*: )?(error|warning)\[BV\d{4}\]/.test(line)) frames.push(0);
    const later = line.match(/^ {2}first in frame (\d+)$/);
    if (later) frames[frames.length - 1] = Number(later[1]);
  }
  return frames;
};

/** The problems of one project, from its two renders. Only the text form has the first frames. */
function problemsOf(asText, asJson) {
  const frames = firstFrames(asText.stderr);
  const { diagnostics } = JSON.parse(asJson.stderr);
  if (frames.length !== diagnostics.length) throw new Error(`the text form has ${frames.length} problems, --json has ${diagnostics.length}`);
  return diagnostics.map((d, i) => ({ code: d.code, feature: d.feature, firstFrame: frames[i], file: d.source?.file, line: d.source?.line }));
}

async function refusal(project) {
  const { composition, unsupported } = JSON.parse(readFileSync(join(root, "fixtures/refusals", project, "expected.json"), "utf8"));
  const entry = `refusals/${project}/src/index.ts`;
  const problems = [];

  const [empty, used] = [join(folder, project, "empty"), join(folder, project, "used")];
  for (const path of [empty, used]) mkdirSync(path, { recursive: true });
  writeFileSync(join(used, "out.mp4"), "the video from before");
  const [asText, asJson] = await Promise.all([render(entry, composition, join(empty, "out.mp4")), render(entry, composition, join(used, "out.mp4"), "--json")]);
  if (asText.status !== 1) problems.push(`the exit code is ${asText.status}, not 1`);
  if (readdirSync(empty).length > 0) problems.push(`these files appeared: ${readdirSync(empty).join(", ")}`);

  if (asJson.status !== 1) problems.push(`with --json the exit code is ${asJson.status}, not 1`);
  if (!isDeepStrictEqual(readdirSync(used), ["out.mp4"])) problems.push(`beside the video from before there is now: ${readdirSync(used).join(", ")}`);
  else if (readFileSync(join(used, "out.mp4"), "utf8") !== "the video from before") problems.push("the video from before was changed");

  const { diagnostics } = JSON.parse(asJson.stderr);
  const found = problemsOf(asText, asJson).map(({ code, ...rest }) => rest);
  const wanted = unsupported.map(({ text, ...rest }) => rest);
  if (!isDeepStrictEqual(found, wanted)) problems.push(`found ${JSON.stringify(found)}`, `wanted ${JSON.stringify(wanted)}`);
  for (const d of diagnostics) if (!/^BV\d{4}$/.test(d.code) || d.severity !== "error" || d.fix === "") problems.push(`${d.feature} has no code, no fix, or is not an error`);
  return problems;
}

/** Compares the hashes in `file` with the ones in the repository. */
function compareHashes(file) {
  const [found, wanted] = [file, HASHES].map((path) => readFileSync(path, "utf8").trim().split("\n"));
  if (found.length !== wanted.length) return [`there are ${found.length} frames, not ${wanted.length}`];
  const different = found.flatMap((line, i) => (line === wanted[i] ? [] : [line.split(" ")[0]]));
  return different.length > 0 ? [`the list of ${file.split("-").at(-1)} has the SHA-256 ${createHash("sha256").update(readFileSync(file)).digest("hex")}`, `${different.length} of ${wanted.length} frames have other pixels: ${different.slice(0, 10).join(", ")}${different.length > 10 ? ", ..." : ""}`] : [];
}

async function frames(workers) {
  const hashes = join(folder, `hashes-${workers}`);
  await mustRender("first/src/index.tsx", "First", `${join(folder, `first-${workers}`)}/`, "--workers", String(workers), "--hashes", hashes);
  if (options.update && workers === 1) writeFileSync(HASHES, readFileSync(hashes));
  return compareHashes(hashes);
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
  // This one needs a package, so it is only loaded when it is used.
  if (options.reference) return (await import("./compare-frames.mjs")).compareFrames(options.reference, pictures, JSON.parse(readFileSync(join(root, "fixtures/title-card/crops.json"), "utf8")), options.worst);
  skipped("The comparison of the title card with its reference", "--reference was not given.");
  return [];
}

/** Compares a video with PNG frames. */
async function checkVideo(pictures, video) {
  const done = await run(process.execPath, [join(root, "tools/check-video/check-video.mjs"), pictures, video, "--rate", "30/1"]);
  if (done.status === 0) {
    console.log(done.stdout.trim().replace(/^/gm, "  "));
    return [];
  }
  return `${done.stdout}${done.stderr}`.trim().split("\n");
}

/** True if this system has no encoder yet, which only Linux may say. Then no file may exist. */
async function hasNoEncoder() {
  if (process.platform !== "linux") return false;
  const at = join(folder, "no-encoder");
  mkdirSync(at);
  const done = await render("see-through/src/index.tsx", "SeeThrough", join(at, "out.mp4"), "--json");
  if (done.status === 0) return false;
  const codes = JSON.parse(done.stderr).diagnostics.map((d) => d.code);
  if (!isDeepStrictEqual(codes, ["BV6001"])) throw new Error(`the render ended with ${done.status}: ${done.stderr.trim()}`);
  if (readdirSync(at).length > 0) throw new Error(`without an encoder these files appeared: ${readdirSync(at).join(", ")}`);
  return true;
}

async function everything() {
  const checkFrames = (workers) => part(`pixels of 90 frames with ${workers} ${workers === 1 ? "worker" : "workers"}`, () => frames(workers));
  if (options.update) await checkFrames(1); // It writes the list that the others compare with.
  // These do not depend on each other.
  await Promise.all([
    ...readdirSync(join(root, "fixtures/refusals")).map((project) => part(`refusal of ${project}`, () => refusal(project))),
    ...(options.update ? [4, 8] : [1, 4, 8]).map(checkFrames),
    part("title card", titleCard),
  ]);

  const mayEncode = process.platform !== "darwin" || options.encode || process.env.GITHUB_ACTIONS === "true";
  let without = false;
  if (mayEncode) {
    await part("looking for an encoder", async () => {
      without = await hasNoEncoder();
      return [];
    });
  }
  if (!mayEncode) skipped("The check of complete videos", "it uses this Mac's hardware encoder, and --encode was not given.");
  else if (without) skipped("The check of complete videos", "Cisco's OpenH264 library is not installed, and only the user can agree to its terms.");
  else {
    await part("video of boxes", async () => {
      const [video, hashes] = [join(folder, "first.mp4"), join(folder, "hashes-video")];
      await mustRender("first/src/index.tsx", "First", video, "--hashes", hashes);
      return [...compareHashes(hashes), ...(await checkVideo(join(folder, "first-1"), video))];
    });
    await part("video of frames that are not opaque", async () => {
      const [video, pictures] = [join(folder, "see-through.mp4"), join(folder, "on-black")];
      await mustRender("see-through/src/index.tsx", "SeeThrough", video);
      await mustRender("see-through/src/index.tsx", "OnBlack", `${pictures}/`);
      return checkVideo(pictures, video);
    });
  }
}

try {
  if (options.reference) await part("title card", titleCard);
  else await everything();
} finally {
  rmSync(folder, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
