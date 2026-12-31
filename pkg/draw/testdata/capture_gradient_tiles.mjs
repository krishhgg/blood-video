// Records how Chromium repeats a gradient as tiles (`background-size`).
//
//   node pkg/draw/testdata/capture_gradient_tiles.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes gradient_tiles.png with one case in
// each cell of 128 by 128 px, and gradient_tiles.tsv with a name and what is drawn: `tiles GRADIENT x y w h tx ty tw
// th` for each layer, from the lowest to the highest. The gradient is written as in css_gradients.tsv, for the copy at
// `tx`, `ty`. The layers of a box stand between `own x y w h radius` and `done`, with a background colour as `ground x y w h
// COLOUR`, and `clip` is a parent that clips.
//
// MORE=n writes n random cells instead, EDGES=n writes n random lines whose hard edge lies exactly on a pixel of the
// picture of a tile, and GROUNDS=n writes n boxes with several layers, or with round corners inside of others, all of
// one KIND if that is set. SEED gives others again. SOLID=1 paints them all black, which shows the differences that
// come from the shapes alone. The stored files are from Linux x86-64.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const OUT = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(OUT, { recursive: true });
const [SIZE, COLUMNS] = [128, 10];

let seed = Number(process.env.SEED ?? 4177);
const random = (from = 0, to = 1) => from + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (to - from);
const pick = (list) => list[Math.floor(random(0, list.length))];
const whole = (from, to) => Math.floor(random(from, to + 1));
const digits = (v, n) => +v.toFixed(n);

const cases = [];
/// `box` is x, y, width, height and radius. `scale` is one number or two. A layer is `{ kind, stops, degrees, place, size }`:
/// `stops` are `[px, r, g, b, alpha]` along the line or the horizontal radius of an ellipse in the middle of the tile.
const add = (name, box, scale, layers, opacity = 1) => cases.push({ name, box, scale: [].concat(scale, scale).slice(0, 2), layers, opacity });

const CLEAR = [0, 0, 0, 0];
const line = (degrees, color, size, place = [0, 0]) => ({ kind: "linear", degrees, stops: [[0, ...color], [1, ...color], [1, 0, 0, 0, 0]], size, place });
const dot = (color, size, place = [0, 0]) => ({ kind: "radial", stops: [[0, ...color], [1, ...color], [1, 0, 0, 0, 0]], size, place });

const some_color = () => [whole(0, 255), whole(0, 255), whole(0, 255), random() < 0.5 ? 1 : digits(random(0.05, 0.9), 2)];
/// A colour of `oklab()`, marked by a fifth number.
const some_oklab = () => [digits(random(0.3, 0.95), 3), digits(random(-0.09, 0.09), 3), digits(random(-0.09, 0.09), 3), random() < 0.5 ? 1 : digits(random(0.05, 0.9), 2), 1];

