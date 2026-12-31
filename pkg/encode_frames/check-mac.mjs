// Checks complete MP4 files from a Mac: PNG frames go in, and tools/check-video compares every picture of the video.
//
//   node pkg/encode_frames/check-mac.mjs PATH_TO_ENCODE_FRAMES
//
// The first film has 60 frames in which something clearly moves each time. It has to pass every line. The same film with
// two frames swapped, and with one doubled, must miss the line for the order in exactly those pictures.
//
// The second film has boxes that move over strong colours. The encoder misses the line for flat colours there, as
// docs/h264.md says. The check counts by how much, and fails if that is more than what is known.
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

const LIMIT_MS = 60000;
/** The line of check-video for flat colours. */
const FLAT_LINE = 4;
/** What the boxes may miss: the largest error, and the part of all flat pixels over the line. Measured: 14 and 0.0036%. */
const KNOWN = { error: 14, share: 0.00005 };
const root = resolve(import.meta.dirname, "../..");
if (process.argv.length !== 3) {
  console.error("usage: node pkg/encode_frames/check-mac.mjs PATH_TO_ENCODE_FRAMES");
  process.exit(1);
}
const program = resolve(process.argv[2]);

/** Makes a picture. `paint` gets a function that fills a rectangle with a colour. */
function draw(width, height, paint) {
  const data = Buffer.alloc(width * height * 4);
  paint((x, y, w, h, colour) => {
    const row = Buffer.alloc(w * 4, Buffer.from([...colour, 255]));
    for (let at = y; at < y + h; at++) row.copy(data, (at * width + x) * 4);
  });
  return data;
}

/** A checkerboard that moves by 7 pixels in each frame, on flat colour, with a still flat square beside it. */
const board = (number) => draw(640, 360, (fill) => {
  fill(0, 0, 640, 360, [24, 60, 96]);
  for (let i = 0; i < 16; i++) fill(20 + number * 7 + (i % 4) * 25, 40 + (i >> 2) * 25, 25, 25, (i + (i >> 2)) % 2 ? [255, 255, 255] : [0, 0, 0]);
  fill(60, 200, 120, 120, [200, 40, 40]);
});

const STRONG = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255], [255, 0, 255], [200, 40, 40], [40, 60, 200], [30, 140, 90]];

/** Nine large areas, and six boxes that move over them at different speeds. */
const boxes = (number) => draw(1920, 1080, (fill) => {
  for (let i = 0; i < 9; i++) fill((i % 3) * 640, Math.floor(i / 3) * 360, 640, 360, STRONG[i]);
  for (let i = 0; i < 6; i++) fill((number * (3 + i) + i * 300) % 1720, 40 + i * 170, 200, 120, STRONG[(i * 4 + 2) % 9]);
});

function finish(name, done) {
  if (done.error) throw new Error(`${name} cannot be run or took too long: ${done.error.message}`);
  if (done.status !== 0) throw new Error(`${name} ended with ${done.status ?? done.signal}: ${done.stdout}${done.stderr}`);
  return done.stdout.toString();
}

const raw = ({ width, height }) => ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-r", "30", "-i", "-"];

/** Writes the frames as PNG files. */
function store(film, folder) {
  mkdirSync(folder);
  finish("ffmpeg", spawnSync("ffmpeg", ["-v", "error", ...raw(film), "-start_number", "0", "-compression_level", "1", join(folder, "%06d.png")], { input: Buffer.concat(film.frames) }));
}

function encode({ width, height, frames }, video) {
  return finish("encode_frames", spawnSync(program, [video, `${width}`, `${height}`, "30/1"], { input: Buffer.concat(frames), timeout: LIMIT_MS, killSignal: "SIGKILL" })).trim();
}

const percent = (part) => `${(part * 100).toFixed(4)}%`;

