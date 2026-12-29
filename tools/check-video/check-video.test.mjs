import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { flatError, flatPixels, toRgb } from "./lib.mjs";

const paint = (width, height, colour) => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...colour(x, y), 255], (y * width + x) * 4);
  return data;
};

test("a pixel is flat exactly if its whole neighbourhood has one colour", () => {
  let seed = 7;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 40; round++) {
    const [width, height, margin] = [4 + next(20), 4 + next(20), 1 + next(3)];
    const boxes = Array.from({ length: next(4) }, () => [next(width), next(height), next(width), next(height), next(3)]);
    const data = paint(width, height, (x, y) => [boxes.findLast(([l, t, w, h]) => x >= l && y >= t && x < l + w && y < t + h)?.[4] ?? 9, 0, 0]);
    const slow = Array.from({ length: width * height }, (_, at) => {
      for (let y = -margin; y <= margin; y++) for (let x = -margin; x <= margin; x++) {
        const [px, py] = [(at % width) + x, Math.floor(at / width) + y];
        if (px >= 0 && py >= 0 && px < width && py < height && data[(py * width + px) * 4] !== data[at * 4]) return 0;
      }
      return 1;
    });
    assert.deepEqual([...flatPixels(data, width, height, margin)], slow);
  }
});

test("BT.709 samples become the colours of the standard", () => {
  assert.deepEqual(toRgb(16, 128, 128), [0, 0, 0]);
  assert.deepEqual(toRgb(235, 128, 128), [255, 255, 255]);
  // 100% red, green and blue bars: Y'CbCr 63/102/240, 173/42/26 and 32/240/118.
  for (const [code, rgb] of [[[63, 102, 240], [255, 0, 0]], [[173, 42, 26], [0, 255, 0]], [[32, 240, 118], [0, 0, 255]]]) {
    toRgb(...code).forEach((value, i) => assert.ok(Math.abs(value - rgb[i]) <= 1, `${toRgb(...code)}`));
  }
});

test("one wrong flat pixel is found where it is", () => {
  const [width, height] = [64, 48];
  const i420 = new Uint8Array((width * height * 3) / 2).fill(128).fill(126, 0, width * height);
  const grey = toRgb(126, 128, 128);
  const data = paint(width, height, () => grey);
  assert.deepEqual(flatError(data, i420, width, height), { count: width * height, error: 0, x: null, y: null, expected: null, found: null });
  i420[20 * width + 30] = 132;
  const { error, x, y } = flatError(data, i420, width, height);
  assert.deepEqual([error, x, y], [7, 30, 20]);
});

// Whole videos. They need ffmpeg with an H.264 encoder.
const encoders = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" });
const skip = encoders.stdout?.includes("libx264 ") ? false : "ffmpeg with libx264 is not installed";
let folder;
before(() => {
  if (skip) return;
  folder = mkdtempSync(join(tmpdir(), "check-video-test-"));
  mkdirSync(join(folder, "frames"));
  // A moving pattern over two flat areas.
  ffmpeg("-f", "lavfi", "-i", "color=0x3060c0:size=320x240:rate=30", "-f", "lavfi", "-i", "testsrc2=size=320x120:rate=30,scroll=horizontal=0.03", "-filter_complex", "[0]format=gbrp,drawbox=x=0:y=120:w=160:h=120:color=0xe0a020:t=fill[a];[1]format=gbrp[b];[a][b]overlay=0:0:format=gbrp", "-frames:v", "12", "-pix_fmt", "rgb24", "-start_number", "0", join(folder, "frames", "%06d.png"));
});
after(() => folder && rmSync(folder, { recursive: true }));

function ffmpeg(...args) {
  const done = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  assert.equal(done.status, 0, done.stderr);
}

// Set on the pictures, because newer versions of ffmpeg let that win over the options of the output.
const TAGS = "setparams=range=tv:colorspace=bt709:color_trc=bt709:color_primaries=bt709";
function encode(name, { change = "null", tags = TAGS, frames = "frames", rate = "30" } = {}) {
  const video = join(folder, name);
  const convert = `${change},scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p,${tags}`;
  ffmpeg("-framerate", rate, "-i", join(folder, frames, "%06d.png"), "-vf", convert, "-c:v", "libx264", "-crf", "8", "-bf", "0", video);
  return video;
}
function check(video, ...more) {
  const done = spawnSync(process.execPath, [join(import.meta.dirname, "check-video.mjs"), join(folder, "frames"), video, ...more], { encoding: "utf8" });
  return { status: done.status, text: done.stdout + done.stderr };
}

test("a video of the frames passes", { skip }, () => {
  const { status, text } = check(encode("good.mp4"));
  assert.equal(status, 0, text);
  assert.match(text, /12 pictures of 320x240/);
});

test("each wrong video fails for its own reason", { skip }, () => {
  mkdirSync(join(folder, "late"));
  const names = readdirSync(join(folder, "frames")).sort();
  names.forEach((name, i) => copyFileSync(join(folder, "frames", names[Math.max(0, i - 1)]), join(folder, "late", name)));
  const wrong = {
    black: [{ change: "geq=r=0:g=0:b=0" }, /SSIM is below 0\.97 in 12 pictures/],
    late: [{ frames: "late" }, /SSIM is below 0\.97 in 11 pictures/],
    moved: [{ change: "scroll=hpos=0.00625" }, /SSIM is below 0\.97 in 12 pictures/],
    // One colour of one picture, by 7 of 255. The SSIM hardly changes.
    colour: [{ change: "format=gbrp,lutrgb=b='if(between(val,180,200),val+7,val)':enable='eq(n,5)'" }, /^FAIL: a flat colour is off by more than 4 in 1 pictures$/m],
    short: [{ change: "trim=end_frame=11" }, /nb_read_frames is 11, not 12/],
    tags: [{ tags: "null" }, /color_primaries is (undefined|unknown), not bt709/],
    rate: [{ rate: "25" }, /r_frame_rate is 25\/1, not 30\/1/],
  };
  for (const [name, [options, reason]] of Object.entries(wrong)) {
    const { status, text } = check(encode(`${name}.mp4`, options));
    assert.equal(status, 1, `${name}: ${text}`);
    assert.match(text, reason, name);
    if (name === "colour") assert.equal(text.match(/FAIL/g).length, 1, text);
  }
});

test("frames with a gap cannot be compared", { skip }, () => {
  const video = encode("gap.mp4");
  mkdirSync(join(folder, "gap"));
  for (const name of ["000000.png", "000002.png"]) copyFileSync(join(folder, "frames", name), join(folder, "gap", name));
  const done = spawnSync(process.execPath, [join(import.meta.dirname, "check-video.mjs"), join(folder, "gap"), video], { encoding: "utf8" });
  assert.equal(done.status, 2);
  assert.match(done.stderr, /000002\.png is not the frame that should follow/);
});
