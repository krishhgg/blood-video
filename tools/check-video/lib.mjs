// The measurements of check-video.mjs that need no other program.

/** How far a pixel must be from any other colour to count as flat. An encoder blurs edges into the blocks beside them. */
export const MARGIN = 16;

/** 1 for each pixel that has only its own colour within MARGIN pixels to every side. `rgba` is one picture. */
export function flatPixels(rgba, width, height, margin = MARGIN) {
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height);
  // Whether the row around each pixel has one colour. `changes[x]` counts the changes of colour up to x.
  const rows = new Uint8Array(width * height);
  const changes = new Uint32Array(Math.max(width, height));
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 1; x < width; x++) changes[x] = changes[x - 1] + (pixels[row + x] === pixels[row + x - 1] ? 0 : 1);
    for (let x = 0; x < width; x++) {
      if (changes[Math.min(width - 1, x + margin)] === changes[Math.max(0, x - margin)]) rows[row + x] = 1;
    }
  }
  // The square has one colour if all its rows have one, and it does not change down the middle.
  const flat = new Uint8Array(width * height);
  const breaks = new Uint32Array(height + 1);
  for (let x = 0; x < width; x++) {
    changes[0] = 0;
    for (let y = 0; y < height; y++) {
      const at = y * width + x;
      if (y > 0) changes[y] = changes[y - 1] + (pixels[at] === pixels[at - width] ? 0 : 1);
      breaks[y + 1] = breaks[y] + (rows[at] ? 0 : 1);
    }
    for (let y = 0; y < height; y++) {
      const [top, bottom] = [Math.max(0, y - margin), Math.min(height - 1, y + margin)];
      if (changes[top] === changes[bottom] && breaks[top] === breaks[bottom + 1]) flat[y * width + x] = 1;
    }
  }
  return flat;
}

const clamp = (value) => Math.min(255, Math.max(0, Math.round(value)));

/** Red, green and blue of one BT.709 sample in video range, rounded once. */
export function toRgb(y, cb, cr) {
  const light = ((y - 16) * 255) / 219;
  const [blue, red] = [((cb - 128) * 255) / 224, ((cr - 128) * 255) / 224];
  return [clamp(light + 1.5748 * red), clamp(light - (0.0722 * 1.8556 * blue + 0.2126 * 1.5748 * red) / 0.7152), clamp(light + 1.8556 * blue)];
}

/** Compares the flat pixels of a picture with a decoded I420 picture. Returns how many there are and the worst one. */
export function flatError(rgba, i420, width, height) {
  const flat = flatPixels(rgba, width, height);
  const size = width * height;
  const half = width / 2;
  let count = 0;
  const worst = { error: 0, x: null, y: null, expected: null, found: null };
  let last = -1;
  let rgb = null;
  for (let at = 0; at < size; at++) {
    if (!flat[at]) continue;
    count++;
    const x = at % width;
    const y = (at - x) / width;
    const chroma = size + (y >> 1) * half + (x >> 1);
    const [a, b, c] = [i420[at], i420[chroma], i420[chroma + size / 4]];
    const code = (a << 16) | (b << 8) | c;
    if (code !== last) [last, rgb] = [code, toRgb(a, b, c)];
    for (let channel = 0; channel < 3; channel++) {
      const error = Math.abs(rgb[channel] - rgba[at * 4 + channel]);
      if (error > worst.error) Object.assign(worst, { error, x, y, expected: [...rgba.subarray(at * 4, at * 4 + 3)], found: rgb });
    }
  }
  return { count, ...worst };
}

const divide = (text) => {
  const [a, b] = text.split("/").map(Number);
  return a / b;
};

/** Whether two fractions such as "60/2" and "30/1" are the same number. "0/0", which means unknown, equals nothing. */
function isSameFraction(a, b) {
  const parts = [a, b].map((text) => /^([1-9]\d*)[/:]([1-9]\d*)$/.exec(text)?.slice(1).map(BigInt));
  return parts.every(Boolean) && parts[0][0] * parts[1][1] === parts[1][0] * parts[0][1];
}

/**
 * What each kind of file has to hold, and how far a picture may be from its exact time, in seconds. WebM usually counts
 * whole milliseconds, so 30 pictures a second come at 0, 33 and 67. Every time is compared with the exact one and not
 * with the picture before, so small errors cannot add up.
 */
