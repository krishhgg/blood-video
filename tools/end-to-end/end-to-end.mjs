// Runs the finished program on whole projects, as a user does.
//
//   node tools/end-to-end/end-to-end.mjs PROGRAM [--update]
//
//  - The projects in fixtures/refusals stop with the problems in their expected.json, each with a code
//    and a fix. No folder appears. For the name of a video, BV6005 comes on top, and a video that had the
//    name stays as it was.
//  - The title card stops with exactly the problems in its unsupported.json, or renders all of its frames if that
//    list is empty, without a warning. --update writes the list.
//  - Ctrl-C while frames are written leaves nothing. A name that is in use is refused.
//
// Exit code: 0 passed, 1 failed.
import { execFile, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "../..");
const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { update: { type: "boolean", default: false } } });
if (positionals.length !== 1) {
  console.error("usage: node tools/end-to-end/end-to-end.mjs PROGRAM [--update]");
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

const render = (entry, composition, output, ...more) => run(program, ["render", join(root, "fixtures", entry), composition, output, ...more]);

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
  writeFileSync(join(used, "out.mp4"), "the video from before");
  const [asText, asJson] = await Promise.all([render(entry, composition, `${join(empty, "out")}/`), render(entry, composition, join(used, "out.mp4"), "--json")]);
  if (asText.status !== 1) problems.push(`the exit code is ${asText.status}, not 1`);
  if (readdirSync(empty).length > 0) problems.push(`these files appeared: ${readdirSync(empty).join(", ")}`);

  if (asJson.status !== 1) problems.push(`with --json the exit code is ${asJson.status}, not 1`);
  if (!isDeepStrictEqual(readdirSync(used), ["out.mp4"])) problems.push(`beside the video from before there is now: ${readdirSync(used).join(", ")}`);
  else if (readFileSync(join(used, "out.mp4"), "utf8") !== "the video from before") problems.push("the video from before was changed");

  const { diagnostics } = JSON.parse(asJson.stdout);
  const video = diagnostics.findIndex((d) => d.code === "BV6005");
  if (video !== diagnostics.length - 1) problems.push("the report about the missing encoder is not there, or not the last one");
  diagnostics.splice(video, 1);
  const found = problemsOf(asText, { stdout: JSON.stringify({ diagnostics }) }).map(({ code, ...rest }) => rest);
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

/** Sends Ctrl-C as soon as the first frames are stored. */
async function interrupted() {
  const at = join(folder, "interrupted");
  mkdirSync(at);
  const child = spawn(program, ["render", join(root, "fixtures/title-card/src/index.ts"), "TitleCard", `${join(at, "frames")}/`, "--workers", "1"], { cwd: root, stdio: ["ignore", "ignore", "pipe"] });
  let text = "";
  child.stderr.on("data", (more) => (text += more));
  const ended = new Promise((done, fail) => child.on("error", fail).on("close", (code, signal) => done(code ?? signal)));
  let status;
  void ended.then((s) => (status = s), () => (status = "none"));
  const stored = () => readdirSync(at).some((name) => name.endsWith(".part") && readdirSync(join(at, name)).length > 1);
  while (status === undefined && !stored()) await new Promise((next) => setTimeout(next, 20));
  if (status !== undefined) return [`the render ended with ${status} before a frame was stored: ${text}`];
  child.kill("SIGINT");
  const problems = [];
  if ((await ended) !== 130) problems.push(`the exit code is ${status}, not 130`);
  if (!text.includes("BV6021")) problems.push(`the text does not say that the user stopped it: ${text}`);
  if (readdirSync(at).length > 0) problems.push(`these files are left: ${readdirSync(at).join(", ")}`);
  return problems;
}

async function inUse() {
  const at = join(folder, "in-use");
  mkdirSync(join(at, "frames"), { recursive: true });
  const { status, stderr } = await render("title-card/src/index.ts", "TitleCard", `${join(at, "frames")}/`);
  const problems = [];
  if (status !== 1 || !stderr.includes("BV6020")) problems.push(`the exit code is ${status}, with this text: ${stderr}`);
  if (!isDeepStrictEqual(readdirSync(at), ["frames"]) || readdirSync(join(at, "frames")).length > 0) problems.push("the folder was changed, or files appeared");
  return problems;
}

try {
  await Promise.all([part("a name that is in use", inUse), ...readdirSync(join(root, "fixtures/refusals")).map((project) => part(`refusal of ${project}`, () => refusal(project))), part("title card", titleCard)]);
  if (JSON.parse(readFileSync(UNSUPPORTED, "utf8")).length > 0) skipped("Ctrl-C", "the title card cannot be rendered yet.");
  else await part("Ctrl-C", interrupted);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
