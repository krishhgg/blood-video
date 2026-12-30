// Records how Chromium draws inset shadows.
//
//   node pkg/draw/testdata/capture_insets.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes insets.png with one case in each cell
// of 160 by 120 px, and insets.tsv with a name and what is drawn. shadow_cells.mjs has the words of a drawing. The stored
// files are from Linux x86-64. No case has a text.
import { numbers, record } from "./shadow_cells.mjs";

const INK = "18,40,46,1";
const PINK = "200,40,90,0.55";
const inset = (x, y, w, h, r, dx, dy, blur, spread = 0, color = INK, ground = "") => `inset ${x} ${y} ${w} ${h} ${color} ${r} ${dx} ${dy} ${blur} ${spread}${ground && ` ${ground}`}`;
const moved = (x, y, drawing) => `move 1 0 0 1 ${x} ${y};${drawing};end`;
const turned = (degrees, drawing, sx = 1, sy = sx) => {
  const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  return `move ${[c * sx, s * sx, -s * sy, c * sy, 80, 60].map((v) => +v.toFixed(6)).join(" ")};${drawing};end`;
};
// Chosen ones.
const cases = [
  // The end of the frame inside of a pixel, and the ways to blur.
  ...[0.3, 0.6, 0.7, 1, 1.1, 1.3, 1.5, 1.7, 2.3, 3.4, 3.9, 4, 5.3, 8, 13, 30, 80, 200, 300].map((blur) => [`blur ${blur}`, inset(20, 20, 120, 80, 0, 3, 5, blur)]),
  ...[[0.3, 0], [0, 0.3], [0.5, 0.5], [0.3, 0.7]].flatMap(([x, y]) => [0, 1.3, 7].flatMap((blur) => [0, 14].map((r) => [`moved by ${x} ${y}, blur ${blur}, radius ${r}`, moved(x, y, inset(20, 20, 120, 80, r, 2, 4, blur, 1))]))),
  // Spread. The hole gets sharp corners, larger ones, or it is gone.
  ...[-12, -3.5, 0, 3.5, 12, 39].flatMap((spread) => [0, 9].flatMap((r) => [0, 7].map((blur) => [`spread ${spread}, radius ${r}, blur ${blur}`, inset(20, 20, 120, 80, r, 0, 2, blur, spread)]))),
  ["wide blur, scaled up", turned(0, inset(-30, -20, 60, 40, 0, 0, 0, 200), 2)], ["wide blur, scaled down", turned(0, inset(-120, -80, 240, 160, 0, 0, 0, 300), 0.5)],
  ["no hole", inset(20, 20, 120, 80, 9, 5, 5, 12, 40)], ["no hole, between pixels", moved(0.3, 0.3, inset(20, 20, 120, 80, 0, 5, 5, 12, 60))],
  ...[[122, 0, 20], [118, 0, 20], [0, -90, 0], [0, 85, 12], [400, 0, 40]].map(([x, y, blur]) => [`hole beside the box, ${x} ${y}`, inset(20, 20, 120, 80, 0, x, y, blur)]),
  // Corners.
  ...["2", "4,16,3,8", "40", "30/12", "0,30,0,0"].flatMap((r) => [0, 6].map((blur) => [`radius ${r}, blur ${blur}`, inset(20, 20, 120, 80, r, 0, 3, blur)])),
  // Transforms.
  ...[0, 12].flatMap((r) => [
    ["scaled up", 0, 1.3], ["scaled down", 0, 0.6], ["turned by 90", 90, 1], ["turned by 10", 10, 1], ["turned by 37", 37, 0.8], ["stretched 2 to 1", 0, 1.4, 0.7], ["stretched 4 to 1", 0, 1.6, 0.4], ["stretched and turned", 20, 1.3, 0.6],
  ].flatMap(([name, degrees, sx, sy]) => [[0, 0], [9, 4], [9, -4]].map(([blur, spread]) => [`${name}, radius ${r}, blur ${blur}, spread ${spread}`, turned(degrees, inset(-40, -30, 80, 60, r, 2, 3, blur, spread), sx, sy)]))),
  // The order, and the background.
  ...[0, 12].flatMap((r) => [
    [`background, radius ${r}`, inset(20, 20, 120, 80, r, 0, 3, 9, 1, PINK, "90,160,220,1")],
    [`two, radius ${r}`, `${inset(20, 20, 120, 80, r, 0, -8, 10, 0, PINK)};${inset(20, 20, 120, 80, r, 4, 4, 6, 0, "30,120,60,0.7")}`],
    [`outer and inset, radius ${r}`, `shadow 20 20 120 80 ${INK} ${r} 0 4 9 0;${inset(20, 20, 120, 80, r, 0, 3, 9, 1, PINK)}`],
    [`clip, radius ${r}`, `clip 40 10 50 60 0;${inset(20, 20, 120, 80, r, 0, 3, 9, 1, PINK)};end`],
  ]),
  // Groups. An inset shadow always needs a layer, and nothing of it is cut off there.
  ...[0.35, 0.8].flatMap((o) => [
    ["alone", inset(20, 20, 120, 80, 0, 5, 7, 12, 0, PINK)], ["alone, round", inset(20, 20, 120, 80, 14, 5, 7, 12, 0, PINK)], ["alone, turned", turned(10, inset(-40, -30, 80, 60, 0, 2, 3, 9, 2, PINK))],
    ["fill and clear one", `fill 6 6 20 30 200,40,90,0.7 0;${inset(40, 30, 70, 50, 0, 5, 7, 12, 0, "9,9,9,0")}`], ["fill and hidden one", `fill 6 6 20 30 200,40,90,0.7 0;${inset(40, 30, 70, 50, 0, 0, 0, 0)}`],
    ["alone, no hole", inset(20, 20, 120, 80, 0, 0, 0, 5, 50, PINK)], ["fill and clear one without a hole", `fill 6 6 20 30 200,40,90,0.7 0;${inset(40, 30, 70, 50, 0, 0, 0, 5, 50, "9,9,9,0")}`],
  ].map(([name, drawing]) => [`${name}, ${o}`, `group ${o};${drawing};end`])),
];

