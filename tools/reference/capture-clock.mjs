// Pictures of a project from Chrome, with a clock, timers and random numbers that follow the frames as in our renderer.
//
//   node tools/reference/capture-clock.mjs --entry src/index.ts --composition Name [--public DIR] [--frames 0,20,45] [--out DIR]
//
// For projects that ask for the time or for random numbers. Remotion draws those by the real clock, so two of its renders differ.
// The page has our own animation functions and our own rules for time. So these pictures can show that our renderer draws the page and
// keeps its state right. They say nothing about interpolate(), spring() or whether the rules for time are the right ones.
//
// Linux only. Run `npm ci` in the root of the repository first, and also in tools/reference. --out must be new or empty. All frames up to the last wanted one are
// made in order, in one page. Writes:
//   frames/frame-00.png ...  the wanted frames as lossless PNG
//   asked.json               what the project asked for, and in which frame first (null: while it loaded)
//   environment.json         the composition, versions and browser flags
//   SHA256SUMS
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { environment, launch } from "./lib/browser.mjs";
import { clockPages } from "./lib/clock-page.mjs";
import { DRIVEN, launchDriven } from "./lib/driven-page.mjs";
import { outputFolder, save, saveHashList } from "./lib/files.mjs";

const { values: args } = parseArgs({
  options: { entry: { type: "string" }, composition: { type: "string" }, public: { type: "string" }, frames: { type: "string" }, out: { type: "string" } },
});
if (!args.entry || !args.composition) throw new Error("Give --entry and --composition");
if (process.platform !== "linux") throw new Error("This works on Linux only");
const wanted = args.frames?.split(",").map((text) => {
  if (!/^\d+$/.test(text)) throw new Error(`--frames must be numbers with commas between them, not "${args.frames}"`);
  return Number(text);
});
// By default the usual place: `public` beside the nearest package.json, or else beside the entry.
const publicFolder = resolve(args.public ?? publicOf(dirname(resolve(args.entry))));
const out = outputFolder(args.out, join("out/clock", args.composition.replace(/[^\w-]/g, "_")));

const pages = await clockPages({ entry: resolve(args.entry), publicFolder });
let browser;
try {
  for (const text of pages.warnings) console.log(`Bundler: ${text}`);
  browser = await launchDriven();
  const compositions = await pages.list(browser);
  const composition = compositions[args.composition];
  if (!composition) throw new Error(`There is no composition "${args.composition}". The project has: ${Object.keys(compositions).join(", ") || "none"}`);
  const { durationInFrames } = composition;
  const frames = new Set(wanted ?? Array.from({ length: durationInFrames }, (_, n) => n));
  const last = Math.max(...frames);
  if (last >= durationInFrames) throw new Error(`Frame ${last} does not exist: the composition has ${durationInFrames} frames`);

  const page = await pages.open(browser, args.composition, composition);
  const digits = Math.max(2, String(durationInFrames - 1).length);
  const manySizes = new Set();
  for (let frame = 0; frame <= last; frame++) {
    const png = await page.next({ keep: frames.has(frame) });
    if (!frames.has(frame)) continue;
    save(join(out, "frames", `frame-${String(frame).padStart(digits, "0")}.png`), png);
    for (const address of await page.evaluate(`(${inSeveralSizes})()`)) manySizes.add(address.replace(/^http:\/\/[^/]*/, ""));
  }
  const asked = await page.asked();
  await page.close();
  save(join(out, "asked.json"), asked);
  const ordinary = await launch(); // Ordinary pages, which look at the browser, do not draw in the driven one.
  try {
    save(join(out, "environment.json"), { ...composition, frames: [...frames].sort((a, b) => a - b), drivenBy: DRIVEN, picturesInSeveralSizes: [...manySizes], ...(await environment(ordinary)) });
  } finally {
    await ordinary.close();
  }
  saveHashList(out);
  console.log(`${frames.size} frames in ${out}`);
  const followed = asked.filter((one) => one.followed);
  console.log(followed.length > 0 ? `The project asked for ${followed.map(({ what }) => what).join(", ")}, and got our values` : "The project asked for no time and no random number");
  const loose = asked.filter((one) => !one.followed);
  if (loose.length > 0) console.log(`NOT REPLACED, so another run can give other pictures: ${loose.map(({ what }) => what).join(", ")}`);
  if (manySizes.size > 0) console.log(`Drawn in several sizes in one frame, so pixels of the small ones are not certain (docs/reference-lab.md): ${[...manySizes].join(", ")}`);
  console.log("These pictures can show that the drawing and the state of a page are right. They say nothing about interpolate(), spring() or our rules for time, which are our own here too.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await pages.close();
}

function publicOf(from) {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, "package.json"))) return join(dir, "public");
    if (dirname(dir) === dir) return join(from, "public");
  }
}

/** Runs in the page. The pictures that one frame shows in more than one size. */
function inSeveralSizes() {
  const sizes = new Map();
  for (const element of document.querySelectorAll("*")) {
    const { width, height } = element.getBoundingClientRect();
    const behind = [...getComputedStyle(element).backgroundImage.matchAll(/url\("([^"]*)"\)/g)].map((match) => match[1]);
    for (const address of element.tagName === "IMG" ? [element.currentSrc, ...behind] : behind) {
      if (width > 0 && height > 0) sizes.set(address, (sizes.get(address) ?? new Set()).add(`${width.toFixed(1)} ${height.toFixed(1)}`));
    }
  }
  return [...sizes].filter(([, found]) => found.size > 1).map(([address]) => (address.startsWith("data:") ? `${address.slice(0, 40)}...` : address));
}
