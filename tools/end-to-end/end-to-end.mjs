// Runs the finished program on whole projects, as a user does.
//
//   node tools/end-to-end/end-to-end.mjs PROGRAM [--update]
//
//  - The projects in fixtures/refusals say what is in their expected.json, each with a code and a fix. If an error is
//    among it, they stop: no folder appears, and frames that had the name stay as they were. If there are only warnings,
//    all frames are there.
//  - The title card stops with exactly the problems in its unsupported.json, or renders all of its frames if that
//    list is empty, without a warning. --update writes the list.
//  - Ctrl-C while frames are written leaves the older frames as they were, and a whole render replaces them. A name that is in use by something else than frames is refused.
//  - With a remotion.config.ts, older frames are replaced only with --overwrite.
//  - The name of a video stops before any work, and so does a wrong argument.
//
// Exit code: 0 passed, 1 failed.
import { execFile, spawn } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

/** Sends Ctrl-C as soon as the first frames are stored. */
async function interrupted() {
  const at = join(folder, "interrupted");
  // One frame more than the new render has.
  const old = join(at, "frames", "000150.png");
  mkdirSync(join(at, "frames"), { recursive: true });
  writeFileSync(old, "from before");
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

/** Arguments that stop the command before any work. */
async function early() {
  const at = join(folder, "early");
  mkdirSync(at);
  const problems = [];
  const entry = "title-card/src/index.ts";
  for (const [code, text, output, ...more] of [
    [1, `blood-video render ${join(root, "fixtures", entry)} TitleCard ${join(at, "a")}/ --crf=18`, "a.mp4", "--crf=18"],
    [1, `${join(at, "a")}/`, "a.webm"],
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
  await Promise.all([part("a name that is in use", inUse), part("a config", withConfig), part("arguments", early), ...readdirSync(join(root, "fixtures/refusals")).map((project) => part(`refusal of ${project}`, () => refusal(project))), part("title card", titleCard)]);
  if (JSON.parse(readFileSync(UNSUPPORTED, "utf8")).length > 0) skipped("Ctrl-C", "the title card cannot be rendered yet.");
  else await part("Ctrl-C", interrupted);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