const add_random = (count) => {
  for (let i = 0; i < count; i++) {
    const what = ["grid", "dots", "linear", "radial"][i % 4], parts = Math.floor(i / 4) % 2 === 1, scaled = Math.floor(i / 8) % 3;
    // Of ten cells six have ordinary tiles, two very small ones, and two large ones that end inside of the box.
    const extent = ["ordinary", "ordinary", "ordinary", "small", "large"][Math.floor(i / 24) % 5];
    const one = () => digits(random(0.4, 2.2) * (random() < 0.2 ? 2 : 1), 4);
    const scale = scaled === 0 ? 1 : scaled === 1 ? one() : [one(), one()], both = [].concat(scale, scale).slice(0, 2);
    const side = (from, to) => (parts ? digits(random(from, to), 2) : whole(from, to));
    const [least, most] = extent === "small" ? [2, 7] : extent === "large" ? [50, 400] : [8, 44];
    const color = random() < 0.25 ? some_oklab : some_color, edge = Math.ceil(4 / Math.min(...both));
    const [w, h] = both.map((s) => Math.floor(104 / s)), box = [edge, edge, whole(w / 2, w - 4), whole(h / 2, h - 4), random() < 0.3 ? whole(2, 12) : 0];
    const place = (size) => size.map((v, k) => {
      const at = v > box[2 + k] ? random(box[2 + k] * 0.2, box[2 + k] * 0.8) : random() < 0.4 ? 0 : random(-v, v);
      return parts ? digits(at, 2) : Math.round(at);
    });
    const name = `${what}, ${extent}, ${parts ? "parts" : "whole"}, ${["scale 1", "one scale", "two scales"][scaled]}, ${i}`;
    const group = random() < 0.15 ? digits(random(0.1, 0.9), 2) : 1;
    if (what === "grid" || what === "dots") {
      const a = side(least, most), size = [a, random() < 0.7 ? a : side(least, most)], c = color(), at = place(size);
      add(name, box, scale, what === "grid" ? [line(180, c, size, at), line(90, c, size, at)] : [dot(c, size, at)], group);
    } else {
      const size = [side(least, most), side(least, most)], hard = random() < 0.4, count = whole(2, 4), reach = what === "linear" ? 1 : 0.75;
      const degrees = random() < 0.5 ? pick([0, 45, 90, 135, 180]) : whole(0, 359), t = (degrees * Math.PI) / 180;
      const length = what === "linear" ? size[0] * Math.abs(Math.sin(t)) + size[1] * Math.abs(Math.cos(t)) : size[0] * reach;
      let stops = Array.from({ length: count }, () => [digits(random(0, length), 3), ...color()]).sort((p, q) => p[0] - q[0]);
      if (hard) stops = stops.flatMap((s, k) => (k ? [[s[0], ...stops[k - 1].slice(1)], s] : [s]));
      add(name, box, scale, [{ kind: what, degrees, stops, size, place: place(size) }], group);
    }
  }
};

/// Tiles of an even size with an edge at 1, 2 or 4 px, at a scale at which the edge lies on a pixel of the picture: exactly
/// there, or where the size is rounded up to it.
const add_edges = (count) => {
  for (let i = 0; i < count;) {
    const ways = ["right", "bottom", "both"][i % 3], side = 2 * whole(4, 32), at = pick([1, 2, 4]);
    const sizes = [];
    for (let n = Math.ceil(side / 4); n <= side * 3; n++) if (Math.abs(((n * at) / side) % 1 - 0.5) < 1e-9) sizes.push(n);
    if (!sizes.length || at >= side) continue;
    const pixels = pick(sizes), exact = random() < 0.5, scale = exact ? pixels / side : digits((pixels - random()) / side, 4);
    if (scale < 0.2 || Math.ceil(Math.fround(side * Math.fround(scale))) !== pixels) continue;
    if (ways === "both" && side * scale > 90) continue;
    const color = i % 4 === 0 ? some_oklab : some_color, edge = Math.ceil(4 / scale), room = Math.floor(108 / scale) - edge;
    if (room < at + 3) continue;
    const other = whole(8, 40) > 45 / scale ? Math.max(2, Math.floor(45 / scale)) : whole(8, 40);
    const size = ways === "right" ? [side, Math.min(other, 45 / scale)] : ways === "bottom" ? [Math.min(other, 45 / scale), side] : [side, side];
    const parts = random() < 0.3, place = size.map(() => { const v = random() < 0.25 ? 0 : random(0, Math.max(0, Math.min(side, room - at - 2))); return parts ? digits(v, 2) : Math.floor(v); });
    // Behind the edge it is clear, or has a colour, or goes on to a third stop.
    const layers = (ways === "both" ? [180, 90] : [ways === "right" ? 90 : 180]).map((degrees) => {
      const c = color(), behind = random() < 0.4 ? CLEAR : color(), last = random() < 0.4 ? [[digits(random(at + 0.5, side), 2), ...color()]] : [];
      return { kind: "linear", degrees, short: random() < 0.5, stops: [[0, ...c], [at, ...c], [at, ...behind], ...last], size, place };
    });
    add(`edge at ${at} of ${side}, ${ways}, ${pixels} pixels, ${color === some_oklab ? "oklab" : "srgb"}, ${layers[0].stops.length} stops, ${i}`, [edge, edge, room, room, random() < 0.2 ? 6 : 0], scale, layers);
    i++;
  }
};

