// Measures `blood-video render` on benchmarks/render/project: 360 frames of 1920x1080.
//
//   node benchmarks/render/measure.mjs PROGRAM [--items 40,160] [--workers 1,4,8] [--runs 3] [--json FILE]
//       [--video] [--quiet 40] [--wait 600]
//
// It writes PNG files, or with --video an MP4 file. Before each run it waits until others use at most 40 %
// of the machine, for 600 seconds at most, and says how busy the machine was when the run started.
//
// Each run is a new process that starts from a finished bundle. Bundling is measured on its own. The
// order of the settings rotates between rounds.
//
// On Linux there is one more setting, "split": one worker on one processor core. Nothing runs at the
// same time there, so the time of each part is processor time. The script says how much of the
// processor time that `time` saw from outside the parts explain.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "../..");
const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: { items: { type: "string", default: "40,160" }, workers: { type: "string", default: "1,4,8" }, runs: { type: "string", default: "3" }, json: { type: "string" }, video: { type: "boolean", default: false }, quiet: { type: "string", default: "40" }, wait: { type: "string", default: "600" } },
});
if (positionals.length !== 1) throw new Error("usage: node benchmarks/render/measure.mjs PROGRAM [options]");
const program = resolve(positionals[0]);
const numbers = (text) => text.split(",").map(Number);
const folder = mkdtempSync(join(tmpdir(), "measure-render-"));

/** Share of all cores that others use, over half a second. */
async function busy() {
  const read = () => cpus().map(({ times }) => [times.idle, Object.values(times).reduce((a, b) => a + b)]);
  const before = read();
  await wait(500);
  const after = read();
  const sum = (k) => after.reduce((all, v, i) => all + v[k] - before[i][k], 0);
  return 1 - sum(0) / sum(1);
}

/** Waits for a quiet machine, and returns the load that the run starts with. */
async function quiet() {
  let load = await busy();
  for (const start = performance.now(); load * 100 > Number(args.quiet) && performance.now() - start < Number(args.wait) * 1000; load = await busy()) await wait(1000);
  return load;
}

/** Runs a program, and returns its wall and processor time in seconds, children included. */
function timed(command) {
  const start = performance.now();
  const done = spawnSync("/usr/bin/time", ["-p", ...command], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
  const wall = (performance.now() - start) / 1000;
  if (done.status !== 0) throw new Error(`${command[0]} ended with ${done.status}: ${done.stderr}`);
  const part = (name) => Number(done.stderr.match(new RegExp(`^${name} +([0-9.]+)$`, "m"))[1]);
  return { wall, processor: part("user") + part("sys") };
}

async function measure(bundle, items, workers) {
  const [output, timings] = [args.video ? join(folder, "out.mp4") : `${join(folder, "frames")}/`, join(folder, "timings.json")];
  const load = await quiet();
  const alone = workers === "split" ? ["taskset", "-c", String(cpus().length - 1)] : [];
  const time = timed([...alone, program, "render", bundle, "Scenes", output, "--props", JSON.stringify({ items }), "--workers", String(workers === "split" ? 1 : workers), "--timings", timings]);
  rmSync(output, { recursive: true });
  return { items, workers, load, ...time, ...JSON.parse(readFileSync(timings, "utf8")), workers };
}

const middle = (list) => list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) / 2)];
/** The median, then the lowest and highest. */
const spread = (list, digits = 1) => `${middle(list).toFixed(digits)} (${Math.min(...list).toFixed(digits)}-${Math.max(...list).toFixed(digits)})`;
const percent = (list) => `${spread(list.map((v) => v * 100), 0)} %`;

try {
  const bundle = join(folder, "bundle");
  const bundling = [];
  const runs = [];
  const settings = numbers(args.items).flatMap((items) => [...(process.platform === "linux" ? ["split"] : []), ...numbers(args.workers)].map((workers) => [items, workers]));
  for (let round = 0; round < Number(args.runs); round++) {
    rmSync(bundle, { recursive: true, force: true });
    bundling.push({ load: await quiet(), ...timed([process.execPath, "packages/dev-bundler/src/cli.ts", "benchmarks/render/project/src/index.tsx", "--out", bundle]) });
    for (let i = 0; i < settings.length; i++) runs.push(await measure(bundle, ...settings[(i + round) % settings.length]));
  }
  if (args.json) writeFileSync(args.json, `${JSON.stringify({ cores: cpus().length, model: cpus()[0].model, bundling, runs }, null, 1)}\n`);

  console.log(`${cpus().length} cores. Median of ${args.runs} runs (lowest-highest). Load is what others used before the run.\n`);
  console.log(`bundle: ${spread(bundling.map((r) => r.wall), 2)} s, processor ${spread(bundling.map((r) => r.processor), 2)} s, load ${percent(bundling.map((r) => r.load))}\n`);
  for (const [items, workers] of settings) {
    const own = runs.filter((r) => r.items === items && r.workers === workers);
    const s = (get) => spread(own.map((r) => get(r) / 1e9), 2);
    console.log(`${items} items, ${workers === "split" ? "1 worker on 1 core" : `${workers} workers`}: ${spread(own.map((r) => r.wall))} s, processor ${spread(own.map((r) => r.processor))} s, load ${percent(own.map((r) => r.load))}`);
    console.log(`  check done after ${s((r) => r.checked_ns)} s, first frame ${s((r) => r.first_frame_ns)} s, peak memory ${spread(own.map((r) => r.peak_rss_bytes / 1e6), 0)} MB`);
    const script = (r) => r.work.script + r.work.check_script;
    if (workers === 1) console.log(`  JavaScript, check included: ${percent(own.map((r) => script(r) / r.total_ns))} of the elapsed time, the check: ${percent(own.map((r) => (r.work.check_script + r.work.check_layout) / r.total_ns))}`);
    if (workers !== "split" && workers !== 1) continue;
    const parts = Object.keys(own[0].work);
    for (const name of parts) if (own[0].work[name] > 0) console.log(`  ${name.padEnd(12)} ${(middle(own.map((r) => r.work[name])) / 1e6 / own[0].frames).toFixed(2)} ms for each frame`);
    if (workers !== "split") continue;
    const picture = (r) => parts.filter((name) => name !== "store").reduce((sum, name) => sum + r.work[name], 0);
    console.log(`  JavaScript, check included: ${percent(own.map((r) => script(r) / picture(r)))} of everything but storing${args.video ? "" : ". There is no encoder in this, so its share of a video is lower"}`);
    console.log(`  the check: ${percent(own.map((r) => (r.work.check_script + r.work.check_layout) / picture(r)))} of the same`);
    console.log(`  the parts are ${percent(own.map((r) => parts.reduce((sum, name) => sum + r.work[name], 0) / 1e9 / r.processor))} of the processor time`);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
