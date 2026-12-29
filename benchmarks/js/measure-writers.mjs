// Compares bloodVideo.SceneWriter with the writer in JavaScript, in bundles that use the first one if it is there.
// node measure-writers.mjs TITLE.js MOVING.js OUTPUT.jsonl [ROUNDS]
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const [title, moving, output, rounds = "3"] = process.argv.slice(2);
if (!output || !(Number(rounds) >= 1)) {
  console.error("usage: node measure-writers.mjs TITLE.js MOVING.js OUTPUT.jsonl [ROUNDS]");
  process.exit(2);
}
const SCENES = [
  { name: "Title card", file: title, composition: "TitleCard", length: 150 },
  { name: "500 moving elements", file: moving, composition: "Moving", length: 300 },
];
/** What runs before the bundle, on its first line. */
const WRITERS = { native: "", javascript: "delete bloodVideo.SceneWriter;" };
const MODES = [["project-split", 8], ["project-split", 1], ["project-jump", 150]];

function bench(...args) {
  const busy = () => os.cpus().reduce(([idle, total], { times }) => [idle + times.idle, total + times.user + times.nice + times.sys + times.irq + times.idle], [0, 0]);
  const before = busy();
  const { status, stdout, stderr, error } = spawnSync(`${here}out/bench`, args.map(String), { encoding: "utf8", maxBuffer: 1 << 26 });
  const after = busy();
  if (status !== 0) throw new Error(stderr || String(error));
  return { report: JSON.parse(stdout), busy_processors: os.cpus().length * (1 - (after[0] - before[0]) / Math.max(1, after[1] - before[1])) };
}
const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(q * values.length) - 1)];
const spread = (values, digits = 2) => `${quantile(values, 0.5).toFixed(digits)} (${Math.min(...values).toFixed(digits)} to ${Math.max(...values).toFixed(digits)})`;

mkdirSync(`${here}out`, { recursive: true });
for (const scene of SCENES) {
  const source = readFileSync(scene.file, "utf8");
  scene.bundles = {};
  for (const [writer, first] of Object.entries(WRITERS)) {
    scene.bundles[writer] = `${here}out/${scene.composition}.${writer}.js`;
    writeFileSync(scene.bundles[writer], first + source);
  }
  // Both writers give the same bytes, so only this shows that the bundle uses the native one.
  const probe = `${here}out/${scene.composition}.probe.js`;
  writeFileSync(probe, `bloodVideo.SceneWriter = function () { throw new Error("native writer used"); };${source}`);
  if (!bench("project-jump", probe, scene.composition, scene.length, 1).report.lanes[0].error.includes("native writer used")) throw new Error(`${scene.file} does not use bloodVideo.SceneWriter`);
}

const records = [];
for (let round = 1; round <= Number(rounds); round++) {
  for (const scene of SCENES) {
    for (const [mode, count] of MODES) {
      const sizes = new Set();
      // The writers take turns at going first, so that other work on the machine slows both alike.
      const writers = round % 2 ? Object.keys(WRITERS) : Object.keys(WRITERS).reverse();
      for (const writer of writers) {
        const { report, busy_processors } = bench(mode, scene.bundles[writer], scene.composition, scene.length, count);
        const error = report.lanes.find((lane) => lane.error)?.error;
        if (error) throw new Error(`${scene.name}, ${writer}: ${error}`);
        sizes.add(report.lanes.reduce((sum, lane) => sum + lane.output_bytes, 0));
        records.push({ round, scene: scene.name, mode, count, writer, busy_processors, load1: os.loadavg()[0], report });
      }
      if (sizes.size !== 1) throw new Error(`${scene.name}: the writers sent different sizes`);
    }
  }
}
writeFileSync(output, records.map((record) => `${JSON.stringify(record)}\n`).join(""));

console.log(`Median of ${rounds} runs, with the lowest and highest in brackets. ${os.cpus().length} processors.\n`);
console.log("| Scene | Writer | 8 runtimes, ms per frame | Peak MB | Next frame, p95 ms | Random jump, p95 ms | Busy processors: 8 runtimes, next, jump |\n| --- | --- | ---: | ---: | ---: | ---: | --- |");
for (const { name, length } of SCENES) {
  for (const writer of Object.keys(WRITERS)) {
    const [eight, next, jump] = MODES.map(([mode, count]) => records.filter((r) => r.scene === name && r.writer === writer && r.mode === mode && r.count === count));
    // The first frame builds the whole tree.
    const p95 = (runs) => spread(runs.map(({ report }) => quantile(report.lanes[0].frame_ns.slice(1), 0.95) / 1e6));
    console.log(`| ${name} | ${writer} | ${spread(eight.map(({ report }) => report.wall_ns / 1e6 / length))} | ${spread(eight.map(({ report }) => report.peak_rss_bytes / 1e6), 1)} | ${p95(next)} | ${p95(jump)} | ${[eight, next, jump].map((runs) => spread(runs.map((r) => r.busy_processors), 1)).join("; ")} |`);
  }
}
