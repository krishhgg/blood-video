import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { CONVERT, closeness, detailGaps, detailSsim, flatError, flatPixels, lowestSsim, resultProblems, streamProblems, toRgb } from "./lib.mjs";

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

test("a pixel 16 px from another colour is not flat, and one 17 px away is", () => {
  const flat = flatPixels(paint(64, 1, (x) => [x < 20 ? 0 : 9, 0, 0]), 64, 1);
  assert.deepEqual([flat[3], flat[4], flat[35], flat[36]], [1, 0, 0, 1]);
});

const STREAM = {
  codec_name: "h264", pix_fmt: "yuv420p", width: 640, height: 360, r_frame_rate: "30/1", avg_frame_rate: "30/1", time_base: "1/15360",
  color_range: "tv", color_space: "bt709", color_transfer: "bt709", color_primaries: "bt709", nb_read_frames: "3",
};
const WANTED = { frames: 3, rate: "30/1", width: 640, height: 360 };
const TIMES = [{ pts: 0 }, { pts: 512 }, { pts: 1024 }];

test("every property of the stream counts", () => {
  assert.deepEqual(streamProblems(STREAM, TIMES, WANTED), []);
  for (const key of Object.keys(STREAM).filter((key) => key !== "time_base")) {
    for (const value of ["other", undefined]) assert.deepEqual(streamProblems({ ...STREAM, [key]: value }, TIMES, WANTED), [`${key} is ${value}, not ${STREAM[key]}`]);
  }
});

test("rates are compared as numbers", () => {
  for (const rate of ["30/1", "60/2", "90/3"]) assert.deepEqual(streamProblems(STREAM, TIMES, { ...WANTED, rate }), []);
  const ntsc = { ...STREAM, r_frame_rate: "30000/1001", avg_frame_rate: "30000/1001", time_base: "1/30000" };
  assert.deepEqual(streamProblems(ntsc, [{ pts: 0 }, { pts: 1001 }, { pts: 2002 }], { ...WANTED, rate: "60000/2002" }), []);
  // The time of three pictures does not show this difference.
  for (const wrong of ["0/0", "2997/100"]) assert.deepEqual(streamProblems({ ...STREAM, avg_frame_rate: wrong }, TIMES, WANTED), [`avg_frame_rate is ${wrong}, not 30/1`]);
});

test("the pixels are square", () => {
  for (const shape of [undefined, "N/A", "0:1", "1:1"]) assert.deepEqual(streamProblems({ ...STREAM, sample_aspect_ratio: shape }, TIMES, WANTED), []);
  for (const shape of ["2:1", "1:2", "nonsense"]) assert.deepEqual(streamProblems({ ...STREAM, sample_aspect_ratio: shape }, TIMES, WANTED), [`the pixels are not square: sample_aspect_ratio is ${shape}, not 1:1`]);
});

test("a picture with a wrong time or without one is found", () => {
  for (const pts of [511, undefined, "N/A"]) assert.deepEqual(streamProblems(STREAM, [{ pts: 0 }, { pts }, { pts: 1024 }], WANTED), ["picture 1 has the wrong time"]);
});

test("the SSIM of ffmpeg can be negative", () => {
  assert.deepEqual(lowestSsim("n:1 Y:-0.411594 U:1.000000 V:1.000000 All:0.1 (1.0)\nn:2 Y:0.99 U:0.98 V:1.000000 All:0.9 (1.0)\n"), [-0.411594, 0.98]);
  assert.throws(() => lowestSsim("n:1 Y:nan U:1 V:1"), /no SSIM for Y/);
});

test("each limit counts, and what is not a number breaks it", () => {
  const limits = { ssim: 0.97, detail: 0.98, flat: 4 };
  const good = { name: "a", ssim: 0.97, detail: 0.98, order: 1, flat: { count: 1, error: 4 } };
  assert.deepEqual(resultProblems([good, { ...good, detail: null, order: null, flat: { count: 0, error: 0 } }], limits), []);
  const bad = [{ ssim: 0.969 }, { ssim: NaN }, { detail: 0.979 }, { detail: NaN }, { order: 0.99 }, { order: NaN }, { flat: { count: 1, error: 5 } }, { flat: { count: 1, error: NaN } }];
  for (const change of bad) {
    const problems = resultProblems([good, { ...good, name: "b", ...change }], limits);
    // A wrong order also gets a line about right videos that are coarse.
    assert.equal(problems.length, "order" in change ? 2 : 1, JSON.stringify(change));
    assert.match(problems[0], /in 1 pictures, the first is b$/);
    if ("order" in change) assert.match(problems[1], /a right video with few bits can fail this too/);
  }
  assert.deepEqual(resultProblems([{ ...good, flat: { count: 0, error: 0 } }], limits), ["no picture has a flat area, so no colour was checked"]);
});

