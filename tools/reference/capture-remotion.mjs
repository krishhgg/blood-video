// Renders the title card with the pinned Remotion and records the values its functions return.
//
//   node tools/reference/capture-remotion.mjs [--out DIR] [--part frames|video|values]... [--concurrency N]
//
// Writes, for the parts asked for (default: all):
//   frames/frame-000.png ...  the title card as lossless PNG
//   video.mp4                 the title card with the default H.264 settings
//   values/*.json             interpolate, spring, Easing, Sequence timing and the page's own styles
//   environment.json          versions, browser flags and commands
//   SHA256SUMS                a hash for every file above
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkGreyText } from "./lib/edges.mjs";
import { hashList, listFiles, save } from "./lib/files.mjs";
import * as lab from "./lib/remotion.mjs";

const { values: args } = parseArgs({
  options: {
    out: { type: "string", default: "out/remotion" },
    part: { type: "string", multiple: true, default: ["frames", "video", "values"] },
    concurrency: { type: "string", default: "2" },
  },
});
const out = resolve(args.out);
const concurrency = Number(args.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a whole number from 1");
for (const part of args.part) if (!["frames", "video", "values"].includes(part)) throw new Error(`Unknown part ${part}`);
rmSync(out, { recursive: true, force: true });
process.chdir(lab.FIXTURES); // Remotion keeps its browser in the node_modules of the current folder.

const { path: browserPath } = await lab.ensureBrowser({ logLevel: "error" });
// Remotion's default draws LCD text on Linux, with coloured edges. Our renderer draws grey edges, so the reference must too.
const browser = await lab.openBrowser("chrome", { logLevel: "error", chromiumOptions: { flags: { "disable-lcd-text": true } } });
const shared = { puppeteerInstance: browser, logLevel: "error" };
const serve = {};
const composition = async (project, id) => {
  serve[project] ??= await lab.bundleProject(project);
  return { serveUrl: serve[project], composition: await lab.selectComposition({ serveUrl: serve[project], id, inputProps: {}, ...shared }) };
};

/** Renders a composition of the api-values project and returns what it reported, in order. */
async function observe(id) {
  const seen = [];
  await lab.renderFrames({
    ...(await composition("api-values", id)),
    ...shared,
    inputProps: {},
    outputDir: null,
    onFrameBuffer: () => {},
    onStart: () => {},
    onFrameUpdate: () => {},
    imageFormat: "png",
    concurrency: 1,
    onBrowserLog: ({ text }) => {
      if (text.startsWith("OBSERVED ")) seen.push(text.slice("OBSERVED ".length));
    },
  });
  // A page may report the same frame twice. It must say the same thing both times.
  return [...new Set(seen)].map((text) => JSON.parse(text));
}

try {
  const browserFlags = lab.runningBrowser();
  if (!browserFlags.includes("--disable-lcd-text")) throw new Error("The browser runs without --disable-lcd-text");
  save(join(out, "environment.json"), {
    command: "node tools/reference/capture-remotion.mjs",
    ...lab.machine(),
    versions: lab.versions,
    browser: execFileSync(browserPath, ["--version"], { encoding: "utf8" }).trim(),
    changedFromRemotionDefaults: ["--disable-lcd-text"],
    browserFlags,
  });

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
    const values = await observe("Values");
    const total = values.pop().total;
    if (values.length !== total) throw new Error(`Saw ${values.length} of ${total} cases`);
    for (const [group, cases] of Object.entries(Object.groupBy(values, (v) => v.group))) {
      save(join(out, "values", `${group}.json`), { remotion: lab.versions.remotion, cases: cases.map(({ group: _, ...rest }) => rest) });
    }

    const timing = await observe("SequenceTiming");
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

    const page = await observe("PageDefaults");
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
  await browser.close({ silent: true });
  for (const dir of Object.values(serve)) rmSync(dir, { recursive: true, force: true });
}
save(join(out, "SHA256SUMS"), hashList(out, listFiles(out)));
console.log(`${listFiles(out).length - 1} files written to ${out}`);
