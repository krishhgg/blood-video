// Renders the boxes of fixtures/motion with the pinned Remotion, and records what the browser made of them.
//
//   node tools/reference/capture-motion.mjs [--out DIR]
//
// --out must be new or empty. Without it, the script takes a new folder in out/. Writes:
//   frames/frame-000.png ...  frames 0, 1, 30 and 59 as lossless PNG
//   values/motion.json        style, computed transform and opacity, place and size of each box in these frames
//   environment.json          versions, browser flags and commands
//   SHA256SUMS                a hash for every file above
//
// Fails unless all 60 frames have the same bytes and values in order and in a shuffled order within one page, and these four
// have the same bytes when each is the only frame of its render.
import { join } from "node:path";
import { parseArgs } from "node:util";
import { finishFolder, hashList, listFiles, outputFolder, save } from "./lib/files.mjs";

const { values: args } = parseArgs({ options: { out: { type: "string" } } });
const out = outputFolder(args.out, "out/motion");
const lab = await import("./lib/remotion.mjs"); // Only now: it needs the installed packages.

const KEPT = [0, 1, 30, 59];
const IN_ORDER = Array.from({ length: 60 }, (_, frame) => frame);
// 37 and 60 have no common factor, so each frame comes once. It jumps forwards and backwards, and starts at 11.
const SHUFFLED = IN_ORDER.map((n) => (n * 37 + 11) % 60);

const session = await lab.openSession();

/** The pictures of a render of the project itself, by frame. */
async function pictures(options) {
  const found = new Map();
  await lab.renderFrames({
    ...(await session.composition("motion", "MotionBoxes")),
    ...session.shared,
    ...options,
    outputDir: null,
    onFrameBuffer: (picture, frame) => void found.set(frame, picture),
    onStart: () => {},
    onFrameUpdate: () => {},
    imageFormat: "png",
  });
  return found;
}

/** Pictures and values by frame of the project, from one page that shows the frames in this order. */
async function inOnePage(order) {
  const found = new Map();
  const values = await session.observe("api-values", "MotionFrames", { order }, (picture, n) => void found.set(order[n], picture));
  if (values.map(({ frame }) => frame).join() !== order.join()) throw new Error(`The page reported frames ${values.map(({ frame }) => frame)}`);
  return { pictures: found, values: new Map(values.map(({ frame, boxes }) => [frame, boxes])) };
}

function mustMatch(name, expected, found, frames) {
  const wrong = frames.filter((frame) => !expected.get(frame)?.equals(found.get(frame) ?? Buffer.alloc(0)));
  if (wrong.length > 0) throw new Error(`${name}: other pictures for the frames ${wrong}`);
  console.log(`${name}: ${frames.length} frames with the same bytes`);
}

try {
  save(join(out, "environment.json"), session.environment("node tools/reference/capture-motion.mjs", ["motion"]));

  const reference = await pictures({ concurrency: 2 });
  for (const frame of KEPT) save(join(out, "frames", `frame-${String(frame).padStart(3, "0")}.png`), reference.get(frame));

  for (const frame of KEPT) mustMatch(`frame ${frame} alone`, reference, await pictures({ concurrency: 1, frameRange: frame }), [frame]);
  const inOrder = await inOnePage(IN_ORDER);
  mustMatch("in order in one page", reference, inOrder.pictures, IN_ORDER);
  const shuffled = await inOnePage(SHUFFLED);
  mustMatch("shuffled in one page", reference, shuffled.pictures, IN_ORDER);
  for (const frame of IN_ORDER) {
    if (JSON.stringify(inOrder.values.get(frame)) !== JSON.stringify(shuffled.values.get(frame))) throw new Error(`Frame ${frame} has other values in a shuffled order`);
  }

  save(join(out, "values", "motion.json"), {
    remotion: lab.versions.remotion,
    note: "The four boxes of fixtures/motion, in the order of the source. box: its place and size before the transform, in CSS pixels.",
    frames: KEPT.map((frame) => ({ frame, boxes: shuffled.values.get(frame) })),
  });
} finally {
  await session.close();
}
finishFolder(out);
save(join(out, "SHA256SUMS"), hashList(out, listFiles(out)));
console.log(`${listFiles(out).length - 1} files written to ${out}`);