test("pictures without edges or text are named as not checked", () => {
  const [a, b, c] = [{ name: "a", detail: 1 }, { name: "b", detail: null }, { name: "c", detail: null }];
  assert.equal(detailGaps([a]), "");
  assert.match(detailGaps([a, b, c]), /^Detail not checked in 2 of 3 pictures.*: b, c\./);
  assert.match(detailGaps([b, c]), /not checked in any picture.*would NOT be found/);
});

test("the SSIM of the detail leaves flat windows out", () => {
  const [width, height] = [64, 16];
  const own = Float32Array.from({ length: width * height }, (_, i) => (i % width < 16 ? 40 + 20 * (i % 4) : 100));
  assert.equal(detailSsim(own, own, width, height), 1);
  assert.equal(detailSsim(new Float32Array(width * height).fill(50), own, width, height), null);
  // A gradient is no detail either.
  assert.equal(detailSsim(own.map((_, i) => 50 + (i % width)), own, width, height), null);
  const worse = own.map((v, i) => (i % width < 16 ? 160 - v : v));
  assert.ok(detailSsim(own, worse, width, height) < 0);
  // Other values in the flat part change nothing.
  assert.equal(detailSsim(own, own.map((v, i) => (i % width >= 24 ? 0 : v)), width, height), 1);
});

