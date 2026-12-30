// Judges our renders of whole projects against Remotion's frames, with the pass lines in lib/judge.mjs.
//
//   node tools/reference/judge.mjs LIST.json [--jobs N] [--json FILE] [--diff DIR]
//
// LIST.json has the browsers and every project that was tried. Paths start at its own folder:
//   { "browsers": { "these projects": "Chromium 158.0.8127.2", "fixtures/layout": "Chrome Headless Shell 161.0.8219.4" },
//     "projects": [{ "name": "title-card", "width": 1920, "height": 1080, "frames": 150,
//       "reference": "remotion",           the folder that capture-project.mjs wrote, with frames/, text.json and environment.json
//       "runs": [{ "workers": 1, "frames": "ours/1", "exitCode": 0, "report": "ours/1.json" }, … 4 and 8 workers] }] }
//
// Exit code, the first that holds: 1 a project failed, 2 one could not be compared or the call was wrong,
// 4 one stopped with a named error, 0 every project passed.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { highest, lowest, score } from "./lib/compare.mjs";
import { save } from "./lib/files.mjs";
import { judgeProject, LINES } from "./lib/judge.mjs";

const NOT_CHECKED = "Not checked: the video file and its sound. Only the drawn frames were compared.";
const worst = (values) => (values.length > 0 ? score(lowest(values), 5) : "none");

function print(result) {
  console.log(`${result.verdict.toUpperCase()}  ${result.name}${result.codes ? `  ${result.codes.join(", ")}` : ""}`);
  const compared = (result.frames ?? []).filter((f) => f.flat);
  if (compared.length > 0 && result.characters === 0) console.log("  the reference reports no text");
  if (compared.length > 0) {
    console.log(`  ${compared.length} frames: lowest SSIM ${worst(compared.map((f) => f.ssim))}, lowest text SSIM ${worst(compared.flatMap((f) => f.text))}, flat areas differ by ${highest(compared.map((f) => f.flat.largest))}`);
    console.log(`  measured on ${result.textBoxes} text boxes (${result.textFrom}) and ${result.flatPixels} flat pixels`);
  }
  for (const { code, feature, firstFrame, frames } of result.warnings ?? []) {
    const first = firstFrame === null ? "" : `, first in frame ${firstFrame}`;
    console.log(`  warning ${code}: ${feature}, ${frames === null ? "number of frames not in the report" : `in ${frames} ${frames === 1 ? "frame" : "frames"}`}${first}`);
  }
  for (const failure of result.failures.slice(0, 20)) console.log(`  ${failure}`);
  if (result.failures.length > 20) console.log(`  and ${result.failures.length - 20} more`);
}

async function main() {
  const { values: args, positionals } = parseArgs({
    allowPositionals: true,
    options: { jobs: { type: "string" }, json: { type: "string" }, diff: { type: "string" } },
  });
  if (positionals.length !== 1) throw new Error("Give one file with the list of projects");
  const jobs = args.jobs === undefined ? undefined : Number(args.jobs);
  if (jobs !== undefined && (!Number.isInteger(jobs) || jobs < 1)) throw new Error("--jobs must be a whole number from 1");
  const { browsers, projects } = JSON.parse(readFileSync(positionals[0], "utf8"));
  for (const name of ["these projects", "fixtures/layout"]) {
    if (!/\d+(\.\d+){3}/.test(browsers?.[name])) throw new Error(`The browser version for "${name}" is missing`);
  }
  if (!Array.isArray(projects) || projects.length === 0) throw new Error("The list of projects is empty");
  const names = projects.map((project) => project?.name);
  if (names.some((name) => typeof name !== "string" || !/^\w[\w.-]*$/.test(name))) throw new Error("Every project needs a name of letters, digits, dots and dashes");
  if (new Set(names).size !== names.length) throw new Error("Two projects have one name");

  console.log(`Compared with ${browsers["these projects"]}. The pages of fixtures/layout are from another one: ${browsers["fixtures/layout"]}.`);
  const base = dirname(resolve(positionals[0]));
  const place = (value) => (typeof value === "string" ? resolve(base, value) : value);
  const results = [];
  for (const project of projects) {
    const runs = Array.isArray(project.runs) ? project.runs.map((run) => ({ ...run, frames: place(run.frames), report: place(run.report) })) : project.runs;
    const result = await judgeProject(
      { ...project, reference: place(project.reference), runs },
      { jobs, diff: args.diff && resolve(args.diff, project.name) },
    );
    results.push(result);
    print(result);
  }

  const count = (verdict) => results.filter((r) => r.verdict === verdict).length;
  if (args.json) save(args.json, { browsers, lines: LINES, notChecked: NOT_CHECKED, results });
  console.log(NOT_CHECKED);
  console.log(`${count("passed")} of ${results.length} passed, ${count("stopped")} stopped, ${count("failed")} failed, ${count("not compared")} not compared`);
  if (count("failed") > 0) return 1;
  if (count("not compared") > 0) return 2;
  return count("passed") === results.length ? 0 : 4;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
