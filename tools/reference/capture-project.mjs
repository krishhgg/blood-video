// Renders one composition of a test project with the pinned Remotion, as the reference for judge.mjs.
//
//   node tools/reference/capture-project.mjs --project harbour-notes --composition Small [--out DIR] [--concurrency N]
//
// It renders twice: once as the project is, and once with a reporter that says where the browser put the text.
// Writes:
//   frames/frame-00.png ...  the second render as lossless PNG
//   text.json                for each frame the hash of its PNG in both renders, and its lines of text
//   environment.json         versions, browser flags and command
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { REPO, save, sha256 } from "./lib/files.mjs";
import { textLines } from "./lib/text-lines.mjs";

const { values: args } = parseArgs({
  options: { project: { type: "string" }, composition: { type: "string" }, out: { type: "string" }, concurrency: { type: "string", default: "2" } },
});
if (!args.project || !args.composition) throw new Error("Give --project and --composition");
if (!/^[\w-]+$/.test(args.project) || !existsSync(join(REPO, "fixtures", args.project, "src/Root.tsx"))) {
  throw new Error(`--project must be the name of a folder in fixtures/ with a src/Root.tsx, not "${args.project}". Projects in other places are not supported`);
}
const concurrency = Number(args.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a whole number from 1");
const lab = await import("./lib/remotion.mjs"); // Only now: it needs the installed packages.
const out = resolve(args.out ?? join("out/projects", `${args.project}-${args.composition}`));
rmSync(out, { recursive: true, force: true });
process.chdir(lab.FIXTURES); // Remotion keeps its browser in the node_modules of the current folder.

const temporary = mkdtempSync(join(lab.FIXTURES, ".reference-"));
const { path: browserPath } = await lab.ensureBrowser({ logLevel: "error" });
// Grey edges of text, as in capture-remotion.mjs.
const browser = await lab.openBrowser("chrome", { logLevel: "error", chromiumOptions: { flags: { "disable-lcd-text": true } } });
const bundles = [];

async function render(entry, outputDir) {
  const serveUrl = await lab.bundleProject(args.project, entry);
  bundles.push(serveUrl);
  const shared = { serveUrl, inputProps: {}, puppeteerInstance: browser, logLevel: "error" };
  const composition = await lab.selectComposition({ ...shared, id: args.composition });
  const text = new Map();
  await lab.renderFrames({
    ...shared,
    composition,
    outputDir,
    imageSequencePattern: "frame-[frame].[ext]",
    imageFormat: "png",
    concurrency,
    onStart: () => {},
    onFrameUpdate: () => {},
    onBrowserLog: ({ text: line }) => {
      const match = line.match(/^TEXT (\d+) (.*)$/s);
      if (match) text.set(Number(match[1]), match[2]);
    },
  });
  const files = readdirSync(outputDir).sort();
  if (files.length !== composition.durationInFrames) throw new Error(`Drew ${files.length} of ${composition.durationInFrames} frames`);
  return { composition, text, files, hashes: files.map((file) => sha256(readFileSync(join(outputDir, file)))) };
}

try {
  const plain = await render(undefined, join(temporary, "frames"));
  const entry = join(temporary, "entry.ts");
  const from = (path) => JSON.stringify(relative(temporary, path).replaceAll("\\", "/"));
  writeFileSync(entry, `// @ts-nocheck\nimport { registerRoot } from "remotion";\nimport { measured } from ${from(join(import.meta.dirname, "lib/text-reporter.mjs"))};\nimport { Root } from ${from(join(lab.FIXTURES, args.project, "src/Root"))};\nregisterRoot(measured(Root));\n`);
  const browserFlags = lab.runningBrowser();
  if (!browserFlags.includes("--disable-lcd-text")) throw new Error("The browser runs without --disable-lcd-text");
  const measured = await render(entry, join(out, "frames"));

  const { width, height } = measured.composition;
  const version = execFileSync(browserPath, ["--version"], { encoding: "utf8" }).trim();
  const frames = measured.files.map((_, n) => {
    if (!measured.text.has(n)) throw new Error(`Frame ${n} did not report its text`);
    return { sha256: measured.hashes[n], again: plain.hashes[n], ...textLines(JSON.parse(measured.text.get(n)), width, height) };
  });
  save(join(out, "text.json"), { version: 0, source: `rectangles of the characters in ${version}`, width, height, frames });
  save(join(out, "environment.json"), {
    command: `node tools/reference/capture-project.mjs --project ${args.project} --composition ${args.composition}`,
    ...lab.machine(),
    versions: lab.versions,
    browser: version,
    changedFromRemotionDefaults: ["--disable-lcd-text"],
    browserFlags,
  });
  const differ = frames.flatMap((f, n) => (f.sha256 === f.again ? [] : [n]));
  console.log(`${frames.length} frames, ${frames.reduce((sum, f) => sum + f.lines.length, 0)} lines of text in ${out}`);
  console.log(differ.length === 0 ? "Both renders have the same bytes" : `The renders differ in frame ${differ.join(", ")}`);
} catch (error) {
  // Only the message: a stack trace of Node quotes lines of the installed packages.
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser.close({ silent: true });
  for (const dir of [...bundles, temporary]) rmSync(dir, { recursive: true, force: true });
}
