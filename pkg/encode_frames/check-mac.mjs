// Checks complete MP4 files from a Mac: PNG frames go in, and tools/check-video compares every picture of the video.
//
//   node pkg/encode_frames/check-mac.mjs PATH_TO_ENCODE_FRAMES
//
// It makes 60 frames in which something clearly moves each time. The right film has to pass every line but the one for
// flat colours: the encoder misses that one, as docs/h264.md says, and the check prints by how much. The same film with
// two frames swapped, and with one doubled, must miss the line for the order in exactly those pictures.
//
// It needs ffmpeg and a Mac with a hardware encoder. This encodes on the hardware, so close other programs that do.
//
// Exit code: 0 passed, 1 failed.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { flatMisses, sumMisses } from "../../tools/check-video/flat-misses.mjs";

const [WIDTH, HEIGHT, COUNT] = [640, 360, 60];
const LIMIT_MS = 60000;
/** The line of check-video for flat colours. */
const FLAT_LINE = 4;
/** The encoder misses that line. These are the largest error and the largest part of all flat pixels that may be over it. More is a new fault. */
const KNOWN = { error: 14, share: 0 };
const root = resolve(import.meta.dirname, "../..");
if (process.argv.length !== 3) {
  console.error("usage: node pkg/encode_frames/check-mac.mjs PATH_TO_ENCODE_FRAMES");
  process.exit(1);
}
const program = resolve(process.argv[2]);

/** A checkerboard that moves by 7 pixels in each frame, on flat colour, with a still flat square beside it. */
function frame(number) {
  const picture = Buffer.alloc(WIDTH * HEIGHT * 4, Buffer.from([24, 60, 96, 255]));
  const fill = (x, y, w, h, colour) => {
    const row = Buffer.alloc(w * 4, Buffer.from([...colour, 255]));
    for (let at = y; at < y + h; at++) row.copy(picture, (at * WIDTH + x) * 4);
  };
  for (let i = 0; i < 16; i++) fill(20 + number * 7 + (i % 4) * 25, 40 + (i >> 2) * 25, 25, 25, (i + (i >> 2)) % 2 ? [255, 255, 255] : [0, 0, 0]);
  fill(60, 200, 120, 120, [200, 40, 40]);
  return picture;
}

function finish(name, done) {
  if (done.error) throw new Error(`${name} cannot be run or took too long: ${done.error.message}`);
  if (done.status !== 0) throw new Error(`${name} ended with ${done.status ?? done.signal}: ${done.stdout}${done.stderr}`);
  return done.stdout.toString();
}

function encode(frames, video) {
  return finish("encode_frames", spawnSync(program, [video, `${WIDTH}`, `${HEIGHT}`, "30/1"], { input: Buffer.concat(frames), timeout: LIMIT_MS, killSignal: "SIGKILL" }));
}

const percent = (part) => `${(part * 100).toFixed(3)}%`;

/** The pictures of a video as I420. */
function decode(video) {
  const size = (WIDTH * HEIGHT * 3) / 2;
  const done = spawnSync("ffmpeg", ["-v", "error", "-i", video, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"], { maxBuffer: size * (COUNT + 1) });
  if (done.error || done.status !== 0 || done.stdout.length !== size * COUNT) throw new Error(`ffmpeg cannot decode ${COUNT} pictures: ${done.error?.message ?? done.stderr}`);
  return Array.from({ length: COUNT }, (_, i) => done.stdout.subarray(i * size, (i + 1) * size));
}

/** What check-video says about the video, as in its JSON file. */
async function compare(folder, video) {
  const json = `${video}.json`;
  const child = spawn(process.execPath, [join(root, "tools/check-video/check-video.mjs"), folder, video, "--rate", "30/1", "--json", json], { stdio: ["ignore", "pipe", "pipe"] });
  let text = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (more) => (text += more));
  const status = await new Promise((done, fail) => child.on("error", fail).on("close", done));
  // With 2 it could not compare, and there is no file.
  if (status !== 0 && status !== 1) throw new Error(`check-video ended with ${status}: ${text}`);
  return JSON.parse(readFileSync(json, "utf8"));
}

const temporary = mkdtempSync(join(tmpdir(), "check-mac-"));
const problems = [];
let missed = "";
try {
  const right = Array.from({ length: COUNT }, (_, n) => frame(n));
  const folder = join(temporary, "frames");
  mkdirSync(folder);
  finish("ffmpeg", spawnSync("ffmpeg", ["-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`, "-r", "30", "-i", "-", "-start_number", "0", join(folder, "%06d.png")], { input: Buffer.concat(right) }));

  const films = { right: [], swapped: [20, 21], doubled: [31] };
  const frames = { right, swapped: right.with(20, right[21]).with(21, right[20]), doubled: right.with(31, right[30]) };
  // One after the other, because a Mac has one or two encoders for all programs.
  for (const [name, wanted] of Object.entries(films)) {
    const video = join(temporary, `${name}.mp4`);
    const said = encode(frames[name], video).trim();
    const { problems: found, results } = await compare(folder, video);
    const order = results.filter((r) => r.order !== null && !(r.order >= 1)).map((r) => Number.parseInt(r.name, 10));
    console.log(`${name}: ${said}`);
    if (!isDeepStrictEqual(order, wanted)) problems.push(`${name}: the order is wrong in the pictures [${wanted}], but [${order}] were found`);
    if (name === "right") {
      problems.push(...found.filter((problem) => !problem.startsWith("a flat colour is off")).map((problem) => `${name}: ${problem}`));
      const flat = sumMisses(decode(video).map((picture, i) => flatMisses(right[i], picture, WIDTH, HEIGHT, FLAT_LINE)));
      const share = flat.over / flat.flat;
      if (flat.over > 0) {
        missed = `MISSED, known: ${percent(share)} of the flat pixels are off by more than ${FLAT_LINE}, by up to ${flat.error}, in ${flat.pictures} of ${COUNT} pictures (allowed here: ${percent(KNOWN.share)}, up to ${KNOWN.error})`;
        console.log(missed);
        for (const { upTo, flat: all, over } of flat.groups) if (all > 0) console.log(`  up to ${upTo} px from another colour: ${percent(over / all)} of ${all} flat pixels`);
        const { worst } = flat;
        console.log(`  in the worst area, in picture ${worst.picture} at ${worst.x},${worst.y}: ${worst.over} of ${worst.flat} flat pixels, ${worst.nearest} to ${worst.furthest} px from another colour`);
      }
      if (flat.error > KNOWN.error) problems.push(`right: flat colours are off by ${flat.error}, and ${KNOWN.error} is the most that is known`);
      if (share > KNOWN.share) problems.push(`right: ${percent(share)} of the flat pixels are off by more than ${FLAT_LINE}, and ${percent(KNOWN.share)} is the most that is allowed`);
    }
    if (name === "right" && results.some((r) => r.order === null)) problems.push("right: the order of some pictures cannot be compared");
  }
} catch (error) {
  problems.push(error.message);
} finally {
  rmSync(temporary, { recursive: true });
}
for (const problem of problems) console.log(`FAILED: ${problem}`);
if (problems.length === 0) {
  const found = "and a swapped and a doubled picture are found";
  console.log(missed ? `ok but for one line: all ${COUNT} pictures pass the others, ${found}. ${missed}` : `ok: all ${COUNT} pictures pass every line, ${found}`);
}
process.exitCode = problems.length === 0 ? 0 : 1;