/** Counts the flat pixels that are off, and says where they lie. Returns the miss in one line, or nothing. */
function countMisses({ width, height, frames }, video) {
  const size = (width * height * 3) / 2;
  const done = spawnSync("ffmpeg", ["-v", "error", "-i", video, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"], { maxBuffer: size * (frames.length + 1) });
  if (done.error || done.status !== 0 || done.stdout.length !== size * frames.length) throw new Error(`ffmpeg cannot decode ${frames.length} pictures: ${done.error?.message ?? done.stderr}`);
  const flat = sumMisses(frames.map((own, i) => flatMisses(own, done.stdout.subarray(i * size, (i + 1) * size), width, height, FLAT_LINE)));
  const share = flat.over / flat.flat;
  if (flat.error > KNOWN.error) problems.push(`boxes: flat colours are off by ${flat.error}, and ${KNOWN.error} is the most that is known`);
  if (!(share <= KNOWN.share)) problems.push(`boxes: ${percent(share)} of the flat pixels are off by more than ${FLAT_LINE}, and ${percent(KNOWN.share)} is the most that is allowed`);
  if (flat.over === 0) return "";
  for (const { upTo, flat: all, over } of flat.groups) if (all > 0) console.log(`  up to ${upTo} px from another colour: ${percent(over / all)} of ${all} flat pixels are off`);
  const { worst } = flat;
  console.log(`  the worst area, in picture ${worst.picture} at ${worst.x},${worst.y}: ${worst.over} of ${worst.flat} flat pixels, ${worst.nearest} to ${worst.furthest} px from another colour`);
  return `${percent(share)} of the flat pixels in the film with boxes are off by more than ${FLAT_LINE}, by up to ${flat.error}, in ${flat.pictures} of ${frames.length} pictures. Allowed: ${percent(KNOWN.share)}, by up to ${KNOWN.error}`;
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
  const right = Array.from({ length: 60 }, (_, n) => board(n));
  const folder = join(temporary, "board");
  store({ width: 640, height: 360, frames: right }, folder);
  const films = {
    board: { folder, wanted: [], frames: right },
    swapped: { folder, wanted: [20, 21], frames: right.with(20, right[21]).with(21, right[20]) },
    doubled: { folder, wanted: [31], frames: right.with(31, right[30]) },
  };
  // One after the other, because a Mac has one or two encoders for all programs.
  for (const [name, film] of Object.entries(films)) {
    const video = join(temporary, `${name}.mp4`);
    console.log(`${name}: ${encode({ width: 640, height: 360, ...film }, video)}`);
    const { problems: found, results } = await compare(film.folder, video);
    const order = results.filter((r) => r.order !== null && !(r.order >= 1)).map((r) => Number.parseInt(r.name, 10));
    if (!isDeepStrictEqual(order, film.wanted)) problems.push(`${name}: the order is wrong in the pictures [${film.wanted}], but [${order}] were found`);
    if (name !== "board") continue;
    problems.push(...found.map((problem) => `${name}: ${problem}`));
    if (results.some((r) => r.order === null)) problems.push(`${name}: the order of some pictures cannot be compared`);
  }

  const film = { width: 1920, height: 1080, frames: Array.from({ length: 90 }, (_, n) => boxes(n)) };
  const [stored, video] = [join(temporary, "boxes"), join(temporary, "boxes.mp4")];
  store(film, stored);
  console.log(`boxes: ${encode(film, video)}`);
  const { problems: found } = await compare(stored, video);
  problems.push(...found.filter((problem) => !problem.startsWith("a flat colour is off")).map((problem) => `boxes: ${problem}`));
  missed = countMisses(film, video);
} catch (error) {
  problems.push(error.message);
} finally {
  rmSync(temporary, { recursive: true });
}
for (const problem of problems) console.log(`FAILED: ${problem}`);
const passed = "the first film passes every line, and a swapped and a doubled picture are found";
if (problems.length === 0) console.log(missed ? `ok but for one line: ${passed}. MISSED, known: ${missed}.` : `ok: ${passed}. The film with boxes passes every line too.`);
process.exitCode = problems.length === 0 ? 0 : 1;