/// Boxes whose layers have to be drawn together, or must not be. A line of a grid or a dot is a layer with holes.
const add_grounds = (count) => {
  const kinds = process.env.KIND ? [process.env.KIND] : ["opaque with holes", "opaque without holes", "fades only", "hard edges only", "colour below", "colour below two", "round parent", "round in a round parent", "square, colour below"];
  for (let i = 0; i < count; i++) {
    const kind = kinds[i % kinds.length], turn = Math.floor(i / kinds.length), parts = random() < 0.5, one = () => digits(random(0.4, 2.2), 4);
    const scale = [1, one(), [one(), one()]][turn % 3], both = [].concat(scale, scale).slice(0, 2);
    const side = (from, to) => (parts ? digits(random(from, to), 2) : whole(from, to)), edge = Math.ceil(4 / Math.min(...both));
    const [w, h] = both.map((s) => Math.floor(104 / s)), [bw, bh] = [whole(w / 2, w - 4), whole(h / 2, h - 4)];
    const box = [edge, edge, bw, bh, kind === "square, colour below" ? 0 : whole(2, Math.floor(Math.min(bw, bh) / 2))];
    const mix = random() < 0.25 ? some_oklab : some_color, alpha = (c, a) => [c[0], c[1], c[2], a, ...c.slice(4)], full = (c) => alpha(c, 1), pale = (c) => alpha(c, digits(random(0.05, 0.9), 2));
    const count = kind === "colour below" || (kind === "square, colour below" && random() < 0.5) ? 1 : 2, first = whole(0, 1);
    const layers = Array.from({ length: count }, (_, k) => {
      const a = side(8, 44), size = [a, random() < 0.6 ? a : side(8, 44)], place = size.map((v) => (random() < 0.4 ? 0 : parts ? digits(random(-v, v), 2) : whole(-v, v)));
      const holes = (c) => (random() < 0.6 ? line(k ? 90 : 180, c, size, place) : dot(c, size, place));
      const smooth = (c, d) => ({ kind: random() < 0.25 ? "radial" : "linear", degrees: whole(0, 359), stops: [[0, ...c], [digits(random(5, 30), 2), ...d]], size, place });
      const fade = () => { const c = full(mix()), ends = [c, random() < 0.5 ? CLEAR : alpha(c, 0)]; return smooth(...(random() < 0.5 ? ends : ends.reverse())); };
      if (kind === "opaque with holes") return holes(full(mix()));
      if (kind === "opaque without holes") return smooth(full(mix()), full(mix()));
      if (kind === "fades only") return k === first ? fade() : pick([fade, () => holes(full(mix())), () => smooth(full(mix()), full(mix()))])();
      if (kind === "hard edges only") return holes(k === first ? pale(mix()) : mix());
      const c = k === first || count === 1 ? pale(mix()) : mix();
      return random() < 0.6 ? holes(random() < 0.3 ? full(c) : c) : smooth(c, mix());
    });
    add(`${kind}, ${i}`, box, scale, layers, random() < 0.2 ? digits(random(0.1, 0.9), 2) : 1);
    const last = cases[cases.length - 1];
    if (kind.includes("colour below")) last.under = random() < 0.5 ? full(some_color()) : pale(some_color());
    if (kind.includes("round parent")) {
      // The box is as large as the parent, reaches out of it, or lies inside and touches the round corner.
      const way = whole(0, 2), own = (a, b) => (kind === "round parent" ? 0 : whole(2, Math.floor(Math.min(a, b) / 2)));
      const [x, y, a, b] = way === 0 ? box : way === 1 ? [edge - whole(0, 6), edge - whole(0, 6), bw + whole(6, 20), bh + whole(6, 20)] : [edge + whole(0, 3), edge, whole(bw / 2, bw - 3), bh];
      last.parent = box;
      last.box = [x, y, a, b, own(a, b)];
      last.name = `${kind}, ${["as large", "larger", "smaller"][way]}, ${i}`;
    }
  }
};

