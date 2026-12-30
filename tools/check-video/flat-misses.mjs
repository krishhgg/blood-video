// Where the flat pixels lie that miss the line for flat colours. check-video.mjs only says how far off the worst one is.
import { flatPixels, toRgb } from "./lib.mjs";

/** Flat pixels are counted by their distance to the nearest other colour. Each group goes up to one of these. */
export const DISTANCES = [24, 32, 64, Infinity];

/** For each pixel the distance to the nearest one of another colour, where a step can go to all 8 sides. 0 if there is none. */
function distances(pixels, width, height) {
  const none = width + height;
  const out = new Uint32Array(width * height).fill(none);
  const pass = (from, to, step) => {
    for (let y = from; y !== to; y += step) {
      for (let x = step > 0 ? 0 : width - 1; x >= 0 && x < width; x += step) {
        const at = y * width + x;
        for (const [dx, dy] of [[-step, 0], [-1, -step], [0, -step], [1, -step]]) {
          if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) continue;
          const other = at + dy * width + dx;
          if (pixels[other] !== pixels[at]) out[at] = out[other] = 1;
          else out[at] = Math.min(out[at], out[other] + 1);
        }
      }
    }
  };
  pass(0, height, 1);
  pass(height - 1, -1, -1);
  // The first pass did not know yet what lies behind it, so a second one brings that back.
  pass(0, height, 1);
  return out.map((value) => (value >= none ? 0 : value));
}

/**
 * Compares the flat pixels of one RGBA picture with a decoded I420 picture. `line` is the most that a colour may be off.
 * `areas` are the areas of one colour that have a miss, with the number of their flat pixels, those over the line, and
 * the distance of the nearest and the furthest one to another colour.
 */
export function flatMisses(rgba, i420, width, height, line) {
  const flat = flatPixels(rgba, width, height);
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height);
  const size = width * height;
  const far = distances(pixels, width, height);
  const over = new Uint8Array(size);
  const groups = DISTANCES.map((upTo) => ({ upTo, flat: 0, over: 0 }));
  const total = { flat: 0, over: 0, error: 0 };
  for (let at = 0; at < size; at++) {
    if (!flat[at]) continue;
    const x = at % width;
    const chroma = size + (((at - x) / width) >> 1) * (width / 2) + (x >> 1);
    const found = toRgb(i420[at], i420[chroma], i420[chroma + size / 4]);
    const error = Math.max(...found.map((value, channel) => Math.abs(value - rgba[at * 4 + channel])));
    over[at] = error > line ? 1 : 0;
    const group = groups.find(({ upTo }) => (far[at] || Infinity) <= upTo);
    for (const counted of [total, group]) {
      counted.flat++;
      counted.over += over[at];
    }
    total.error = Math.max(total.error, error);
  }

  const areas = [];
  const seen = new Uint8Array(size);
  for (let start = 0; start < size; start++) {
    if (!over[start] || seen[start]) continue;
    const area = { x: start % width, y: Math.floor(start / width), flat: 0, over: 0, nearest: Infinity, furthest: 0 };
    const open = [start];
    seen[start] = 1;
    while (open.length > 0) {
      const at = open.pop();
      area.flat += flat[at];
      if (over[at]) {
        area.over++;
        area.nearest = Math.min(area.nearest, far[at] || Infinity);
        area.furthest = Math.max(area.furthest, far[at] || Infinity);
      }
      const x = at % width;
      for (const [other, inside] of [[at - 1, x > 0], [at + 1, x < width - 1], [at - width, at >= width], [at + width, at < size - width]]) {
        if (!inside || seen[other] || pixels[other] !== pixels[at]) continue;
        seen[other] = 1;
        open.push(other);
      }
    }
    areas.push(area);
  }
  return { ...total, groups, areas };
}

/** Adds up what flatMisses says about the pictures of a video. `worst` is the area with the largest part over the line. */
export function sumMisses(pictures) {
  const sum = (list, key) => list.reduce((all, one) => all + one[key], 0);
  const areas = pictures.flatMap(({ areas }, picture) => areas.map((area) => ({ picture, ...area })));
  return {
    pictures: pictures.filter(({ over }) => over > 0).length,
    flat: sum(pictures, "flat"),
    over: sum(pictures, "over"),
    error: Math.max(0, ...pictures.map(({ error }) => error)),
    groups: DISTANCES.map((upTo, i) => ({ upTo, flat: sum(pictures.map(({ groups }) => groups[i]), "flat"), over: sum(pictures.map(({ groups }) => groups[i]), "over") })),
    areas: areas.length,
    worst: areas.reduce((a, b) => (a && a.over / a.flat >= b.over / b.flat ? a : b), undefined),
  };
}
