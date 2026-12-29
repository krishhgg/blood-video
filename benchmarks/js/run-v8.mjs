// Times the scene in V8 through the installed Node, one worker thread (and isolate) per runtime.
// node run-v8.mjs split BUNDLE.js RUNTIMES [CACHE] [FRAMES] | jump BUNDLE.js COUNT [CACHE] | cache BUNDLE.js OUT
import { readFileSync, writeFileSync } from "node:fs";
import { Script } from "node:vm";
import { getHeapStatistics } from "node:v8";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

const FRAMES = 150;
const now = () => process.hrtime.bigint();

function runLane({ bundle, source, cache, frames, startedAt }) {
  const opened = now();
  let handler;
  globalThis.bloodVideo = { onFrame: (fn) => (handler = fn) };
  const script = new Script(source, { filename: bundle, cachedData: cache && Buffer.from(cache) });
  if (cache && script.cachedDataRejected) throw new Error("V8 rejected its code cache");
  script.runInThisContext();
  const loaded = now();
  const lane = {
    first_frame: frames[0],
    open_ns: Number(opened - startedAt),
    load_ns: Number(loaded - opened),
    frame_ns: [],
    output_bytes: 0,
    operations: 0,
    error: "",
  };
  for (const frame of frames) {
    const start = now();
    const bytes = handler(frame, (frame * 1000) / 30).slice();
    lane.frame_ns.push(Number(now() - start));
    lane.output_bytes += bytes.length;
    lane.operations += new DataView(bytes.buffer).getUint32(8, true);
  }
  lane.heap_used_bytes = getHeapStatistics().used_heap_size;
  return lane;
}

function splitFrames(runtimes, total) {
  return Array.from({ length: runtimes }, (_, lane) => {
    const first = Math.floor((total * lane) / runtimes);
    const end = Math.floor((total * (lane + 1)) / runtimes);
    return Array.from({ length: end - first }, (_, i) => (first + i) % FRAMES);
  });
}

function jumpFrames(count) {
  let state = 1;
  return Array.from({ length: count }, () => (state = (state * 48271) % 2147483647) % FRAMES);
}

async function main([mode, bundle, argument, cachePath, total = FRAMES]) {
  const source = readFileSync(bundle, "utf8");
  if (mode === "cache") {
    const script = new Script(source, { filename: bundle });
    globalThis.bloodVideo = { onFrame() {} };
    script.runInThisContext();
    writeFileSync(argument, script.createCachedData());
    return;
  }
  const cache = cachePath && readFileSync(cachePath);
  const ranges = mode === "split" ? splitFrames(Number(argument), Number(total)) : [jumpFrames(Number(argument))];
  const start = now();
  const lanes = await Promise.all(
    ranges.map(
      (frames) =>
        new Promise((resolve, reject) => {
          let lane;
          new Worker(new URL(import.meta.url), { workerData: { bundle, source, cache, frames, startedAt: now() } })
            .on("message", (message) => (lane = message))
            .on("error", reject)
            .on("exit", () => resolve(lane));
        }),
    ),
  );
  const report = {
    engine: `v8 ${process.versions.v8}`,
    runtimes: ranges.length,
    wall_ns: Number(now() - start),
    peak_rss_bytes: process.resourceUsage().maxRSS * 1024,
    lanes,
  };
  process.stdout.write(JSON.stringify(report));
}

if (isMainThread) await main(process.argv.slice(2));
else parentPort.postMessage(runLane(workerData));