if (process.env.MORE || process.env.EDGES || process.env.GROUNDS) {
  add_random(Number(process.env.MORE ?? 0));
  add_edges(Number(process.env.EDGES ?? 0));
  add_grounds(Number(process.env.GROUNDS ?? 0));
} else {
  const [ink, faint] = [[20, 30, 60, 1], [20, 30, 60, 0.12]];
  for (const scale of [1, 0.5, 0.9137, 1.0345, 1.25, 1.7]) {
    const box = [Math.ceil(4 / scale), Math.ceil(4 / scale), Math.floor(110 / scale), Math.floor(110 / scale), 0];
    for (const [name, color] of [["opaque", ink], ["alpha", faint]]) {
      for (const side of [20, 24, 32, 40]) {
        add(`grid of ${side}, ${name}, scale ${scale}`, box, scale, [line(180, color, [side, side]), line(90, color, [side, side])]);
        add(`dots of ${side}, ${name}, scale ${scale}`, box, scale, [dot(color, [side, side])]);
      }
      add(`vertical lines of 20, ${name}, scale ${scale}`, box, scale, [line(90, color, [20, 20])]);
      add(`dots of 24 by 16 from the middle, ${name}, scale ${scale}`, box, scale, [dot(color, [24, 16], [12, 8])]);
    }
  }
  add_random(80);
  add_edges(40);
  add_grounds(60);
}

