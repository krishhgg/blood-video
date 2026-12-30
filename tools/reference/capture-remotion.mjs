// Renders the title card with the pinned Remotion and records the values its functions return.
//
//   node tools/reference/capture-remotion.mjs [--out DIR] [--part frames|video|values]... [--concurrency N]
//
// --out must be new or empty. Without it, the script takes a new folder in out/. Writes, for the parts asked for (default: all):
//   frames/frame-000.png ...  the title card as lossless PNG
//   video.mp4                 the title card with the default H.264 settings
//   values/*.json             interpolate, spring, Easing, Sequence timing and the page's own styles
//   environment.json          versions, browser flags and commands
//   SHA256SUMS                a hash for every file above
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkGreyText } from "./lib/edges.mjs";
import { finishFolder, hashList, listFiles, outputFolder, save } from "./lib/files.mjs";

const { values: args } = parseArgs({
  options: {
    out: { type: "string" },
    part: { type: "string", multiple: true, default: ["frames", "video", "values"] },
    concurrency: { type: "string", default: "2" },
  },
});
const concurrency = Number(args.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a whole number from 1");
for (const part of args.part) if (!["frames", "video", "values"].includes(part)) throw new Error(`Unknown part ${part}`);
const out = outputFolder(args.out, "out/remotion");
const lab = await import("./lib/remotion.mjs"); // Only now: it needs the installed packages.

const session = await lab.openSession();
const { shared, composition, observe } = session;

try {
  save(join(out, "environment.json"), session.environment("node tools/reference/capture-remotion.mjs"));

  if (args.part.includes("frames")) {
    await lab.renderFrames({
      ...(await composition("title-card", "TitleCard")),
      ...shared,
      inputProps: {},
      outputDir: join(out, "frames"),
      imageSequencePattern: "frame-[frame].[ext]",
      imageFormat: "png",
      concurrency,
      onStart: () => {},
      onFrameUpdate: () => {},
    });
    checkGreyText(join(out, "frames"));
  }
  if (args.part.includes("video")) {
    await lab.renderMedia({
      ...(await composition("title-card", "TitleCard")),
      ...shared,
      inputProps: {},
      codec: "h264",
      outputLocation: join(out, "video.mp4"),
      concurrency,
    });
  }
  if (args.part.includes("values")) {
    const values = await observe("api-values", "Values");
    const total = values.pop().total;
    if (values.length !== total) throw new Error(`Saw ${values.length} of ${total} cases`);
    for (const [group, cases] of Object.entries(Object.groupBy(values, (v) => v.group))) {
      save(join(out, "values", `${group}.json`), { remotion: lab.versions.remotion, cases: cases.map(({ group: _, ...rest }) => rest) });
    }

    const timing = await observe("api-values", "SequenceTiming");
    const { sources } = timing.find((t) => t.sources);
    const frames = timing.filter((t) => t.observed).sort((a, b) => a.frame - b.frame);
    if (frames.length !== 60 || frames.some((f, i) => f.frame !== i)) throw new Error(`Saw ${frames.length} records for 60 frames`);
    save(join(out, "values", "sequence.json"), {
      remotion: lab.versions.remotion,
      note: "One entry per composition frame, from 0. null: not mounted. Otherwise [useCurrentFrame(), useVideoConfig().durationInFrames].",
      durationInFrames: 60,
      cases: Object.entries(sources).map(([id, source]) => ({
        id,
        source,
        frames: frames.map(({ observed: { [id]: o } }) => o && [o.frame, o.durationInFrames]),
      })),
    });

    const page = await observe("api-values", "PageDefaults");
    const elements = page.filter((p) => p.element);
    const { page: settings } = page.find((p) => p.page) ?? {};
    const box = page.find((p) => p.box);
    if (elements.length !== 15 || !settings || !box) throw new Error(`The page reported ${page.length} records`);
    save(join(out, "values", "page.json"), {
      remotion: lab.versions.remotion,
      note: "Computed styles of new, empty elements in the page of a render, compared with an empty HTML page in the same browser. Only what differs is listed. Custom properties are left out.",
      page: settings,
      box,
      elements,
    });
  }
} finally {
  await session.close();
}
finishFolder(out);
save(join(out, "SHA256SUMS"), hashList(out, listFiles(out)));
console.log(`${listFiles(out).length - 1} files written to ${out}`);
