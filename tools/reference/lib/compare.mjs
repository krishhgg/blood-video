import pngjs from "pngjs";

const { PNG } = pngjs;
export const decode = (bytes) => PNG.sync.read(bytes); // { width, height, data: RGBA, 8 bits per channel }
export const encode = ({ width, height, data }) => PNG.sync.write(Object.assign(new PNG({ width, height }), { data }));

// SSIM as Wang et al. define it (2004): an 11x11 Gaussian window with sigma 1.5, K1 = 0.01 and
// K2 = 0.03, averaged over every window that fits inside the picture.
export const WINDOW = 11;
const SIGMA = 1.5;
const C1 = (0.01 * 255) ** 2;
const C2 = (0.03 * 255) ** 2;
const KERNEL = (() => {
  const raw = Array.from({ length: WINDOW }, (_, i) => Math.exp(-((i - (WINDOW - 1) / 2) ** 2) / (2 * SIGMA ** 2)));
  const sum = raw.reduce((a, b) => a + b);
  return raw.map((v) => v / sum);
})();

function blur(source, width, height) {
  const w = width - WINDOW + 1;
  const h = height - WINDOW + 1;
  const rows = new Float64Array(w * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = 0; k < WINDOW; k++) sum += KERNEL[k] * source[y * width + x + k];
      rows[y * w + x] = sum;
    }
  }
  const result = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = 0; k < WINDOW; k++) sum += KERNEL[k] * rows[(y + k) * w + x];
      result[y * w + x] = sum;
    }
  }
  return result;
}

function channelSsim(a, b, channel, box) {
  const size = box.width * box.height;
  const [pa, pb, aa, bb, ab] = Array.from({ length: 5 }, () => new Float64Array(size));
  let same = true;
  for (let y = 0, i = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++, i++) {
      const at = ((box.y + y) * a.width + box.x + x) * 4 + channel;
      const va = a.data[at];
      const vb = b.data[at];
      if (va !== vb) same = false;
      pa[i] = va;
      pb[i] = vb;
      aa[i] = va * va;
      bb[i] = vb * vb;
      ab[i] = va * vb;
    }
  }
  if (same) return { mean: 1, worst: 1 };
  const [ma, mb, maa, mbb, mab] = [pa, pb, aa, bb, ab].map((plane) => blur(plane, box.width, box.height));
  let sum = 0;
  let worst = 1;
  for (let i = 0; i < ma.length; i++) {
    const mean2 = ma[i] * mb[i];
    const squares = ma[i] * ma[i] + mb[i] * mb[i];
    const value =
      ((2 * mean2 + C1) * (2 * (mab[i] - mean2) + C2)) / ((squares + C1) * (maa[i] + mbb[i] - squares + C2));
    sum += value;
    if (value < worst) worst = value;
  }
  return { mean: sum / ma.length, worst };
}

const isFlat = ({ data }, box, width) => {
  const first = (box.y * width + box.x) * 4;
  for (let y = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++) {
      const at = ((box.y + y) * width + box.x + x) * 4;
      for (let c = 0; c < 4; c++) if (data[at + c] !== data[first + c]) return false;
    }
  }
  return true;
};

/** Compares one region. SSIM is the lowest of the channels, so that a pure colour error still shows. */
export function compareBox(reference, candidate, box) {
  const { x, y, width, height } = box;
  if (![x, y, width, height].every(Number.isInteger)) throw new Error(`Box ${JSON.stringify(box)} needs whole pixels`);
  if (x < 0 || y < 0 || x + width > reference.width || y + height > reference.height) {
    throw new Error(`Box ${JSON.stringify(box)} is outside the ${reference.width}x${reference.height} picture`);
  }
  if (width < WINDOW || height < WINDOW) throw new Error(`Box ${JSON.stringify(box)} is smaller than the ${WINDOW} px SSIM window`);

  let maxDifference = 0;
  let changedPixels = 0;
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      const at = (row * reference.width + column) * 4;
      let largest = 0;
      for (let c = 0; c < 4; c++) largest = Math.max(largest, Math.abs(reference.data[at + c] - candidate.data[at + c]));
      if (largest > 0) changedPixels++;
      maxDifference = Math.max(maxDifference, largest);
    }
  }
  const channels = [0, 1, 2, 3].map((c) => channelSsim(reference, candidate, c, box));
  const referenceFlat = isFlat(reference, box, reference.width);
  return {
    ssim: Math.min(...channels.map((c) => c.mean)),
    worstWindow: Math.min(...channels.map((c) => c.worst)),
    maxDifference,
    changedPixels,
    changedShare: changedPixels / (width * height),
    referenceFlat,
    candidateBlank: !referenceFlat && isFlat(candidate, box, reference.width),
  };
}

