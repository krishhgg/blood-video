// Measures complete renders of the title card with the pinned Remotion, at several concurrency values.
//
//   node tools/reference/baseline.mjs [--concurrency 1,2,4] [--runs 5] [--frames N] [--out FILE.json]
//
// Each run is a new process: start Node, bundle, open one browser, render, encode, exit. The order of
// the concurrency values rotates between rounds. One extra run at the start warms the caches and is
// thrown away. --frames shortens the render, to test the script. Leave it out for a real baseline.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { cpus, freemem, loadavg, tmpdir, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";
import { save } from "./lib/files.mjs";
import { processor, watchMemory } from "./lib/processes.mjs";
import { versions } from "./lib/remotion.mjs";
import { choose, concurrencyLevels, summarise } from "./lib/statistics.mjs";
import { system } from "./lib/system.mjs";

const cores = cpus().length;
const { values: args } = parseArgs({
  options: {
    concurrency: { type: "string", default: concurrencyLevels(cores).join(",") },
    runs: { type: "string", default: "5" },
    frames: { type: "string" },
    out: { type: "string", default: "out/baseline.json" },
  },
});
const whole = (text, name) => {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a whole number from 1, got "${text}"`);
  return value;
};
const levels = [...new Set(args.concurrency.split(",").map((n) => whole(n, "--concurrency")))];
const runs = whole(args.runs, "--runs");
const frames = args.frames === undefined ? 150 : whole(args.frames, "--frames");
if (levels.some((n) => n > cores)) throw new Error(`--concurrency can be at most ${cores} on this machine`);
if (frames > 150) throw new Error("The title card has 150 frames");

/** Share of all cores in use over one second, before we start anything. */
async function busy() {
  const read = () => cpus().map(({ times }) => [times.idle, Object.values(times).reduce((a, b) => a + b)]);
  const before = read();
  await wait(1000);
  const after = read();
  const idle = after.reduce((sum, [v], i) => sum + v - before[i][0], 0);
  const total = after.reduce((sum, [, v], i) => sum + v - before[i][1], 0);
  return 1 - idle / total;
}

const work = mkdtempSync(join(tmpdir(), "baseline-"));
async function renderOnce(concurrency) {
  const before = { cpuBusy: await busy(), load1m: loadavg()[0], freeMemory: freemem() };
  const output = join(work, "video.mp4");
  const started = performance.now();
  const child = spawn(process.execPath, [join(import.meta.dirname, "render-once.mjs"), output, String(concurrency), ...(args.frames ? [String(frames)] : [])], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stop = watchMemory(child.pid, process.platform === "linux" ? 100 : 250);
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  let code;
  let total;
  let memory;
  try {
    code = await new Promise((done, fail) => child.on("error", fail).on("close", done));
    total = performance.now() - started;
  } finally {
    memory = stop();
  }
  const result = stdout.match(/^RESULT (.*)$/m);
  if (code !== 0 || !result) throw new Error(`The render at concurrency ${concurrency} failed with code ${code}:\n${stderr.trim().split("\n")[0]}`);
  const outputBytes = statSync(output).size;
  rmSync(output);
  return { concurrency, total, ...JSON.parse(result[1]), memory, before, outputBytes };
}

try {
  const warmup = await renderOnce(levels[0]);
  console.log(`warm-up at concurrency ${levels[0]}: ${(warmup.total / 1000).toFixed(2)} s, not counted`);
  const all = [];
  for (let round = 0; round < runs; round++) {
    for (let i = 0; i < levels.length; i++) {
      const run = await renderOnce(levels[(i + round) % levels.length]);
      all.push({ round, ...run });
      console.log(`round ${round + 1}  concurrency ${run.concurrency}  ${(run.total / 1000).toFixed(2)} s  CPU busy before ${(run.before.cpuBusy * 100).toFixed(0)}%`);
    }
  }
  const summary = levels.map((concurrency) => {
    const mine = all.filter((r) => r.concurrency === concurrency);
    const pss = mine.map((r) => (r.memory.pss === null || r.memory.pssUnreadable > 0 ? null : r.memory.pss));
    return {
      concurrency,
      totalMs: summarise(mine.map((r) => r.total)),
      firstFrameMs: summarise(mine.map((r) => r.firstFrame)),
      renderMs: summarise(mine.map((r) => r.render)),
      peakRssBytes: summarise(mine.map((r) => r.memory.rss)),
      peakPssBytes: pss.includes(null) ? null : summarise(pss),
    };
  });
  const best = choose(summary);

  const options = [`--concurrency ${levels.join(",")}`, `--runs ${runs}`, ...(args.frames ? [`--frames ${frames}`] : [])].join(" ");
  save(resolve(args.out), {
    command: `node tools/reference/baseline.mjs ${options}`,
    machine: { ...system(), cpu: processor(), cores, memoryBytes: totalmem() },
    versions,
    project: "fixtures/title-card",
    frames,
    complete: frames === 150,
    definitions: {
      totalMs: "from starting the Node process to its exit: bundle, one browser start, render, encode",
      firstFrameMs: "from the start of the Node process to the first progress report with a finished frame",
      renderMs: "the renderMedia() call alone",
      peakRssBytes: "highest sum of resident memory over the process tree; pages shared between processes count once for each",
      peakPssBytes: "the same with shared pages divided between their users; Linux only, null when a process could not be read",
    },
    best,
    summary,
    warmup,
    runs: all,
  });

  const seconds = ({ median, min, max }) => `${(median / 1000).toFixed(2)} (${(min / 1000).toFixed(2)} to ${(max / 1000).toFixed(2)})`.padEnd(24);
  console.log(`\nconcurrency  total s, median (range)  first frame s           peak MB`);
  for (const row of summary) {
    const memory = row.peakPssBytes ?? row.peakRssBytes;
    console.log(`${String(row.concurrency).padEnd(13)}${seconds(row.totalMs)} ${seconds(row.firstFrameMs)}${(memory.median / 1e6).toFixed(0)} ${row.peakPssBytes ? "PSS" : "RSS"}`);
  }
  console.log(`\nLowest median: concurrency ${best.concurrency}${best.tiedWith.length ? `. Its range overlaps with ${best.tiedWith.join(", ")}, so this is not a clear winner` : ""}`);
  if (frames !== 150) console.log("This was a shortened render. It is not a baseline.");
} finally {
  rmSync(work, { recursive: true, force: true });
}
