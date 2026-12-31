import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { closeness, detailGaps, detailSsim, flatError, flatPixels, isWebm, lowestSsim, orderOf, remember, resultProblems, streamProblems, toRgb } from "./lib.mjs";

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

const WEBM = { ...STREAM, codec_name: "vp9", time_base: "1/1000" };
const webmProblems = (times, rate = "30/1") =>
  streamProblems({ ...WEBM, r_frame_rate: rate, avg_frame_rate: rate, nb_read_frames: String(times.length) }, times.map((pts) => ({ pts })), { ...WANTED, frames: times.length, rate, format: "webm" });

test("in WebM each picture is within 1 ms of its time", () => {
  for (const rate of ["30/1", "30000/1001", "24000/1001", "60/1"]) {
    const [a, b] = rate.split("/").map(Number);
    const exact = Array.from({ length: 3000 }, (_, i) => (i * 1000 * b) / a);
    for (const whole of [Math.round, Math.floor, Math.ceil]) assert.deepEqual(webmProblems(exact.map(whole), rate), [], rate);
    for (const at of [0, 7, 2999]) for (const off of [2, -2]) {
      assert.deepEqual(webmProblems(exact.map((ms, i) => Math.round(ms) + (i === at ? off : 0)), rate), [`picture ${at} has the wrong time`]);
    }
  }
  assert.deepEqual(webmProblems([0, undefined, 67]), ["picture 1 has the wrong time"]);
  // A clock that is 0.01% slow. It is 1 ms late after 10 seconds.
  const slow = Array.from({ length: 600 }, (_, i) => (i * 1000 * 1.0001) / 30);
  assert.match(webmProblems(slow).join(), /^picture 30\d has the wrong time$/);
  // 33 ms for each picture, as if the rest did not matter.
  assert.deepEqual(webmProblems(Array.from({ length: 60 }, (_, i) => i * 33)), ["picture 4 has the wrong time"]);
});

test("the 1 ms is only for WebM, and each format has its codec", () => {
  assert.deepEqual(streamProblems({ ...WEBM, codec_name: "h264" }, [{ pts: 0 }, { pts: 33 }, { pts: 67 }], WANTED), ["picture 1 has the wrong time"]);
  assert.deepEqual(streamProblems(WEBM, [{ pts: 0 }, { pts: 33 }, { pts: 67 }], { ...WANTED, format: "webm" }), []);
  assert.deepEqual(streamProblems({ ...WEBM, codec_name: "h264" }, [{ pts: 0 }, { pts: 33 }, { pts: 67 }], { ...WANTED, format: "webm" }), ["codec_name is h264, not vp9"]);
});