// Highest allowed value of each limit. The lowest is 0.
const LIMITS = { ssim: 1, boxSsim: 1, worstWindow: 1, maxDifference: 255 };
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// A limit that we do not understand must stop the comparison. Skipping it would pass a wrong picture.
function checkOptions(options) {
  for (const key of Object.keys(options)) if (key !== "boxes" && key !== "limits") throw new Error(`Unknown option "${key}"`);
  const { boxes = {}, limits = {} } = options;
  if (!isObject(boxes)) throw new Error("Boxes must be an object of named boxes");
  if (!isObject(limits)) throw new Error("Limits must be an object");
  for (const [name, value] of Object.entries(limits)) {
    if (!Object.hasOwn(LIMITS, name)) throw new Error(`Unknown limit "${name}". The limits are ${Object.keys(LIMITS).join(", ")}`);
    if (!Number.isFinite(value) || value < 0 || value > LIMITS[name]) throw new Error(`Limit ${name} must be a number from 0 to ${LIMITS[name]}, got ${value}`);
  }
  if ("maxDifference" in limits && !Number.isInteger(limits.maxDifference)) throw new Error(`Limit maxDifference must be a whole number, got ${limits.maxDifference}`);
  if ("boxSsim" in limits && Object.keys(boxes).length === 0) throw new Error("Limit boxSsim needs at least one box");
  return { boxes, limits };
}

/** A score as text. It is cut off, not rounded, and has all digits if it would still read higher than it is. */
export function score(value, digits = 6) {
  const cut = (Math.floor(value * 10 ** digits) / 10 ** digits).toFixed(digits);
  return Number(cut) > value ? String(value) : cut;
}

// `Math.min(...values)` stops with an error from about 120,000 values on, and a film can have more boxes.
export const lowest = (values) => values.reduce((a, b) => Math.min(a, b), Infinity);
export const highest = (values) => values.reduce((a, b) => Math.max(a, b), -Infinity);

/**
 * Compares two decoded pictures, as a whole and in named boxes.
 * limits: { ssim, boxSsim, worstWindow, maxDifference }. Leave out the ones you do not want. boxSsim
 * replaces ssim for boxes. The other limits hold for the frame and every box. Without any limit, pass is null.
 */
export function compare(reference, candidate, options = {}) {
  const { boxes, limits } = checkOptions(options);
  if (reference.width !== candidate.width || reference.height !== candidate.height) {
    const failure = `size is ${candidate.width}x${candidate.height}, expected ${reference.width}x${reference.height}`;
    return { pass: false, failures: [failure], frame: null, boxes: {} };
  }
  const frame = compareBox(reference, candidate, { x: 0, y: 0, width: reference.width, height: reference.height });
  const boxResults = Object.fromEntries(Object.entries(boxes).map(([name, box]) => [name, compareBox(reference, candidate, box)]));

  const failures = [];
  const judge = (name, result, minimum) => {
    if (result.candidateBlank) failures.push(`${name}: candidate is one flat colour and the reference is not`);
    if (minimum !== undefined && !(result.ssim >= minimum)) failures.push(`${name}: SSIM ${score(result.ssim)} is below ${minimum}`);
    if (limits.worstWindow !== undefined && !(result.worstWindow >= limits.worstWindow)) {
      failures.push(`${name}: worst window ${score(result.worstWindow)} is below ${limits.worstWindow}`);
    }
    if (limits.maxDifference !== undefined && !(result.maxDifference <= limits.maxDifference)) {
      failures.push(`${name}: channel difference ${result.maxDifference} is above ${limits.maxDifference}`);
    }
  };
  judge("frame", frame, limits.ssim);
  for (const [name, result] of Object.entries(boxResults)) judge(name, result, limits.boxSsim ?? limits.ssim);
  const judged = Object.keys(limits).length > 0;
  return { pass: failures.length > 0 ? false : judged ? true : null, failures, frame, boxes: boxResults };
}

/** The reference in faded grey, with changed pixels in red. Any change is visible; stronger red is a larger one. */
export function diffImage(reference, candidate) {
  const { width, height } = reference;
  const data = Buffer.alloc(width * height * 4);
  for (let at = 0; at < data.length; at += 4) {
    const [r, g, b] = reference.data.subarray(at, at + 3);
    const grey = 200 + Math.round((0.2126 * r + 0.7152 * g + 0.0722 * b) * 0.2);
    let largest = 0;
    for (let c = 0; c < 4; c++) largest = Math.max(largest, Math.abs(reference.data[at + c] - candidate.data[at + c]));
    const rest = largest === 0 ? grey : Math.round(150 * (1 - Math.min(1, largest / 64)));
    data.set([largest === 0 ? grey : 230, rest, rest, 255], at);
  }
  return { width, height, data };
}