const color = ([x, y, z, a, oklab]) => `${oklab ? "oklab" : "rgb"}(${x} ${y} ${z} / ${a})`;
const image = (l) => {
  const at = l.stops[1][0], [c, behind] = [color(l.stops[0].slice(1)), l.stops[2] && color(l.stops[2].slice(1))];
  // Two ways to write the same edge.
  const stops = [...(l.short === undefined ? [] : l.short ? [`${c} ${at}px`, `${behind} ${at}px`] : [`${c} 0 ${at}px`, `${behind} 0`]),
    ...l.stops.slice(l.short === undefined ? 0 : 3).map(([o, ...c]) => `${color(c)} ${o}px`)].join(",");
  return `${l.kind === "linear" ? `linear-gradient(${l.degrees}deg` : "radial-gradient(ellipse farthest-corner"},${stops}) ${l.place[0]}px ${l.place[1]}px/${l.size[0]}px ${l.size[1]}px`;
};
/// The outer element is large. Chromium blurs some boxes that hang far out of a small one with a transform.
const picture = ({ box: [x, y, w, h, r], scale, layers, opacity, under, parent: p }) => {
  const paints = process.env.SOLID ? "#000" : `${[...layers].reverse().map(image).join(",")}${under ? ` ${color(under)}` : ""}`;
  const own = `<div style="position:absolute;left:${x - (p ? p[0] : 0)}px;top:${y - (p ? p[1] : 0)}px;width:${w}px;height:${h}px;border-radius:${r}px;opacity:${p ? 1 : opacity};background:${paints}"></div>`;
  const all = p ? `<div style="position:absolute;left:${p[0]}px;top:${p[1]}px;width:${p[2]}px;height:${p[3]}px;border-radius:${p[4]}px;overflow:hidden;opacity:${opacity}">${own}</div>` : own;
  return `<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style><div style="position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;transform:scale(${scale})">${all}</div>`;
};

/// Sizes and places as Chromium keeps them: cut to 1/64 px, towards 0.
const kept = (v) => Math.trunc(digits(v * 64, 6)) / 64;
/// Along one direction: the start and the size of a tile, and how much its picture is stretched.
/// A tile at most half a pixel larger or smaller than the box becomes as large as the box, and the picture of the asked size is stretched to it.
/// A first tile that would begin behind the start of the box is set back by the size that was asked for, not by the new one.
const along = (start, box, place, asked) => {
  const [size, at] = [kept(asked), kept(place)];
  if (Math.abs(size - box) > 0.5) return [start + at, size, 1];
  return [start + (at > 0 ? at - size : at), box, box / size];
};
const drawn = ({ box: [x, y, w, h, r], scale, layers, opacity, under, parent }) => {
  const parts = layers.map((l) => {
    let [[tx, tw, sx], [ty, th, sy]] = [along(x, w, l.place[0], l.size[0]), along(y, h, l.place[1], l.size[1])];
    const [gw, gh] = [tw / sx, th / sy];
    const last = l.stops[l.stops.length - 1][0];
    const oklab = l.stops.some((s) => s[5]), by = oklab ? 1 : 255;
    const stops = `${oklab ? "oklab" : "srgb"}:pad:${l.stops.map(([o, a, b, c, alpha]) => [o / last, a / by, b / by, c / by, alpha].join(",")).join("/")}`;
    // One copy that covers the whole box is an ordinary gradient. It does not have to be the one at the asked place.
    const [cx, cy] = [tx + Math.floor((x - tx) / tw) * tw, ty + Math.floor((y - ty) / th) * th], alone = cx + tw >= x + w && cy + th >= y + h;
    if (alone) [tx, ty] = [cx, cy];
    const [word, rest] = alone ? ["paint", `${x} ${y} ${w} ${h} 0`] : ["tiles", `${x} ${y} ${w} ${h} ${tx} ${ty} ${tw} ${th}`];
    if (l.kind === "radial") return `${word} radial:0,0,0,0,0,1:${last * sx},0,0,${(last * gh * sy) / gw},${tx + tw / 2},${ty + th / 2}:${stops} ${rest}`;
    const t = (l.degrees * Math.PI) / 180, [dx, dy] = [Math.sin(t), -Math.cos(t)], half = (gw * Math.abs(dx) + gh * Math.abs(dy)) / 2;
    // The line of the gradient of the asked size, stretched with the picture.
    const slope = [dx / last / sx, dy / last / sy], whole_way = slope[0] ** 2 + slope[1] ** 2;
    const from = [tx + (gw / 2 - dx * half) * sx, ty + (gh / 2 - dy * half) * sy], to = [from[0] + slope[0] / whole_way, from[1] + slope[1] / whole_way];
    return `${word} linear:${from},${to}:${stops} ${rest}`;
  });
  const ground = under ? [`ground ${x} ${y} ${w} ${h} ${under.slice(0, 4)}`] : [], own = [`own ${x} ${y} ${w} ${h} ${r}`, ...ground, ...parts, "done"];
  const inside = parent ? [`clip ${parent.join(" ")}`, ...own, "end"] : own;
  return [`move ${scale[0]} 0 0 ${scale[1]} 0 0`, ...(opacity < 1 ? [`group ${opacity}`, ...inside, "end"] : inside), "end"].join(";");
};

if (process.env.DRY) { writeFileSync(`${OUT}/gradient_tiles.tsv`, cases.map((c) => `${c.name}\t${drawn(c)}\n`).join("")); process.exit(); }
const browser = await chromium.launch({ headless: true, args: FLAGS });
const sheet = new PNG({ width: SIZE * COLUMNS, height: SIZE * Math.ceil(cases.length / COLUMNS) });
await Promise.all([0, 1, 2, 3].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  for (let i = k; i < cases.length; i += 4) {
    await page.setContent(picture(cases[i]));
    PNG.bitblt(PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: SIZE, height: SIZE } })), sheet, 0, 0, SIZE, SIZE, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE);
  }
}));
writeFileSync(`${OUT}/gradient_tiles.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/gradient_tiles.tsv`, cases.map((c) => `${c.name}\t${drawn(c)}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cases.length, "cases");
await browser.close();