test("a picture is closer to the frame that it shows, however small the difference", () => {
  const own = new Float32Array(100).fill(80);
  const other = own.with(42, 90);
  assert.ok(closeness(own, other, own.with(42, 82)) > 1);
  assert.ok(closeness(own, other, own.with(42, 88)) < 1);
  assert.equal(closeness(own, own, other), null);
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
function encode(name, { change = "null", tags = TAGS, frames = "frames", rate = "30", crf = "8" } = {}) {
  const video = join(folder, name);
  const convert = `${change},${CONVERT},${tags}`;
  ffmpeg("-framerate", rate, "-i", join(folder, frames, "%06d.png"), "-vf", convert, "-c:v", "libx264", "-crf", crf, "-bf", "0", video);
  return video;
}
function check(video, { frames = "frames" } = {}, ...more) {
  const done = spawnSync(process.execPath, [join(import.meta.dirname, "check-video.mjs"), join(folder, frames), video, ...more], { encoding: "utf8", timeout: 60_000 });
  assert.equal(done.signal, null, "the script did not end within 60 seconds");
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
    colour: [{ change: "format=gbrp,lutrgb=b='if(between(val,180,200),val+7,val)':enable='eq(n,5)'" }, /^FAIL: a flat colour is off by more than 4 in 1 pictures, the first is 000005\.png$/m],
    short: [{ change: "trim=end_frame=11" }, /nb_read_frames is 11, not 12/],
    wide: [{ change: "setsar=2" }, /^FAIL: the pixels are not square: sample_aspect_ratio is 2:1, not 1:1$/m],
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

test("in a flat scene, small shifts and frames in the wrong order are found although the whole SSIM is good", { skip }, () => {
  // A textured card that moves by 2 px for each frame, on a gradient with a flat strip below.
  const scene = (name) => {
    mkdirSync(join(folder, name));
    ffmpeg("-f", "lavfi", "-i", "gradients=size=640x360:rate=30:c0=0x17414a:c1=0x0b1f24:x0=0:y0=0:x1=639:y1=359:speed=0.00001", "-f", "lavfi", "-i", "testsrc2=size=160x100:rate=30,trim=end_frame=1,loop=-1:1", "-filter_complex", "[0]format=gbrp,drawbox=y=280:h=80:color=0x17414a:t=fill[a];[1]format=gbrp[b];[a][b]overlay=x='100+2*n':y=120:format=gbrp:shortest=1", "-frames:v", "8", "-pix_fmt", "rgb24", "-start_number", "0", join(folder, name, "%06d.png"));
    return readdirSync(join(folder, name)).sort();
  };
  const names = scene("card");
  const reorder = (name, order) => {
    mkdirSync(join(folder, name));
    order.forEach((from, i) => copyFileSync(join(folder, "card", names[from]), join(folder, name, names[i])));
    return { frames: name };
  };
  const shift = (px) => ({ frames: "card", change: `format=gbrp,geq=r='r(X-${px},Y)':g='g(X-${px},Y)':b='b(X-${px},Y)'` });
  const right = check(encode("card.mp4", { frames: "card" }), { frames: "card" });
  assert.equal(right.status, 0, right.text);
  const wrong = {
    twice: [reorder("twice", [0, 1, 2, 3, 3, 5, 6, 7]), /closer than the right one in 1 pictures, the first is 000004\.png/],
    swapped: [reorder("swapped", [0, 1, 2, 4, 3, 5, 6, 7]), /closer than the right one in 2 pictures, the first is 000003\.png/],
    half: [shift(0.5), /where there is detail is below 0\.98 in 8 pictures/],
    whole: [shift(1), /where there is detail is below 0\.98 in 8 pictures/],
  };
  for (const [name, [options, reason]] of Object.entries(wrong)) {
    const { status, text } = check(encode(`card-${name}.mp4`, options), { frames: "card" });
    assert.equal(status, 1, `${name}: ${text}`);
    assert.match(text, reason, name);
    assert.doesNotMatch(text, /the SSIM is below/, `${name} is here because the SSIM of the whole picture does not find it`);
  }
});

test("colour in its right place scores better than half a pixel beside it", { skip }, () => {
  // Coloured stripes above a flat area. Their edges are on even and odd columns.
  const [width, height, count] = [320, 240, 2];
  const colours = [[200, 60, 40], [60, 80, 190], [40, 150, 70], [210, 170, 50], [90, 90, 90]];
  const rgb = Buffer.alloc(width * height * 3);
  const colourAt = (x, y) => colours[y < 120 ? Math.floor(x / 23) % 5 : 1];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgb.set(colourAt(x, y), (y * width + x) * 3);
  // Converted here, because this test must not trust what ffmpeg does with the place of the colour.
  const convert = (weights) => {
    const luma = [];
    const [blue, red] = [[], []];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const [r, g, b] = colourAt(x, y);
      luma.push(16 + (219 * (0.2126 * r + 0.7152 * g + 0.0722 * b)) / 255);
    }
    for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
      let [r, g, b, all] = [0, 0, 0, 0];
      for (const [step, weight] of weights) for (const row of [y, y + 1]) {
        const c = colourAt(Math.min(width - 1, Math.max(0, x + step)), row);
        [r, g, b, all] = [r + weight * c[0], g + weight * c[1], b + weight * c[2], all + weight];
      }
      const light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / all;
      blue.push(128 + (224 * (b / all - light)) / 1.8556 / 255);
      red.push(128 + (224 * (r / all - light)) / 1.5748 / 255);
    }
    return Buffer.from([...luma, ...blue, ...red].map(Math.round));
  };
  mkdirSync(join(folder, "colour stripes"));
  const raw = join(folder, "stripes.raw");
  writeFileSync(raw, Buffer.concat(Array(count).fill(rgb)));
  ffmpeg("-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-r", "30", "-i", raw, "-start_number", "0", join(folder, "colour stripes", "%06d.png"));
  const score = (name, weights) => {
    const [data, video, json] = ["yuv", "mp4", "json"].map((end) => join(folder, `${name}.${end}`));
    writeFileSync(data, Buffer.concat(Array(count).fill(convert(weights))));
    ffmpeg("-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", `${width}x${height}`, "-r", "30", "-i", data, "-vf", TAGS, "-c:v", "libx264", "-crf", "8", "-bf", "0", video);
    const { status, text } = check(video, { frames: "colour stripes" }, "--json", json);
    return { status, text, ssim: Math.min(...JSON.parse(readFileSync(json, "utf8")).results.map((r) => r.ssim)) };
  };
  // The middle of the weights is the left column, and then half a pixel to the right of it.
  const right = score("colour-left", [[-1, 1], [0, 2], [1, 1]]);
  const moved = score("colour-middle", [[0, 1], [1, 1]]);
  assert.equal(right.status, 0, right.text);
  assert.ok(right.ssim > moved.ssim + 0.002, `right ${right.ssim}, moved ${moved.ssim}`);
});

test("an inverted picture fails, and the result is written", { skip }, () => {
  mkdirSync(join(folder, "stripes"));
  ffmpeg("-f", "lavfi", "-i", "color=black:size=320x240:rate=30,format=gbrp,geq=r='255*mod(floor(X/8),2)*lt(Y,160)':g='255*mod(floor(X/8),2)*lt(Y,160)':b='255*mod(floor(X/8),2)*lt(Y,160)'", "-frames:v", "2", "-pix_fmt", "rgb24", "-start_number", "0", join(folder, "stripes", "%06d.png"));
  const json = join(folder, "new folder", "result.json");
  const { status, text } = check(encode("inverted.mp4", { frames: "stripes", change: "format=gbrp,negate" }), { frames: "stripes" }, "--json", json);
  assert.equal(status, 1, text);
  const { passed, results } = JSON.parse(readFileSync(json, "utf8"));
  assert.equal(passed, false);
  assert.ok(results[0].ssim < 0, `${results[0].ssim}`);
});

test("a damaged picture is found", { skip }, () => {
  const bytes = readFileSync(encode("whole.mp4"));
  // The last picture is at the end of the media data, which comes before the index here.
  const end = bytes.indexOf("moov") - 4;
  assert.ok(end > 2000);
  bytes.fill(0x55, end - 600, end - 100);
  writeFileSync(join(folder, "damaged.mp4"), bytes);
  const { status, text } = check(join(folder, "damaged.mp4"));
  assert.equal(status, 1, text);
  assert.match(text, /ffmpeg warns/);
});

test("frames that are not opaque, or not PNG files, cannot be compared", { skip }, () => {
  mkdirSync(join(folder, "clear"));
  ffmpeg("-i", join(folder, "frames", "000000.png"), "-vf", "format=rgba,colorchannelmixer=aa=0.5", join(folder, "clear", "000000.png"));
  const video = encode("one.mp4", { change: "trim=end_frame=1" });
  const clear = check(video, { frames: "clear" });
  assert.equal(clear.status, 2, clear.text);
  assert.match(clear.text, /000000\.png is not opaque/);
  mkdirSync(join(folder, "text"));
  writeFileSync(join(folder, "text", "000000.png"), "this is not a picture at all");
  const other = check(video, { frames: "text" });
  assert.equal(other.status, 2, other.text);
  assert.match(other.text, /is not a PNG file/);
});

test("a frame that is not opaque ends the script, however many follow", { skip }, () => {
  mkdirSync(join(folder, "first clear"));
  ffmpeg("-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30,format=rgba,colorchannelmixer=aa=0.5:enable='eq(n,0)'", "-frames:v", "20", "-start_number", "0", join(folder, "first clear", "%06d.png"));
  const { status, text } = check(encode("first-clear.mp4", { frames: "first clear" }), { frames: "first clear" });
  assert.equal(status, 2, text);
  assert.match(text, /000000\.png is not opaque/);
});

test("in slow fades, right videos pass and wrong orders fail", { skip }, () => {
  // Each colour changes by one step of one channel for each frame. Often the brightness of the video stays the same.
  const colours = { blue: "b='190+N'", green: "g='90+N'", red: "r='40+N'", down: "b='200-N'" };
  for (const [name, change] of Object.entries(colours)) {
    mkdirSync(join(folder, name));
    const all = { r: "48", g: "96", b: "192", ...Object.fromEntries([change.split("=").map((part) => part.replaceAll("'", ""))]) };
    ffmpeg("-f", "lavfi", "-i", `color=black:size=160x96:rate=30,format=gbrp,geq=r='${all.r}':g='${all.g}':b='${all.b}'`, "-frames:v", "20", "-pix_fmt", "rgb24", "-start_number", "0", join(folder, name, "%06d.png"));
    const { status, text } = check(encode(`${name}.mp4`, { frames: name, crf: "0" }), { frames: name });
    assert.equal(status, 0, `${name}: ${text}`);
  }
  // Green changes the brightness in most frames, so doubled and swapped pictures are found.
  const names = readdirSync(join(folder, "green")).sort();
  for (const [name, order] of Object.entries({ "green twice": [0, 1, 2, 3, 3, 5], "green swapped": [0, 1, 2, 4, 3, 5] })) {
    mkdirSync(join(folder, name));
    mkdirSync(join(folder, `${name} right`));
    order.forEach((from, i) => {
      copyFileSync(join(folder, "green", names[from * 3]), join(folder, name, names[i]));
      copyFileSync(join(folder, "green", names[i * 3]), join(folder, `${name} right`, names[i]));
    });
    const { status, text } = check(encode(`${name}.mp4`, { frames: name, crf: "0" }), { frames: `${name} right` });
    assert.equal(status, 1, `${name}: ${text}`);
    assert.match(text, /closer than the right one/, name);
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
