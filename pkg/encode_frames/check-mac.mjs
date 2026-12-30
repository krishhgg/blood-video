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

const [WIDTH, HEIGHT, COUNT] = [640, 360, 60];
const LIMIT_MS = 60000;
/** The line of check-video for flat colours, and the most that we have measured above it. More than that is a new fault. */
const [FLAT_LINE, FLAT_KNOWN] = [4, 14];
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
      const errors = results.map((r) => r.flat.error);
      const missed = errors.filter((error) => error > FLAT_LINE).length;
      if (missed > 0) console.log(`MISSED, known: flat colours are off by more than ${FLAT_LINE} in ${missed} of ${COUNT} pictures, by up to ${Math.max(...errors)}`);
      if (Math.max(...errors) > FLAT_KNOWN) problems.push(`right: flat colours are off by ${Math.max(...errors)}, and ${FLAT_KNOWN} is the most that is known`);
    }
    if (name === "right" && results.some((r) => r.order === null)) problems.push("right: the order of some pictures cannot be compared");
  }
} catch (error) {
  problems.push(error.message);
} finally {
  rmSync(temporary, { recursive: true });
}
for (const problem of problems) console.log(`FAILED: ${problem}`);
if (problems.length === 0) console.log(`ok: all ${COUNT} pictures pass every line that is not named above, and a swapped and a doubled picture are found`);
process.exitCode = problems.length === 0 ? 0 : 1;
