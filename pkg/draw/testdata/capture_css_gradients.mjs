// Records how Chromium mixes the gradients of CSS, and those of SVG with newer forms of colour.
//
//   node pkg/draw/testdata/capture_css_gradients.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes css_gradients.png with one case in
// each cell of 64 by 64 px, and css_gradients.tsv with a name and what is drawn: `paint GRADIENT x y width height radius`.
// The gradient is `linear:x1,y1,x2,y2:mix:spread:stops` or `radial:fx,fy,fr,cx,cy,r:matrix:mix:spread:stops`. The mix is
// `srgb`, `oklab` or `plainoklab`, and the three numbers of a stop are in its space.
//
// With MORE=n it writes n random ones instead. SEED gives others again, MIX=oklab only that mix, and WHERE=in,out,far
// says where their colours lie: inside of sRGB, outside, or more than 1/4 outside. SOLID=1 paints them all black, which shows the
// differences that come from the shapes alone. The stored files are from Linux x86-64.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const OUT = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(OUT, { recursive: true });
const [SIZE, COLUMNS] = [64, 20];

let seed = Number(process.env.SEED ?? 4177);
const random = (from = 0, to = 1) => from + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (to - from);
const r3 = (v) => +v.toFixed(3), r4 = (v) => +v.toFixed(4);
const pick = (list) => list[Math.floor(random(0, list.length))];
const whole = (from, to) => Math.floor(random(from, to + 1));

/// The sRGB channels of an Oklab colour, with the matrices of CSS Color 4 multiplied together. They may lie outside of 0 to 1.
const channels = ([l, a, b]) => {
  const [p, q, r] = [l + 0.3963377773761749 * a + 0.2158037573099136 * b, l - 0.1055613458156586 * a - 0.0638541728258133 * b, l - 0.0894841775298119 * a - 1.2914855480194092 * b].map((v) => v ** 3);
  const line = [4.076741636075958 * p - 3.307711539258062 * q + 0.2309699031821045 * r, -1.268437973285032 * p + 2.6097573492876887 * q - 0.34131937600265727 * r, -0.004196076138675557 * p - 0.7034186179359363 * q + 1.7076146940746117 * r];
  return line.map((v) => (Math.abs(v) > 0.0031308 ? Math.sign(v) * (1.055 * Math.abs(v) ** (1 / 2.4) - 0.055) : 12.92 * v));
};
/// How far the colour lies outside of sRGB: `in`, `out`, or `far` if a channel is more than 1/4 outside.
const reach = (c) => { const d = Math.max(...channels(c).map((v) => Math.max(-v, v - 1))); return d <= 0 ? "in" : d <= 0.25 ? "out" : "far"; };
/// A random Oklab colour that lies there.
const colour = (where) => {
  for (;;) {
    const [chroma, hue] = [random(0, where === "in" ? 0.3 : 0.4), random(0, 2 * Math.PI)];
    const c = [r4(random(0.1, 0.97)), r4(chroma * Math.cos(hue)), r4(chroma * Math.sin(hue))];
    if (reach(c) === where) return c;
  }
};

const SAME = [1, 0, 0, 1, 0, 0];
const turn = (degrees, sx = 1, sy = sx, skew = 0) => {
  const t = (degrees * Math.PI) / 180, [a, b, c, d] = [Math.cos(t) * sx, Math.sin(t) * sx, -Math.sin(t) * sy + Math.cos(t) * skew, Math.cos(t) * sy + Math.sin(t) * skew];
  return [...[a, b, c, d].map((v) => +v.toFixed(6)), r3(32 - 32 * (a + c)), r3(32 - 32 * (b + d))];
};

const cases = [];
/// `stops` are `[offset, x, y, z, alpha]`. `box` is x, y, width, height and radius. `way` is `{ degrees }`, or
/// `{ rx, ry, x, y }` for a circle or an ellipse with that middle in the box.
const add = (name, mix, box, way, stops, { repeat = false, by = null, opacity = 1 } = {}) => cases.push({ name, mix, box, way, stops, repeat, by, opacity });