export const FORMATS = { mp4: { codec: "h264", late: 0 }, webm: { codec: "vp9", late: 0.001 } };

/** Whether a file says that it is WebM: an EBML header with the document type "webm". `head` is its first bytes. */
export const isWebm = (head) => head.toString("latin1", 0, 4) === "\x1a\x45\xdf\xa3" && head.subarray(0, 64).includes("\x42\x82\x84webm", 0, "latin1");

/** What is wrong with a stream, from what ffprobe says about it and its pictures. */
export function streamProblems(stream, shown, { frames, rate, width, height, format = "mp4" }) {
  const { codec, late } = FORMATS[format];
  const wanted = {
    codec_name: codec, pix_fmt: "yuv420p", width, height,
    color_range: "tv", color_space: "bt709", color_transfer: "bt709", color_primaries: "bt709", nb_read_frames: String(frames),
  };
  const problems = Object.entries(wanted).filter(([key, value]) => stream[key] !== value).map(([key, value]) => `${key} is ${stream[key]}, not ${value}`);
  for (const key of ["r_frame_rate", "avg_frame_rate"]) if (!isSameFraction(stream[key], rate)) problems.push(`${key} is ${stream[key]}, not ${rate}`);
  // Players take pixels for square when nothing is said about them. ffprobe then leaves this out, or gives 0:1 or N/A.
  const shape = stream.sample_aspect_ratio;
  if (![undefined, "N/A", "0:1"].includes(shape) && !isSameFraction(shape, "1:1")) problems.push(`the pixels are not square: sample_aspect_ratio is ${shape}, not 1:1`);
  // Written so that a missing time, which gives NaN, is wrong too.
  const wrong = shown.findIndex(({ pts }, i) => !(Math.abs(pts * divide(stream.time_base) * divide(rate) - i) <= late * divide(rate) + 1e-6));
  if (wrong >= 0) problems.push(`picture ${wrong} has the wrong time`);
  return problems;
}

/** The lowest of Y, Cb and Cr in each line of ffmpeg's SSIM file. It can be negative. */
export const lowestSsim = (text) =>
  text.trim().split("\n").map((line) =>
    Math.min(...["Y", "U", "V"].map((plane) => {
      const found = line.match(new RegExp(` ${plane}:(-?[0-9.]+)`));
      if (!found) throw new Error(`ffmpeg wrote no SSIM for ${plane}: ${line}`);
      return Number(found[1]);
    })),
  );

/** BT.709 luma in video range, not rounded. */
export function luma(rgba) {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = 16 + ((0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) * 219) / 255;
  return out;
}

/** The difference in luma, in video range (219 steps from black to white), that a window needs to count as detail: an edge or text, not a gradient. */
export const CONTRAST = 32;

/**
 * The mean SSIM in Y of the 8x8 windows, 4 px apart, that show detail. Flat windows and gradients are
 * left out: they hardly change when a picture moves a little, and hide the windows that do.
 * null if there is no such window.
 */
export function detailSsim(expected, decoded, width, height) {
  const [c1, c2] = [(0.01 * 255) ** 2, (0.03 * 255) ** 2];
  let sum = 0;
  let count = 0;
  for (let top = 0; top + 8 <= height; top += 4) {
    for (let left = 0; left + 8 <= width; left += 4) {
      let [a, b, aa, bb, ab, low, high] = [0, 0, 0, 0, 0, Infinity, -Infinity];
      for (let y = top; y < top + 8; y++) {
        for (let at = y * width + left, end = at + 8; at < end; at++) {
          const [p, q] = [expected[at], decoded[at]];
          a += p;
          b += q;
          aa += p * p;
          bb += q * q;
          ab += p * q;
          if (p < low) low = p;
          if (p > high) high = p;
        }
      }
      if (high - low < CONTRAST) continue;
      const [ma, mb] = [a / 64, b / 64];
      sum += ((2 * ma * mb + c1) * (2 * (ab / 64 - ma * mb) + c2)) / ((ma * ma + mb * mb + c1) * (aa / 64 - ma * ma + bb / 64 - mb * mb + c2));
      count++;
    }
  }
  return count > 0 ? sum / count : null;
}

/**
 * How much closer a decoded picture is to its own frame than to `other`, where the two frames differ in
 * brightness: the squared error against `other`, divided by the one against `own`. Below 1 it shows the
 * other frame. null if they do not differ. The luma of the frames is rounded as in a video, because a
 * difference of less than one step cannot be in it.
 */
