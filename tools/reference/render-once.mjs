// One complete render in its own process. baseline.mjs starts this and measures it from outside.
//
//   node tools/reference/render-once.mjs OUTPUT.mp4 CONCURRENCY [FRAMES]
import { resolve } from "node:path";
import { rmSync } from "node:fs";

const [output, concurrency, frames] = process.argv.slice(2);
const outputLocation = resolve(output);
const sinceStart = () => performance.now(); // Counts from the start of this process.

const lab = await import("./lib/remotion.mjs");
process.chdir(lab.FIXTURES);
const serveUrl = await lab.bundleProject("title-card");
const bundled = sinceStart();
const composition = await lab.selectComposition({ serveUrl, id: "TitleCard", inputProps: {}, logLevel: "error" });
const selected = sinceStart();
let firstFrame = null;
await lab.renderMedia({
  serveUrl,
  composition,
  inputProps: {},
  codec: "h264",
  outputLocation,
  concurrency: Number(concurrency),
  frameRange: frames ? [0, Number(frames) - 1] : null,
  logLevel: "error",
  onProgress: ({ renderedFrames }) => {
    if (renderedFrames > 0) firstFrame ??= sinceStart();
  },
});
const rendered = sinceStart();
rmSync(serveUrl, { recursive: true, force: true });
if (firstFrame === null) throw new Error("The render reported no frames");
process.stdout.write(`RESULT ${JSON.stringify({ bundle: bundled, select: selected - bundled, firstFrame, render: rendered - selected })}\n`);