test("a file is WebM only if its header says so", () => {
  const head = (type) => Buffer.concat([Buffer.from("1a45dfa39f4286810142f7810142f2810442f381084282", "hex"), Buffer.from([0x80 + type.length]), Buffer.from(type), Buffer.alloc(30)]);
  assert.equal(isWebm(head("webm")), true);
  assert.equal(isWebm(head("matroska")), false);
  assert.equal(isWebm(Buffer.concat([Buffer.from("0000"), head("webm")])), false);
  assert.equal(isWebm(Buffer.alloc(0)), false);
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

test("the order is not decided where two frames hardly differ, and still decided where they do", () => {
  const own = new Float32Array(10000).fill(80);
  const faint = own.with(42, 90); // 0.1 of 255 for the whole picture
  const clear = own.with(42, 110); // 0.3
  assert.equal(orderOf(own, [faint], faint).undecided, true);
  assert.ok(orderOf(own, [faint], faint).order < 1);
  assert.equal(orderOf(own, [clear], clear).undecided, false);
  assert.ok(orderOf(own, [clear], clear).order < 1);
  // The clear one counts, whatever the other is like.
  assert.equal(orderOf(own, [faint, clear], own.with(42, 109)).undecided, false);
  assert.ok(orderOf(own, [faint, clear], own).order > 1);
  assert.deepEqual(orderOf(own, [own], own), { order: null, undecided: false });
  // The picture shows a frame from long before. Those beside it are too close to tell, but that one is not.
  assert.equal(orderOf(own, [faint], clear, [clear]).undecided, false);
  assert.equal(orderOf(own, [faint], faint, [clear.with(42, 50)]).undecided, true);
  const earlier = [];
  for (let i = 0; i < 100; i++) remember(earlier, own.with(42, 80 + i));
  assert.deepEqual(earlier.map((frame) => frame[42]), [80, 90, 100, 110, 120, 130, 140, 150, 160, 170]);
  for (let i = 0; i < 100; i++) remember(earlier, own.with(42, i % 2 ? 80 : 120));
  assert.equal(earlier.length, 16);
  const problems = resultProblems([{ name: "a", ssim: 1, detail: 1, order: 0.5, undecided: true, flat: { count: 1, error: 0 } }], { ssim: 0.97, detail: 0.98, flat: 4 });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^about the order: it cannot be decided.* in 1 pictures, the first is a$/);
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
function encode(name, { change = "null", tags = TAGS, frames = "frames", rate = "30", crf = "8", codec = ["-c:v", "libx264", "-crf", crf, "-bf", "0"] } = {}) {
  const video = join(folder, name);
  const convert = `${change},scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p,${tags}`;
  ffmpeg("-framerate", rate, "-i", join(folder, frames, "%06d.png"), "-vf", convert, ...codec, video);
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

const VP9 = ["-c:v", "libvpx-vp9", "-crf", "8", "-b:v", "0", "-cpu-used", "4"];
const skipVp9 = skip || (encoders.stdout.includes("libvpx-vp9 ") ? false : "ffmpeg with libvpx-vp9 is not installed");

test("a WebM file of the frames passes only as WebM, and wrong ones fail", { skip: skipVp9 }, () => {
  const good = encode("good.webm", { codec: VP9 });
  const right = check(good, {}, "--format", "webm");
  assert.equal(right.status, 0, right.text);
  const old = check(good);
  assert.equal(old.status, 1, old.text);
  assert.match(old.text, /codec_name is vp9, not h264/);
  // The times in the finished file count milliseconds.
  const moved = (name, times) => {
    ffmpeg("-i", good, "-c", "copy", "-bsf:v", `setts=ts='${times}'`, join(folder, name));
    return check(join(folder, name), {}, "--format", "webm");
  };
  assert.equal(moved("1 ms.webm", "if(eq(N,6),TS+1,TS)").status, 0);
  assert.match(moved("2 ms.webm", "if(eq(N,6),TS+2,TS)").text, /^FAIL: picture 6 has the wrong time$/m);
  assert.match(moved("last.webm", "if(eq(N,11),TS-2,TS)").text, /^FAIL: picture 11 has the wrong time$/m);
  assert.match(moved("drift.webm", "TS*1.006").text, /^FAIL: picture [5-9] has the wrong time$/m);
  const wrong = {
    "black.webm": [{ codec: VP9, change: "geq=r=0:g=0:b=0" }, /SSIM is below 0\.97 in 12 pictures/],
    "other.mkv": [{ codec: VP9 }, /^FAIL: the file is not WebM$/m],
    "h264.mp4": [{}, /codec_name is h264, not vp9/],
  };
  for (const [name, [options, reason]] of Object.entries(wrong)) {
    const { status, text } = check(encode(name, options), {}, "--format", "webm");
    assert.equal(status, 1, `${name}: ${text}`);
    assert.match(text, reason, name);
  }
  assert.match(check(good, {}, "--format", "avi").text, /^--format is mp4 or webm$/m);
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

test("a film that nearly stands still is not decided, and the same film with two clear frames swapped fails", { skip }, () => {
  // Six pixels change in each frame, too little to tell. In frames 8 to 15 a box moves, too.
  const film = (name, order) => {
    mkdirSync(join(folder, name));
    ffmpeg("-f", "lavfi", "-i", "color=0x406080:size=160x96:rate=30,format=gbrp,geq=r='64+3*N*eq(X,40)*lt(Y,6)':g='96+3*N*eq(X,40)*lt(Y,6)':b='128'", "-frames:v", "16", "-pix_fmt", "rgb24", "-start_number", "0", join(folder, name, "s%06d.png"));
    for (let i = 0; i < 16; i++) ffmpeg("-i", join(folder, name, `s${String(i).padStart(6, "0")}.png`), "-vf", `drawbox=x=${i >= 8 ? 10 * (i - 7) : 0}:y=40:w=16:h=16:color=white:t=fill`, "-pix_fmt", "rgb24", join(folder, name, `t${String(i).padStart(6, "0")}.png`));
    order.forEach((from, i) => copyFileSync(join(folder, name, `t${String(from).padStart(6, "0")}.png`), join(folder, name, `${String(i).padStart(6, "0")}.png`)));
    for (const file of readdirSync(join(folder, name))) if (/^[st]/.test(file)) rmSync(join(folder, name, file));
  };
  const right = Array.from({ length: 16 }, (_, i) => i);
  film("still", right);
  film("still swapped", right.with(3, 4).with(4, 3));
  film("moving swapped", right.with(11, 12).with(12, 11));
  const quiet = check(encode("still-swapped.mp4", { frames: "still swapped", crf: "0" }), { frames: "still" });
  assert.match(quiet.text, /NOT DECIDED: about the order: .* in 2 pictures, the first is 000003\.png/);
  assert.doesNotMatch(quiet.text, /FAIL|PASSED/);
  assert.equal(quiet.status, 3, quiet.text);
  // Seven frames apart the two differ enough, although none differs from those beside it.
  film("still swapped far", right.with(0, 7).with(7, 0));
  const far = check(encode("still-swapped-far.mp4", { frames: "still swapped far", crf: "0" }), { frames: "still" });
  assert.equal(far.status, 1, far.text);
  assert.match(far.text, /closer than the right one in 1 pictures, the first is 000007\.png/);
  const moving = check(encode("moving-swapped.mp4", { frames: "moving swapped", crf: "0" }), { frames: "still" });
  assert.equal(moving.status, 1, moving.text);
  assert.match(moving.text, /closer than the right one in 2 pictures, the first is 000011\.png/);
});

test("frames with a gap cannot be compared", { skip }, () => {
  const video = encode("gap.mp4");
  mkdirSync(join(folder, "gap"));
  for (const name of ["000000.png", "000002.png"]) copyFileSync(join(folder, "frames", name), join(folder, "gap", name));
  const done = spawnSync(process.execPath, [join(import.meta.dirname, "check-video.mjs"), join(folder, "gap"), video], { encoding: "utf8" });
  assert.equal(done.status, 2);
  assert.match(done.stderr, /000002\.png is not the frame that should follow/);
});