export function closeness(own, other, decoded) {
  let [mine, theirs, differ] = [0, 0, false];
  for (let i = 0; i < own.length; i++) {
    const [right, wrong] = [Math.round(own[i]), Math.round(other[i])];
    if (right === wrong) continue;
    differ = true;
    mine += (decoded[i] - right) ** 2;
    theirs += (decoded[i] - wrong) ** 2;
  }
  return differ ? theirs / Math.max(mine, 1e-9) : null;
}

/** Below this distance of two frames, their order cannot be told. Our own choice: README.md says what it lies between. */
export const LEAST_STEP = 0.2;

/** How far two frames are apart in brightness, in steps of 255, as the root mean square of the picture. */
export function stepOf(own, other) {
  let sum = 0;
  for (let i = 0; i < own.length; i++) sum += (Math.round(own[i]) - Math.round(other[i])) ** 2;
  return Math.sqrt(sum / own.length);
}

/** Keeps a few of the frames that were seen, so that each is a little apart from the one before. `earlier` is changed. */
export function remember(earlier, frame) {
  if (earlier.length > 0 && stepOf(earlier.at(-1), frame) < LEAST_STEP / 2) return;
  earlier.push(frame);
  if (earlier.length > 16) earlier.shift();
}

/**
 * The order of one picture. `order` is the lowest closeness to the frames beside it, or null if none could be compared. Below 1 the picture has
 * the wrong place, unless `undecided` is true: the closer frame hardly differs, so an encoder that repeats a picture looks the same as a wrong
 * order. Before it says so, it looks whether the picture shows a frame of `earlier` that clearly differs. Of two swapped pictures the later one does.
 */
export function orderOf(own, beside, decoded, earlier = []) {
  const all = beside.map((other) => ({ other, ratio: closeness(own, other, decoded) })).filter(({ ratio }) => ratio !== null);
  const order = all.length > 0 ? Math.min(...all.map(({ ratio }) => ratio)) : null;
  const wrong = all.filter(({ ratio }) => !(ratio >= 1));
  if (wrong.length === 0 || wrong.some(({ other }) => stepOf(own, other) >= LEAST_STEP)) return { order, undecided: false };
  return { order, undecided: !earlier.some((other) => stepOf(own, other) >= LEAST_STEP && closeness(own, other, decoded) < 1) };
}

/** How the problem begins that is no failure, but no pass either. */
export const UNDECIDED = "about the order: it cannot be decided";

const COARSE = "about the order: pictures can be doubled or swapped, but a right video with few bits can fail this too, because an encoder may repeat a picture when hardly anything moves";

/** Says which pictures had no edges or text, so that nobody takes them for checked. Empty if all had some. */
export function detailGaps(results) {
  const names = results.filter((r) => r.detail === null).map((r) => r.name);
  if (names.length === 0) return "";
  if (names.length === results.length) return "Detail not checked in any picture: none has edges or text. A small shift of this video would NOT be found.";
  return `Detail not checked in ${names.length} of ${results.length} pictures, which have no edges or text: ${names.join(", ")}. A small shift there would not be found.`;
}

/** The pictures that break a limit. A value that is not a number breaks it too. */
export function resultProblems(results, limits) {
  const problems = [];
  const count = (wrong, text) => {
    const names = results.filter(wrong).map((r) => r.name);
    if (names.length > 0) problems.push(`${text} in ${names.length} pictures, the first is ${names[0]}`);
  };
  count((r) => !(r.ssim >= limits.ssim), `the SSIM is below ${limits.ssim}`);
  count((r) => r.detail !== null && !(r.detail >= limits.detail), `the SSIM where there is detail is below ${limits.detail}`);
  const isWrong = (r) => r.order !== null && !(r.order >= 1);
  count((r) => isWrong(r) && !r.undecided, "the frame before or after is closer than the right one");
  if (results.some((r) => isWrong(r) && !r.undecided)) problems.push(COARSE);
  count((r) => isWrong(r) && r.undecided, `${UNDECIDED}, because a frame beside the right one is closer but differs by less than ${LEAST_STEP} of 255 from it,`);
  count((r) => !(r.flat.error <= limits.flat), `a flat colour is off by more than ${limits.flat}`);
  if (results.every((r) => r.flat.count === 0)) problems.push("no picture has a flat area, so no colour was checked");
  return problems;
}