// Random ones, made after the rules were written down. First cards and buttons of usual sizes, with the usual shadows. The
// page moves its boxes to whole pixels, so only a transform puts one between two.
const { between, one } = numbers(20261230);
const color = () => `${between(0, 255)},${between(0, 255)},${between(0, 255)},${one(1, between(0.1, 0.9, 2))}`;
const solid = () => `${between(0, 255)},${between(0, 255)},${between(0, 255)},1`;
for (let i = 1; i <= 60; i++) {
  const [w, h] = one([between(90, 150), between(60, 110)], [between(60, 150), between(24, 56)]);
  const radius = one(0, 4, 6, 8, 12, 16, 20, 24, h / 2);
  const [dx, dy, blur, spread] = one([0, 1, 0, 0], [0, 1, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1], [0, 2, 4, 0], [0, 1, 2, 0], [0, 0, between(6, 40), 0], [0, -between(2, 10), between(4, 24), 0], [0, 0, between(10, 30), between(1, 6)]);
  const drawing = inset(between(2, 157 - w), between(2, 117 - h), w, h, radius, dx, dy, blur, spread, one(color(), "255,255,255,0.4", "0,0,0,0.25"), solid());
  const down = one(0, 0.25, 0.5);
  cases.push([`random card ${i}`, down === 0 ? drawing : moved(0, down, drawing)]);
}
for (let i = 1; i <= 60; i++) {
  const [w, h] = [2 * between(10, 55), 2 * between(10, 40)];
  const radius = one(0, 0, between(1, 30), `${between(0, 20)},${between(0, 20)},${between(0, 20)},${between(0, 20)}`);
  const drawing = inset(-w / 2, -h / 2, w, h, radius, between(-15, 15, 1), between(-15, 15, 1), one(0, 1, between(0, 6, 1), between(6, 40, 1)), between(-8, 12, 1), color());
  const way = one("moved", "scaled", "stretched", "turned");
  const [sx, sy] = way === "scaled" ? Array(2).fill(between(0.5, 1.4, 2)) : way === "stretched" ? [between(0.5, 1.4, 2), between(0.5, 1.4, 2)] : [1, 1];
  cases.push([`random ${i}, ${way}`, way === "moved" ? moved(between(75, 85, 2), between(55, 65, 2), drawing) : turned(way === "turned" ? between(-180, 180) : 0, drawing, sx, sy)]);
}

// Whether a shadow uses the clip around it. If it does, a second clip inside of that one is multiplied with it, and else both
// become one. They share their left and upper side, inside of a pixel. Two boxes lie in the first clip, and the blur of an
// outer shadow of the others would reach it, but not the box itself.
for (const [name, x] of [["in the clip", 60], ["partly in the clip", 90], ["beside the clip", 104], ["further away", 122]]) {
  cases.push([`uses a clip, ${name}`, `move 1 0 0 1 0.3 0.5;clip 30 20 70 60 0;${inset(x, 30, 30, 30, 0, 2, 2, 20)};clip 30 20 50 40 0;fill 10 10 120 90 200,40,90,1 0;end;end;end`]);
}

await record("insets", cases);
