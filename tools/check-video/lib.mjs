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
