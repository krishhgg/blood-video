// Compares a video with the PNG frames of the same render, every frame and every flat area.
//
//   node tools/check-video/check-video.mjs FRAMES_FOLDER VIDEO [--rate 30/1] [--json FILE]
//
// FRAMES_FOLDER has 000000.png and up, as `blood-video render ... frames/` writes them. ffmpeg and
// ffprobe must be installed. Nothing here uses our own decoder or colour code.
//
// It fails unless
//  - the video is H.264 in 4:2:0, tagged BT.709 and video range, with the size of the frames,
//  - it has exactly as many pictures as there are frames, each at its time, and decodes without a warning,
//  - the SSIM of every picture is at least 0.97, in Y, Cb and Cr, after ffmpeg converts the PNG frame,
//  - every flat pixel of every picture is within 4 of 255 of its PNG frame, in red, green and blue.
//
// A pixel is flat if all pixels up to 16 px away have its colour. Narrower areas are only in the SSIM.
//
// Exit code: 0 passed, 1 failed, 2 could not compare.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { flatError } from "./lib.mjs";

const MIN_SSIM = 0.97;
const MAX_FLAT_ERROR = 4;

function run(program, args) {
  const done = spawnSync(program, args, { encoding: "utf8", maxBuffer: 1 << 28 });
  if (done.error) throw new Error(`${program} cannot be started: ${done.error.message}`);
  if (done.status !== 0) throw new Error(`${program} failed: ${done.stderr.trim()}`);
  return done;
}

/** The pictures that ffmpeg writes to standard output, `size` bytes each. */
async function* pictures(args, size) {
  const child = spawn("ffmpeg", ["-v", "error", ...args, "-f", "rawvideo", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const ended = new Promise((done, fail) => child.on("error", fail).on("close", done));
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
    child.kill();
  }
}

const divide = (text) => {
  const [a, b] = text.split("/").map(Number);
  return a / b;
};

/** What is wrong with the stream itself. */
function checkStream(video, frames, rate, { width, height }) {
  const show = ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream:frame=pts", "-of", "json", video];
  const { streams, frames: shown } = JSON.parse(run("ffprobe", show).stdout);
  if (!streams?.length) return ["there is no video in the file"];
  const [stream] = streams;
  const wanted = {
    codec_name: "h264", pix_fmt: "yuv420p", width, height, r_frame_rate: rate, avg_frame_rate: rate,
    color_range: "tv", color_space: "bt709", color_transfer: "bt709", color_primaries: "bt709", nb_read_frames: String(frames),
  };
  const problems = Object.entries(wanted).filter(([key, value]) => stream[key] !== value).map(([key, value]) => `${key} is ${stream[key]}, not ${value}`);
  const late = shown.findIndex(({ pts }, i) => Math.abs(pts * divide(stream.time_base) * divide(rate) - i) > 1e-6);
  if (late >= 0) problems.push(`picture ${late} has the wrong time`);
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
  return readFileSync(list, "utf8").trim().split("\n").map((line) => Math.min(...["Y", "U", "V"].map((plane) => Number(line.match(new RegExp(` ${plane}:([0-9.]+)`))[1]))));
}

async function main() {
  const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { rate: { type: "string", default: "30/1" }, json: { type: "string" } } });
  if (positionals.length !== 2) throw new Error("Give the folder with the PNG frames, and the video");
  if (!/^[1-9]\d*\/[1-9]\d*$/.test(args.rate)) throw new Error("--rate is a fraction such as 30/1");
  const [folder, video] = positionals.map((path) => resolve(path));
  const names = readdirSync(folder).filter((name) => name.endsWith(".png")).sort();
  const first = Number.parseInt(names[0], 10);
  names.forEach((name, i) => {
    if (name !== `${String(first + i).padStart(6, "0")}.png`) throw new Error(`${name} is not the frame that should follow`);
  });
  if (names.length === 0) throw new Error(`There are no PNG files in ${folder}`);
  const header = readFileSync(join(folder, names[0]));
  const size = { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
  const input = ["-framerate", "30", "-start_number", String(first), "-i", join(folder.replaceAll("%", "%%"), "%06d.png")];

  const problems = checkStream(video, names.length, args.rate, size);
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
      for (const [i, score] of scores.entries()) {
        const [a, b] = await Promise.all([expected.next(), decoded.next()]);
        if (a.done || b.done) throw new Error(`Picture ${i} is missing`);
        for (let at = 3; at < a.value.length; at += 4) if (a.value[at] !== 255) throw new Error(`${names[i]} is not opaque, so the video cannot be the same`);
        results.push({ name: names[i], ssim: score, flat: flatError(a.value, b.value, width, height) });
      }
      await Promise.all([expected.return(), decoded.return()]);
    }
  } finally {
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
    const lowCount = results.filter((r) => r.ssim < MIN_SSIM).length;
    const offCount = results.filter((r) => r.flat.error > MAX_FLAT_ERROR).length;
    if (lowCount > 0) problems.push(`the SSIM is below ${MIN_SSIM} in ${lowCount} pictures`);
    if (offCount > 0) problems.push(`a flat colour is off by more than ${MAX_FLAT_ERROR} in ${offCount} pictures`);
    const none = results.filter((r) => r.flat.count === 0).length;
    if (none === results.length) problems.push("no picture has a flat area, so no colour was checked");
    else if (none > 0) console.log(`${none} pictures have no flat area. Only their SSIM was checked.`);
  }
  if (args.json) writeFileSync(args.json, `${JSON.stringify({ passed: problems.length === 0, problems, limits: { ssim: MIN_SSIM, flat: MAX_FLAT_ERROR }, results }, null, 1)}\n`);
  for (const problem of problems) console.log(`FAIL: ${problem}`);
  if (problems.length === 0) console.log("PASSED");
  return problems.length === 0 ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