if (process.env.MORE) {
  for (let i = 0; i < Number(process.env.MORE); i++) {
    const kind = i % 2 ? "radial" : "linear", mix = process.env.MIX ?? ["oklab", "srgb", "plainoklab"][Math.floor(i / 2) % 3], turned = Math.floor(i / 6) % 2 === 1;
    const places = (process.env.WHERE ?? "in,in,out,far").split(","), where = places[Math.floor(i / 12) % places.length], [w, h] = [whole(24, 52), whole(24, 52)];
    const box = [whole(4, 60 - w), whole(4, 60 - h), w, h, random() < 0.5 ? 0 : whole(1, 12)];
    const count = pick([2, 2, 3, 4]), alpha = random() < 0.4, repeat = random() < 0.35;
    const offsets = random() < 0.5 ? Array.from({ length: count }, (_, k) => r3(k / (count - 1))) : Array.from({ length: count }, () => r3(random(repeat || kind === "radial" ? 0 : -0.3, repeat ? 0.6 : 1.2))).sort((a, b) => a - b);
    // A repeating gradient needs some length.
    if (offsets[count - 1] - offsets[0] < 0.15) offsets[count - 1] = r3(offsets[0] + 0.15);
    if (count > 2 && random() < 0.3) offsets[1] = offsets[2];
    // At least one stop lies there, and the others may lie inside.
    const least = whole(0, count - 1);
    const stops = offsets.map((o, k) => {
      const c = colour(k === least || random() < 0.5 ? where : "in");
      return [o, ...(mix === "srgb" ? channels(c).map(r4) : c), alpha ? r3(random()) : 1];
    });
    const rx = whole(8, 40), way = kind === "linear" ? { degrees: pick([0, 90, 180, 45, whole(0, 359), whole(0, 359)]) } : { rx, ry: random() < 0.5 ? rx : whole(8, 40), x: whole(0, w), y: whole(0, h) };
    const by = turned ? turn(whole(0, 359), r3(random(0.6, 1.3)), r3(random(0.6, 1.3)), pick([0, r3(random(-0.4, 0.4))])) : null;
    add(`${kind} ${turned ? "turned" : "plain"}, ${mix}, ${where}, ${repeat ? "repeat" : "pad"}, ${i}`, mix, box, way, stops, { repeat, by, opacity: random() < 0.2 ? r3(random(0.2, 1)) : 1 });
  }
} else {
  const colours = { red: [0.628, 0.2249, 0.1258], blue: [0.452, -0.0325, -0.3115], lime: [0.8664, -0.2339, 0.1795], outside: [0.75, -0.2, 0.14], pale: [0.9, 0.05, 0.02] };
  const lists = {
    "two colours": [[0, "red", 1], [1, "blue", 1]],
    "one clear end": [[0, "red", 0], [1, "blue", 1]],
    "alpha, inner stops": [[0.2, "lime", 0.3], [0.5, "red", 0.9], [0.8, "pale", 0.5]],
    "a hard change": [[0, "red", 1], [0.4, "blue", 1], [0.4, "pale", 1], [1, "lime", 1]],
    "outside of sRGB": [[0, "outside", 1], [1, "red", 1]],
    "outside, with alpha": [[0, "outside", 0.8], [0.6, "pale", 0.1], [1, "blue", 0.6]],
  };
  const ways = [["linear", { degrees: 90 }], ["linear, 30 degrees", { degrees: 30 }], ["circle", { rx: 24, ry: 24, x: 28, y: 20 }], ["ellipse", { rx: 30, ry: 14, x: 20, y: 24 }]];
  const box = [4, 6, 56, 50, 0];
  for (const mix of ["srgb", "oklab", "plainoklab"]) {
    for (const [name, list] of Object.entries(lists)) {
      const stops = list.map(([o, c, a]) => [o, ...(mix === "srgb" ? channels(colours[c]).map(r4) : colours[c]), a]);
      for (const [what, way] of ways) add(`${what}, ${mix}, ${name}`, mix, box, way, stops);
      add(`repeating, ${mix}, ${name}`, mix, box, { degrees: 60 }, stops.map(([o, ...c]) => [r3(o * 0.4 + 0.1), ...c]), { repeat: true });
      add(`repeating circle, ${mix}, ${name}`, mix, box, { rx: 20, ry: 20, x: 28, y: 25 }, stops.map(([o, ...c]) => [r3(o * 0.6 + 0.2), ...c]), { repeat: true });
      add(`turned, ${mix}, ${name}`, mix, [8, 12, 48, 38, 9], { degrees: 135 }, stops, { by: turn(25, 1.1, 0.8, 0.2) });
      add(`opacity, ${mix}, ${name}`, mix, box, { degrees: 90 }, stops, { opacity: 0.6 });
    }
  }
}

