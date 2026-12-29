// Runs every engine and configuration in turn, records machine load beside each run, and summarises.
// node measure.mjs run OUTPUT.jsonl [REPEATS] [any-load]
// node measure.mjs summarize FILE.jsonl... | node measure.mjs length OUTPUT.jsonl [REPEATS]
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));

const BUNDLE = "bundles/scene500.js";
const CONFIGS = [["split", 1], ["split", 4], ["split", 8], ["split", 16], ["jump", 150], ["jump", 1]];
const ENGINES = {
  "quickjs-ng source": (mode, count) => ["out/bench", [mode, BUNDLE, count]],
  "quickjs-ng bytecode": (mode, count) => ["out/bench", [mode, BUNDLE, count, "out/scene500.bvjs"]],
  "v8 source": (mode, count) => ["node", ["run-v8.mjs", mode, BUNDLE, count]],
  "v8 code cache": (mode, count) => ["node", ["run-v8.mjs", mode, BUNDLE, count, "out/scene500.v8cache"]],
};
/** Runs only count while other processes use less than this share of the processors. */
const MAX_BUSY_PCT = 25;
const MAX_WAIT_S = 1200;

function processorTimes() {
  let idle = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.irq + times.idle;
  }
  return { idle, total };
}

/** Processor time of finished child processes, in ms. Linux only. */
function childTime() {
  if (process.platform !== "linux") return undefined;
  const fields = readFileSync("/proc/self/stat", "utf8").split(") ")[1].split(" ");
  return (Number(fields[13]) + Number(fields[14])) * 10;
}

/** Share of all processors that everything except our child processes used since `since`. */
function othersPercent(since) {
  const { idle, total } = processorTimes();
  const elapsed = total - since.total;
  const ours = since.child === undefined ? 0 : childTime() - since.child;
  return Math.max(0, (100 * (elapsed - (idle - since.idle) - ours)) / elapsed);
}

const mark = () => ({ ...processorTimes(), child: childTime() });

async function waitForQuiet() {
  const deadline = Date.now() + MAX_WAIT_S * 1000;
  while (Date.now() < deadline) {
    const since = mark();
    await sleep(200);
    const busy = othersPercent(since);
    if (busy <= MAX_BUSY_PCT) return busy;
    await sleep(800);
  }
  throw new Error(`the machine stayed above ${MAX_BUSY_PCT}% busy for ${MAX_WAIT_S} s; run this later`);
}

