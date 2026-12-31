// Compares a video with the PNG frames of the same render, every frame and every flat area.
//
//   node tools/check-video/check-video.mjs FRAMES_FOLDER VIDEO [--rate 30/1] [--format mp4|webm] [--json FILE]
//
// FRAMES_FOLDER has 000000.png and up, as `blood-video render ... frames/` writes them. ffmpeg and
// ffprobe must be installed. Nothing here uses our own decoder or colour code.
//
// It fails unless
//  - the video is H.264, or VP9 in a WebM file with --format webm, in 4:2:0, tagged BT.709 and video range, with the size of the frames,
//  - it has exactly as many pictures as there are frames, each at its time, which is within 1 ms
//    in WebM, and decodes without a warning,
//  - the SSIM of every picture is at least 0.97, in Y, Cb and Cr, after ffmpeg converts the PNG frame,
//  - the mean SSIM in Y of the 8x8 windows with an edge or text is at least 0.98 in every picture, because
//    flat areas and gradients hide small shifts from the SSIM of the whole picture,
//  - no picture is closer to the frame before or after than to its own, where they differ in brightness,
//  - every flat pixel of every picture is within 4 of 255 of its PNG frame, in red, green and blue.
//
// A pixel is flat if all pixels up to 16 px away have its colour. Narrower areas are only in the SSIM.
//
// Exit code: 0 passed, 1 failed, 2 could not compare.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { detailGaps, detailSsim, FORMATS, flatError, isWebm, lowestSsim, luma, orderOf, remember, resultProblems, streamProblems, UNDECIDED } from "./lib.mjs";

const LIMITS = { ssim: 0.97, detail: 0.98, flat: 4 };

function run(program, args) {
  const done = spawnSync(program, args, { encoding: "utf8", maxBuffer: 1 << 28 });
  if (done.error) throw new Error(`${program} cannot be started: ${done.error.message}`);
  if (done.status !== 0) throw new Error(`${program} failed: ${done.stderr.trim()}`);
  return done;
}

/**
 * Programs that still run. After an error they would wait for a reader for ever, and this script with them.
 * ffmpeg ends itself on SIGTERM, but not while it waits for a reader. So it gets SIGKILL.
 */
const running = new Set();