/// The gradient in the space of the box: two points, or two circles with a matrix. Its stops go from 0 to 1.
const geometry = ({ box: [x, y, w, h], way, stops, repeat, mix }) => {
  // Without repeating, a circle has no colour before 0, and a line may begin before 0 and end after 1.
  const first = stops[0][0], last = stops[stops.length - 1][0], svg = mix === "plainoklab";
  const from = repeat ? first : Math.min(0, first), to = repeat ? last : Math.max(1, last);
  const own = stops.map(([o, ...c]) => [(o - from) / (to - from), ...c]);
  if (!("degrees" in way)) return { kind: "radial", from, to, own };
  // CSS Images 3, section 3.1. The corners of the box get the colours at 0 and 1.
  const t = (way.degrees * Math.PI) / 180, [dx, dy] = [Math.sin(t), -Math.cos(t)], l = w * Math.abs(dx) + h * Math.abs(dy), at = (o) => [x + w / 2 + dx * l * (o - 0.5), y + h / 2 + dy * l * (o - 0.5)];
  return { kind: "linear", line: [...at(from), ...at(to)], own, svg };
};

const css = (mix, [x, y, z]) => (mix === "srgb" ? `color(srgb ${x} ${y} ${z}` : `oklab(${x} ${y} ${z}`);
const picture = (c) => {
  const [x, y, w, h, r] = c.box, way = c.way, g = geometry(c);
  const page = (inner) => `<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}div,svg{position:absolute;left:0;top:0}</style>${inner}`;
  if (c.mix === "plainoklab") {
    const stops = (g.own).map(([o, a, b, d, alpha]) => `<stop offset="${o}" style="stop-color:${css(c.mix, [a, b, d])});stop-opacity:${alpha}"/>`).join("");
    const own = `id="g" gradientUnits="userSpaceOnUse" spreadMethod="${c.repeat ? "repeat" : "pad"}"`;
    const paint = g.kind === "linear" ? `<linearGradient ${own} x1="${g.line[0]}" y1="${g.line[1]}" x2="${g.line[2]}" y2="${g.line[3]}">${stops}</linearGradient>`
      : `<radialGradient ${own} gradientTransform="${`matrix(${way.rx} 0 0 ${way.ry} ${x + way.x} ${y + way.y})`}" cx="0" cy="0" fr="${g.from}" r="${g.to}">${stops}</radialGradient>`;
    return page(`<svg width="64" height="64"><defs>${paint}</defs><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${process.env.SOLID ? "#000" : "url(#g)"}" fill-opacity="${process.env.SOLID ? 1 : c.opacity}"${c.by ? ` transform="matrix(${c.by})"` : ""}/></svg>`);
  }
  const stops = c.stops.map(([o, a, b, d, alpha]) => `${css(c.mix, [a, b, d])} / ${alpha}) ${r4(o * 100)}%`).join(","), space = `in ${c.mix}`;
  const image = g.kind === "linear" ? `linear-gradient(${way.degrees}deg ${space},${stops})` : `radial-gradient(${way.rx}px ${way.ry}px at ${way.x}px ${way.y}px ${space},${stops})`;
  const div = `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${r}px;background:${process.env.SOLID ? "#000" : (c.repeat ? "repeating-" : "") + image};opacity:${process.env.SOLID ? 1 : c.opacity}"></div>`;
  return page(`<div style="width:64px;height:64px;transform-origin:0 0${c.by ? `;transform:matrix(${c.by})` : ""}">${div}</div>`);
};
const drawn = (c) => {
  const g = geometry(c), [x, y, w, h, r] = c.box, way = c.way, spread = c.repeat ? "repeat" : "pad", stops = g.own.map(([o, a, b, d, alpha]) => [o, a, b, d, alpha * c.opacity].join(",")).join("/");
  const paint = g.kind === "linear" ? `linear:${g.line}:${c.mix}:${spread}:${stops}` : `radial:0,0,${g.from},0,0,${g.to}:${way.rx},0,0,${way.ry},${x + way.x},${y + way.y}:${c.mix}:${spread}:${stops}`;
  const one = `paint ${paint} ${x} ${y} ${w} ${h} ${r}`;
  return c.by ? `move ${c.by.join(" ")};${one};end` : one;
};

const browser = await chromium.launch({ headless: true, args: FLAGS });
const sheet = new PNG({ width: SIZE * COLUMNS, height: SIZE * Math.ceil(cases.length / COLUMNS) });
await Promise.all([0, 1, 2, 3].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  for (let i = k; i < cases.length; i += 4) {
    await page.setContent(picture(cases[i]));
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, SIZE, SIZE, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE);
  }
}));
writeFileSync(`${OUT}/css_gradients.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/css_gradients.tsv`, cases.map((c) => `${c.name}\t${drawn(c)}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cases.length, "cases");
await browser.close();