function runCommand(command, args) {
  const { status, stderr } = spawnSync(command, args, { encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
}

function runOnce(command, args) {
  const start = process.hrtime.bigint();
  const result = spawnSync(command, args.map(String), { encoding: "utf8", maxBuffer: 1 << 26 });
  const process_ns = Number(process.hrtime.bigint() - start);
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr || result.error}`);
  const report = JSON.parse(result.stdout);
  const error = report.lanes.find((lane) => lane.error)?.error;
  if (error) throw new Error(`${command} ${args.join(" ")}: ${error}`);
  return { process_ns, report };
}

async function run(output, repeats, anyLoad) {
  runCommand("out/bench", ["compile", BUNDLE, "out/scene500.bvjs"]);
  runCommand("node", ["run-v8.mjs", "cache", BUNDLE, "out/scene500.v8cache"]);
  writeFileSync(output, "");
  for (let index = 1; index <= repeats; index++) {
    for (const [mode, count] of CONFIGS) {
      for (const [engine, command] of Object.entries(ENGINES)) {
        for (let done = false; !done; ) {
          const before = anyLoad ? undefined : await waitForQuiet();
          const since = mark();
          const result = runOnce(...command(mode, count));
          // Without child times, our own work cannot be told apart from everyone else's.
          const during = since.child === undefined ? undefined : othersPercent(since);
          done = anyLoad || during === undefined || during <= MAX_BUSY_PCT;
          const record = {
            engine, mode, count, run: index, counted: done,
            busy_before_pct: before && Number(before.toFixed(1)), busy_during_pct: during && Number(during.toFixed(1)),
            load1: os.loadavg()[0], ...result,
          };
          appendFileSync(output, `${JSON.stringify(record)}\n`);
        }
      }
    }
  }
}

/**
 * How total time and processor time grow with clip length, at 8 runtimes and three scene sizes.
 * Engines take turns, so that other work on the machine slows them alike.
 */
async function runLengths(output, repeats) {
  writeFileSync(output, "");
  const rows = new Map();
  for (const [nodes, bundle] of [[100, "out/scene100.js"], [500, BUNDLE], [2000, "out/scene2000.js"]]) {
    runCommand("out/bench", ["compile", bundle, `out/length${nodes}.bvjs`]);
    runCommand("node", ["run-v8.mjs", "cache", bundle, `out/length${nodes}.v8cache`]);
    for (let index = 1; index <= repeats; index++) {
      for (const frames of [150, 1200]) {
        for (const [engine, command] of [
          ["quickjs-ng", ["out/bench", ["split", bundle, 8, `out/length${nodes}.bvjs`, frames]]],
          ["v8", ["node", ["run-v8.mjs", "split", bundle, 8, `out/length${nodes}.v8cache`, frames]]],
        ]) {
          const since = mark();
          const { report, process_ns } = runOnce(...command);
          const record = {
            engine, nodes, frames, run: index, cpu_ms: childTime() - since.child, process_ms: ms(process_ns),
            peak_mib: report.peak_rss_bytes / MIB, busy_during_pct: othersPercent(since), load1: os.loadavg()[0],
          };
          appendFileSync(output, `${JSON.stringify(record)}\n`);
          const key = `${nodes}|${frames}|${engine}`;
          rows.set(key, [...(rows.get(key) ?? []), record]);
        }
      }
    }
  }
  table("Whole process at 8 runtimes", ["nodes", "frames", "engine", "runs", "total ms", "processor ms", "peak MiB", "other load %"],
    [...rows].map(([key, runs]) => [...key.split("|"), runs.length, ...["process_ms", "cpu_ms", "peak_mib", "busy_during_pct"].map((f) => spread(runs.map((r) => r[f]), 0))]));
}

const ascending = (values) => [...values].sort((a, b) => a - b);
const quantile = (values, q) => ascending(values)[Math.max(0, Math.ceil(q * values.length) - 1)];
const spread = (values, digits = 2) =>
  `${quantile(values, 0.5).toFixed(digits)} (${Math.min(...values).toFixed(digits)} to ${Math.max(...values).toFixed(digits)})`;
const ms = (ns) => ns / 1e6;
const MIB = 1024 * 1024;

function table(title, header, rows) {
  console.log(`\n${title}\n\n| ${header.join(" | ")} |\n|${header.map((_, i) => (i ? " ---: |" : " --- |")).join("")}`);
  for (const row of rows) console.log(`| ${row.join(" | ")} |`);
}

function summarize(files) {
  const all = files.flatMap((file) => readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line)));
  const records = all.filter((r) => r.counted !== false);
  const engines = [...new Set(records.map((r) => r.engine))];
  const select = (engine, mode, count) => records.filter((r) => r.engine === engine && r.mode === mode && r.count === count);
  const busy = (runs) => {
    const known = runs.map((r) => r.busy_during_pct ?? r.busy_before_pct).filter((pct) => pct !== undefined);
    return known.length ? spread(known, 0) : "n/a"; // macOS with any-load
  };
  const wall = (r) => ms(r.report.wall_ns);

  console.log("Cells show the median run with the lowest and highest run in brackets.");
  if (records.length < all.length) {
    console.log(`${all.length - records.length} of ${all.length} runs were repeated because other processes used more than ${MAX_BUSY_PCT}% of the machine.`);
  }
  const splitRows = [];
  for (const count of [1, 4, 8, 16]) {
    for (const engine of engines) {
      const runs = select(engine, "split", count);
      if (!runs.length) continue;
      // V8 and JavaScriptCore start their own threads and do not report a limit.
      const threads = runs[0].report.threads ?? count;
      splitRows.push([engine, threads < count ? `${count} (${threads} at once)` : count, runs.length, spread(runs.map(wall), 0), spread(runs.map((r) => wall(r) / 150)),
        spread(runs.map((r) => r.report.peak_rss_bytes / MIB), 1), busy(runs)]);
    }
  }
  table("150 frames split over N runtimes, from the first thread start to the last runtime closed",
    ["engine", "runtimes", "runs", "total ms", "ms per frame", "process peak MiB", "other load %"], splitRows);

  const frameTable = (title, mode, count, skip) =>
    table(title, ["engine", "runs", "p50 ms", "p95 ms", "max ms", "other load %"], engines.flatMap((engine) => {
      const runs = select(engine, mode, count);
      if (!runs.length) return [];
      const perRun = runs.map((r) => r.report.lanes[0].frame_ns.slice(skip).map(ms));
      return [[engine, runs.length, ...[0.5, 0.95, 1].map((q) => spread(perRun.map((t) => quantile(t, q)))), busy(runs)]];
    }));
  frameTable("One runtime, next frame (first frame left out)", "split", 1, 1);
  frameTable("One runtime, random jump (first frame left out)", "jump", 150, 1);

  table("Start-up of one runtime in a new process",
    ["engine", "runs", "create ms", "load bundle ms", "first frame ms", "process start to exit ms", "other load %"], engines.flatMap((engine) => {
      const runs = select(engine, "jump", 1);
      if (!runs.length) return [];
      const lane = (pick) => spread(runs.map((r) => ms(pick(r.report.lanes[0]))));
      return [[engine, runs.length, lane((l) => l.open_ns), lane((l) => l.load_ns), lane((l) => l.frame_ns[0]), spread(runs.map((r) => ms(r.process_ns)), 1), busy(runs)]];
    }));
}

const [command, ...args] = process.argv.slice(2);
if (command === "run" && args[0]) await run(args[0], Number(args[1] ?? 20), args[2] === "any-load");
else if (command === "length" && args[0]) await runLengths(args[0], Number(args[1] ?? 5));
else if (command === "summarize" && args.length) summarize(args);
else {
  console.error("usage: node measure.mjs run OUTPUT.jsonl [REPEATS] [any-load] | measure.mjs summarize FILE.jsonl... | measure.mjs length OUTPUT.jsonl [REPEATS]");
  process.exit(2);
}
