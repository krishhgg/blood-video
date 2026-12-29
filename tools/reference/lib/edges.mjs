import { readFileSync } from "node:fs";
import { join } from "node:path";
import pngjs from "pngjs";

// Text of the title card on frames where it stands still or only fades. Each box holds one text colour, on
// the plain backdrop, and has empty space at its left and right end.
const TEXT = [
  { name: "opening", frame: 20, box: { x: 540, y: 430, width: 840, height: 170 }, ink: [0xf4, 0xea, 0xd8] },
  ...[80, 120].map((frame) => ({ name: "summary", frame, box: { x: 120, y: 530, width: 880, height: 270 }, ink: [0xd5, 0xdf, 0xdb] })),
  { name: "headline", frame: 120, box: { x: 120, y: 245, width: 940, height: 280 }, ink: [0xf4, 0xea, 0xd8] },
  { name: "credit labels", frame: 120, box: { x: 120, y: 854, width: 560, height: 36 }, ink: [0x8f, 0xb0, 0xb0] },
  { name: "credit names", frame: 120, box: { x: 120, y: 890, width: 560, height: 48 }, ink: [0xf4, 0xea, 0xd8] },
];
const LIMIT = 0.15;

/**
 * Counts the edge pixels of text in a box, and those that are coloured. A grey edge covers red, green and
 * blue by the same share. An LCD edge does not. The backdrop of each row is a straight line between the
 * row's two ends, which is close enough for a slow gradient.
 */
export function textEdges({ width, data }, box, ink) {
  let edges = 0;
  let coloured = 0;
  for (let y = box.y; y < box.y + box.height; y++) {
    const at = (x) => (y * width + x) * 4;
    const [first, last] = [at(box.x), at(box.x + box.width - 1)];
    for (let i = 1; i < box.width - 1; i++) {
      const pixel = at(box.x + i);
      const cover = [0, 1, 2].map((c) => {
        const paper = data[first + c] + ((data[last + c] - data[first + c]) * i) / (box.width - 1);
        return (data[pixel + c] - paper) / (ink[c] - paper);
      });
      const [low, high] = [Math.min(...cover), Math.max(...cover)];
      if (high < 0.1 || low > 0.9) continue;
      edges++;
      if (high - low > LIMIT) coloured++;
    }
  }
  return { edges, coloured };
}

/** Fails if text in the captured title card has coloured edges, or if there is no text to check. */
export function checkGreyText(frames) {
  for (const { name, frame, box, ink } of TEXT) {
    const file = `frame-${String(frame).padStart(3, "0")}.png`;
    const { edges, coloured } = textEdges(pngjs.PNG.sync.read(readFileSync(join(frames, file))), box, ink);
    if (edges < 500) throw new Error(`${file}: found only ${edges} text edge pixels in ${name}`);
    if (coloured > 0) throw new Error(`${file}: ${coloured} of ${edges} text edge pixels in ${name} are coloured`);
  }
}