/** The pictures that ffmpeg writes to standard output, `size` bytes each. */
async function* pictures(args, size) {
  const child = spawn("ffmpeg", ["-v", "error", ...args, "-f", "rawvideo", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const ended = new Promise((done, fail) => child.on("error", fail).on("close", done));
  running.add(child);
  child.on("close", () => running.delete(child));
  let picture = Buffer.allocUnsafeSlow(size);
  let filled = 0;
  try {
    for await (let chunk of child.stdout) {
      while (chunk.length > 0) {
        const taken = chunk.copy(picture, filled);
        filled += taken;
        chunk = chunk.subarray(taken);
        if (filled === size) {
          yield picture;
          picture = Buffer.allocUnsafeSlow(size);
          filled = 0;
        }
      }
    }
    if ((await ended) !== 0) throw new Error("ffmpeg could not decode the pictures");
    if (filled !== 0) throw new Error(`ffmpeg left ${filled} bytes after the last whole picture`);
  } finally {
    child.kill("SIGKILL");
  }
}

function firstBytes(path) {
  const head = Buffer.alloc(64);
  const file = openSync(path);
  readSync(file, head);
  closeSync(file);
  return head;
}

/** What is wrong with the stream itself. */
function checkStream(video, frames, rate, format, { width, height }) {
  const show = ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream:frame=pts", "-of", "json", video];
  const { streams, frames: shown } = JSON.parse(run("ffprobe", show).stdout);
  if (!streams?.length) return ["there is no video in the file"];
  const problems = streamProblems(streams[0], shown ?? [], { frames, rate, width, height, format });
  if (format === "webm" && !isWebm(firstBytes(video))) problems.push("the file is not WebM");
  const warnings = run("ffmpeg", ["-v", "warning", "-i", video, "-f", "null", "-"]).stderr.trim();
  if (warnings) problems.push(`ffmpeg warns: ${warnings}`);
  return problems;
}

/** The SSIM of each picture: the lowest of Y, Cb and Cr. */
function ssim(input, video, folder) {
  const list = join(folder, "ssim.txt");
  const filter =
    "[0:v]settb=1/30,setpts=N[a];" +
    "[1:v]settb=1/30,setpts=N,scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p[b];" +
    "[a][b]ssim=stats_file=ssim.txt";
  // In this folder, because a filter cannot name every path.
  const done = spawnSync("ffmpeg", ["-v", "error", "-i", video, ...input, "-filter_complex", filter, "-fps_mode", "passthrough", "-f", "null", "-"], { cwd: folder, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`ffmpeg could not compare the pictures: ${done.stderr.trim()}`);
  return lowestSsim(readFileSync(list, "utf8"));
}

async function main() {
  const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { rate: { type: "string", default: "30/1" }, format: { type: "string", default: "mp4" }, json: { type: "string" } } });
  if (positionals.length !== 2) throw new Error("Give the folder with the PNG frames, and the video");
  if (!/^[1-9]\d*\/[1-9]\d*$/.test(args.rate)) throw new Error("--rate is a fraction such as 30/1");
  if (!Object.hasOwn(FORMATS, args.format)) throw new Error("--format is mp4 or webm");
  const [folder, video] = positionals.map((path) => resolve(path));
  const names = readdirSync(folder).filter((name) => name.endsWith(".png")).sort();
  const first = Number.parseInt(names[0], 10);
  names.forEach((name, i) => {
    if (name !== `${String(first + i).padStart(6, "0")}.png`) throw new Error(`${name} is not the frame that should follow`);
  });
  if (names.length === 0) throw new Error(`There are no PNG files in ${folder}`);
  const header = readFileSync(join(folder, names[0]));
  if (header.toString("latin1", 0, 8) !== "\x89PNG\r\n\x1a\n") throw new Error(`${names[0]} is not a PNG file`);
  const size = { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
  const input = ["-framerate", "30", "-start_number", String(first), "-i", join(folder.replaceAll("%", "%%"), "%06d.png")];

  const problems = checkStream(video, names.length, args.rate, args.format, size);
  const results = [];
  const temporary = mkdtempSync(join(tmpdir(), "check-video-"));
  try {
    // Without the right size and number of pictures there is nothing to compare.
    if (!problems.some((problem) => /^(there is|width|height|pix_fmt|nb_read)/.test(problem))) {
      const scores = ssim(input, video, temporary);
      if (scores.length !== names.length) problems.push(`${scores.length} pictures were compared, not ${names.length}`);
      const { width, height } = size;
      const expected = pictures([...input, "-fps_mode", "passthrough", "-pix_fmt", "rgba"], width * height * 4);
      const decoded = pictures(["-i", video, "-fps_mode", "passthrough", "-pix_fmt", "yuv420p"], (width * height * 3) / 2);
      /** The next PNG frame, with its luma. undefined after the last one. */
      const next = async () => {
        const { done, value: rgba } = await expected.next();
        return done ? undefined : { rgba, y: luma(rgba) };
      };
      let before;
      const earlier = [];
      let own = await next();
      for (const [i, score] of scores.entries()) {
        const [after, { done, value }] = await Promise.all([next(), decoded.next()]);
        if (!own || done) throw new Error(`Picture ${i} is missing`);
        for (let at = 3; at < own.rgba.length; at += 4) if (own.rgba[at] !== 255) throw new Error(`${names[i]} is not opaque, so the video cannot be the same`);
        results.push({
          name: names[i], ssim: score, detail: detailSsim(own.y, value, width, height),
          ...orderOf(own.y, [before, after].filter(Boolean).map((other) => other.y), value, earlier), flat: flatError(own.rgba, value, width, height),
        });
        remember(earlier, own.y);
        [before, own] = [own, after];
      }
      // Asking once more also lets both programs end, so that their errors are seen.
      if (own || !(await decoded.next()).done) throw new Error("There are more pictures than were compared");
    }
  } finally {
    for (const child of running) child.kill("SIGKILL");
    rmSync(temporary, { recursive: true });
  }

  if (results.length > 0) {
    const pixels = size.width * size.height;
    const low = results.reduce((a, b) => (b.ssim < a.ssim ? b : a));
    const off = results.reduce((a, b) => (b.flat.error > a.flat.error ? b : a));
    const share = results.reduce((sum, { flat }) => sum + flat.count / pixels, 0) / results.length;
    const mean = results.reduce((sum, r) => sum + r.ssim, 0) / results.length;
    console.log(`${results.length} pictures of ${size.width}x${size.height}`);
    console.log(`SSIM: lowest ${low.ssim.toFixed(6)} in ${low.name}, mean ${mean.toFixed(6)}`);
    console.log(`Flat areas: ${(share * 100).toFixed(1)}% of the pixels, largest error ${off.flat.error} of 255${off.flat.error ? ` in ${off.name} at ${off.flat.x},${off.flat.y}: rgb(${off.flat.found}) instead of rgb(${off.flat.expected})` : ""}`);
    const none = results.filter((r) => r.flat.count === 0).length;
    if (none > 0 && none < results.length) console.log(`${none} pictures have no flat area. Their colours were not checked.`);
    const lowest = (key) => results.filter((r) => r[key] !== null).reduce((a, b) => (a && a[key] <= b[key] ? a : b), undefined);
    const [detail, order] = [lowest("detail"), lowest("order")];
    if (detail) console.log(`SSIM where there is detail: lowest ${detail.detail.toFixed(6)} in ${detail.name}`);
    const gaps = detailGaps(results);
    if (gaps) console.log(gaps);
    const ordered = results.filter((r) => r.order !== null).length;
    console.log(`Order: checked in ${ordered} pictures.${ordered < results.length ? " The others look like both frames beside them." : ""}${order ? ` In ${order.name} the wrong frame comes closest, with ${order.order.toFixed(2)} times the squared error of the right one.` : ""}`);
    console.log("Not checked: whether every small object is right. One under about 33 px can be missing without a failure.");
    problems.push(...resultProblems(results, LIMITS));
  }
  if (args.json) mkdirSync(dirname(resolve(args.json)), { recursive: true });
  if (args.json) writeFileSync(args.json, `${JSON.stringify({ passed: problems.length === 0, problems, limits: LIMITS, results }, null, 1)}\n`);
  const isOpen = (problem) => problem.startsWith(UNDECIDED);
  for (const problem of problems) console.log(`${isOpen(problem) ? "NOT DECIDED" : "FAIL"}: ${problem}`);
  if (problems.length === 0) console.log("PASSED");
  // Not decided is neither a pass nor a failure.
  return problems.length === 0 ? 0 : problems.every(isOpen) ? 3 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
