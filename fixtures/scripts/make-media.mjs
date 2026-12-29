// Draws the river picture and the lantern, and writes the chime. All are original work for
// this repository, computed here from plain arithmetic, with no input files.
//
//   node fixtures/scripts/make-media.mjs [output directory, default: fixtures]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const out = resolve(process.argv[2] ?? join(import.meta.dirname, ".."));
const save = (path, bytes) => {
  const file = join(out, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  console.log(`${path}  ${bytes.length} bytes`);
};

/** channels: 3 for RGB, 4 for RGB and straight alpha. */
function encodePng(width, height, pixels, channels = 3) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8); // 8 bits per channel, RGBA or RGB, no interlace
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 2; // "up" filter
    for (let i = 0; i < stride; i++) {
      const above = y > 0 ? pixels[(y - 1) * stride + i] : 0;
      raw[y * (stride + 1) + 1 + i] = pixels[y * stride + i] - above;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

// Picture space is 640 x 800. Returns the colour at one point.
const HORIZON = 470;
const hills = [
  { base: 400, colour: "#c98a6b", waves: [[34, 210, 0.4], [12, 74, 1.9]] },
  { base: 428, colour: "#8d6a68", waves: [[30, 160, 2.6], [9, 52, 0.3]] },
  { base: 452, colour: "#4d5560", waves: [[22, 118, 4.4], [7, 37, 1.1]] },
].map((h) => ({ ...h, colour: hex(h.colour) }));
const skyTop = hex("#2f5d6b");
const skyMid = hex("#e2a978");
const skyLow = hex("#f7d9a4");
const sun = hex("#fff0cf");
const waterFar = hex("#e9bd8c");
const waterNear = hex("#1d434d");
const bank = hex("#12282e");
const hull = hex("#0b1a1f");
const cabin = hex("#e8dcc4");
const lamp = hex("#f3b562");

function above(x, y) {
  for (const h of [...hills].reverse()) {
    const top = h.waves.reduce((acc, [a, w, p]) => acc - a * Math.sin(x / w + p), h.base);
    if (y > top) return h.colour;
  }
  const d = Math.hypot(x - 420, y - 330);
  if (d < 58) return sun;
  const sky = y < 300 ? mix(skyTop, skyMid, y / 300) : mix(skyMid, skyLow, (y - 300) / 170);
  return mix(sky, sun, 0.55 * clamp01(1 - (d - 58) / 190) ** 2);
}

function colourAt(x, y) {
  // Near bank, bottom left.
  if (y > 700 + 0.00055 * x * x + 9 * Math.sin(x / 41)) return bank;
  // The ferry.
  if (x > 206 && x < 236 && y > 566 && y < 590 && (x - 206) % 17 < 12) return lamp;
  if (x > 196 && x < 262 && y > 556 && y < 604) return cabin;
  if (x > 190 && x < 270 && y > 548 && y <= 556) return hull;
  if (y >= 604 && y < 630 && x > 150 + (y - 604) * 0.9 && x < 360 - (y - 604) * 0.9) return hull;
  if (x > 332 && x < 336 && y > 560 && y < 604) return hull;
  if (y < HORIZON) return above(x, y);
  // Water mirrors the scene, broken up by ripples that grow toward the viewer.
  const depth = (y - HORIZON) / (800 - HORIZON);
  const ripple = Math.sin(y / (2.2 + 7 * depth)) * (3 + 26 * depth) * Math.sin(x / 90 + y / 23);
  const mirror = above(x + ripple, HORIZON - (y - HORIZON) * 1.05 - Math.abs(ripple) * 0.4);
  let c = mix(mirror, mix(waterFar, waterNear, clamp01(depth * 1.6)), 0.42 + 0.4 * depth);
  if (y >= 630 && y < 676 && x > 170 && x < 344) c = mix(c, hull, 0.55 * (1 - (y - 630) / 46));
  return c;
}

const W = 960;
const H = 1200;
const SAMPLES = 4;
const rgb = new Uint8Array(W * H * 3);
for (let py = 0; py < H; py++) {
  for (let px = 0; px < W; px++) {
    const sum = [0, 0, 0];
    for (let s = 0; s < SAMPLES * SAMPLES; s++) {
      const x = ((px + ((s % SAMPLES) + 0.5) / SAMPLES) * 640) / W;
      const y = ((py + (Math.floor(s / SAMPLES) + 0.5) / SAMPLES) * 800) / H;
      const c = colourAt(x, y);
      for (let k = 0; k < 3; k++) sum[k] += c[k];
    }
    for (let k = 0; k < 3; k++) rgb[(py * W + px) * 3 + k] = Math.round(sum[k] / SAMPLES ** 2);
  }
}
save("title-card/public/river.png", encodePng(W, H, rgb));

// A lantern with alpha, 160 x 120. Its flat areas have an alpha of 0, 26, 128, 217 and 255. The frame, the
// panes and the table end hard between two pixels, the table also at the picture's own edge. The glow ends
// softly. Clear pixels are green, so that a filter that forgets to multiply by alpha shows a green fringe.
function lanternAt(x, y) {
  const within = (left, top, right, bottom) => x >= left && x < right && y >= top && y < bottom;
  if (within(0, 96, 160, 120)) return [...hex("#2f6f7a"), 128];
  if (within(16, 16, 72, 88)) {
    if (!within(24, 24, 64, 80)) return [...hex("#0b1f24"), 255];
    return [...hex("#e8a35c"), y < 52 ? 128 : 26];
  }
  const distance = Math.hypot(x + 0.5 - 116, y + 0.5 - 52);
  if (distance < 36) return [...hex("#c0566a"), Math.round(217 * clamp01((36 - distance) / 20))];
  return [0, 255, 0, 0];
}
const lantern = new Uint8Array(160 * 120 * 4);
for (let i = 0; i < 160 * 120; i++) lantern.set(lanternAt(i % 160, Math.floor(i / 160)), i * 4);
save("layout/lantern.png", encodePng(160, 120, lantern, 4));

// One second of a struck bell: three decaying partials, 48 kHz, 16-bit, mono.
const RATE = 48000;
const wav = Buffer.alloc(44 + RATE * 2);
wav.write("RIFF", 0, "latin1");
wav.writeUInt32LE(36 + RATE * 2, 4);
wav.write("WAVEfmt ", 8, "latin1");
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(RATE, 24);
wav.writeUInt32LE(RATE * 2, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write("data", 36, "latin1");
wav.writeUInt32LE(RATE * 2, 40);
for (let i = 0; i < RATE; i++) {
  const t = i / RATE;
  const attack = Math.min(1, t / 0.004);
  const release = Math.min(1, (1 - t) / 0.02);
  const tone = [[660, 0.5, 4], [1320, 0.25, 6], [1782, 0.15, 9]].reduce(
    (acc, [hz, gain, decay]) => acc + gain * Math.exp(-decay * t) * Math.sin(2 * Math.PI * hz * t),
    0,
  );
  wav.writeInt16LE(Math.round(tone * attack * release * 0.7 * 32767), 44 + i * 2);
}
save("refusals/audio-and-blur/public/chime.wav", wav);
save("refusals/late-audio/public/chime.wav", wav);
