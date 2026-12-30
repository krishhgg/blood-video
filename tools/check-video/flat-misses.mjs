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
        const look = (other) => {
          if (pixels[other] !== pixels[at]) out[at] = out[other] = 1;
          else if (out[other] + 1 < out[at]) out[at] = out[other] + 1;
        };
        // The one before it in this row, and the three in the row before.
        if (x - step >= 0 && x - step < width) look(at - step);
        if (y === from) continue;
        const before = at - step * width;
        if (x > 0) look(before - 1);
        look(before);
        if (x < width - 1) look(before + 1);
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
  // Neighbours are mostly alike, so the last colours and their error are kept.
  let [lastColour, lastCode, error] = [-1, -1, 0];
  for (let at = 0; at < size; at++) {
    if (!flat[at]) continue;
    const x = at % width;
    const chroma = size + (((at - x) / width) >> 1) * (width / 2) + (x >> 1);
    const [a, b, c] = [i420[at], i420[chroma], i420[chroma + size / 4]];
    const code = (a << 16) | (b << 8) | c;
    if (code !== lastCode || pixels[at] !== lastColour) {
      [lastCode, lastColour] = [code, pixels[at]];
      error = Math.max(...toRgb(a, b, c).map((value, channel) => Math.abs(value - rgba[at * 4 + channel])));
      total.error = Math.max(total.error, error);
    }
    over[at] = error > line ? 1 : 0;
    let group = 0;
    while ((far[at] || Infinity) > groups[group].upTo) group++;
    groups[group].flat++;
    groups[group].over += over[at];
    total.flat++;
    total.over += over[at];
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

const percent = (part) => `${(part * 100).toFixed(5)}%`;

/**
 * Compares a miss that sumMisses added up with one that is known: `known` has the largest error and the part of all flat
 * pixels that may be over the line. `text` names the miss and what is allowed. `problems` is empty if it is not larger.
 */
export function knownMiss({ flat, over, error, pictures }, line, known) {
  const share = over / flat;
  const problems = [];
  if (!(error <= known.error)) problems.push(`flat colours are off by ${error}, and ${known.error} is the most that is known`);
  if (!(share <= known.share)) problems.push(`${percent(share)} of the flat pixels are off by more than ${line}, and ${percent(known.share)} is the most that is allowed`);
  return { problems, text: `${percent(share)} of the flat pixels are off by more than ${line}, by up to ${error}, in ${pictures} pictures. Allowed: ${percent(known.share)}, by up to ${known.error}` };
}
