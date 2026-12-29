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
// One browser for both calls, with Remotion's own flags. Without it, each call would start its own.
const browser = await lab.openBrowser("chrome", { logLevel: "error" });
const opened = sinceStart();
const shared = { puppeteerInstance: browser, logLevel: "error" };
let selected;
let rendered;
let firstFrame = null;
try {
  const composition = await lab.selectComposition({ serveUrl, id: "TitleCard", inputProps: {}, ...shared });
  selected = sinceStart();
  await lab.renderMedia({
    serveUrl,
    composition,
    ...shared,
    inputProps: {},
    codec: "h264",
    outputLocation,
    concurrency: Number(concurrency),
    frameRange: frames ? [0, Number(frames) - 1] : null,
    onProgress: ({ renderedFrames }) => {
      if (renderedFrames > 0) firstFrame ??= sinceStart();
    },
  });
  rendered = sinceStart();
} finally {
  await browser.close({ silent: true });
  rmSync(serveUrl, { recursive: true, force: true });
}
if (firstFrame === null) throw new Error("The render reported no frames");
process.stdout.write(`RESULT ${JSON.stringify({ bundle: bundled, openBrowser: opened - bundled, select: selected - opened, firstFrame, render: rendered - selected })}\n`);
