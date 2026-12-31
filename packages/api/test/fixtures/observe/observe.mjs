// Runs the observation project with the installed Remotion and records what it reports. Only its documented API is used.
//
//   npm ci && node observe.mjs SET OUTPUT.json
//
// The README lists the sets.
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, openBrowser, renderFrames, selectComposition } from "@remotion/renderer";

// Sets far from the start. The number is the first of their 60 frames.
const FAR = ["far1000", "far10000", "far100000", "margin0", "margin1000", "margin100000"];
const [set, output] = process.argv.slice(2);
const NEAR = ["development", "heldout", "confirm", "confirm2", "confirm3", "springs", "springs60", "springs50", "limits", "steady", "edges", "edges2", "still", "freeze", "series", "loop", "track", "colors", "mixed", "mixed2", "colors2", "looks", "order", "scenes", "whole", "overlays", "timings", "slides", "halves", "drawn", "drawn2"];
if (![...NEAR, ...FAR].includes(set) || !output) throw new Error("Usage: node observe.mjs SET OUTPUT.json");
const first = FAR.includes(set) ? Number(/\d+$/.exec(set)[0]) : 0;
const here = import.meta.dirname;
process.chdir(here); // The browser is kept in the node_modules of the current folder.
await ensureBrowser({ logLevel: "error" });
const serveUrl = await bundle({ entryPoint: join(here, "src/index.ts"), rootDir: here });
const puppeteerInstance = await openBrowser("chrome", { logLevel: "error" });

async function reports(id, inputProps, range = {}) {
  const seen = new Set();
  const shared = { serveUrl, inputProps, puppeteerInstance, logLevel: "error" };
  const composition = await selectComposition({ ...shared, id });
  await renderFrames({
    timeoutInMilliseconds: 15000,
    ...shared,
    composition,
    ...range,
    outputDir: null,
    onFrameBuffer: () => {},
    onStart: () => {},
    onFrameUpdate: () => {},
    imageFormat: "png",
    concurrency: 2,
    onBrowserLog: ({ text }) => {
      if (text.startsWith("OBSERVED ")) seen.add(text.slice("OBSERVED ".length));
    },
  }).catch((error) => {
    throw new Error(`${id}, after reports ${[...seen].map((text) => JSON.parse(text).index ?? JSON.parse(text).frame)}: ${error.message}`);
  });
  return [...seen].map((text) => JSON.parse(text));
}

try {
  const cases = (await reports("Values", { set })).sort((a, b) => a.index - b.index);
  if (cases.some((item, i) => item.index !== i)) throw new Error("A case is missing or was reported twice with different values");
  const frames = (await (FAR.includes(set) ? reports("Far", { set }, { frameRange: [first, first + 59] }) : reports("Trees", { set }))).sort((a, b) => a.frame - b.frame);
  if (frames.length !== 60 || frames.some((item, i) => item.frame !== first + i)) throw new Error(`Saw ${frames.length} reports for 60 frames`);
  const record = {
    remotion: "4.0.550",
    command: `node observe.mjs ${set} OUTPUT.json`,
    values: cases.reduce((sum, item) => sum + item.outputs.length, 0),
    cases: cases.map(({ index: _, ...item }) => item),
    // For each tree, runs of equal frames: [first frame, last frame, what was in the page].
    trees: frames[0].trees.map((_, tree) => {
      const runs = [];
      for (const { frame, trees } of frames) {
        const last = runs.at(-1);
        if (last && JSON.stringify(last[2]) === JSON.stringify(trees[tree])) last[1] = frame;
        else runs.push([frame, frame, trees[tree]]);
      }
      return runs;
    }),
    ...(set === "still" ? { stills: [...(await reports("Still", {})), ...(await reports("Still-2", {}))].map(({ still }) => still) } : {}),
    ...(set === "development" ? { ...(await reports("Classes", {}))[0], ...(await reports("OddProps", {}))[0] } : {}),
  };
  const rows = (items) => `[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]`;
  writeFileSync(output, `{\n${Object.entries(record).map(([key, value]) => `${JSON.stringify(key)}: ${Array.isArray(value) ? rows(value) : JSON.stringify(value)}`).join(",\n")}\n}\n`);
  console.log(`${record.values} values and ${record.trees.length} trees over 60 frames`);
} catch (error) {
  // The message only: a stack trace would quote code of the installed packages.
  console.error(`Failed: ${error.message.split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  await puppeteerInstance.close({ silent: true });
  rmSync(serveUrl, { recursive: true, force: true });
}
