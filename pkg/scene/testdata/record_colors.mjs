// Records the pixels that Chromium paints for random colours, for color_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_colors.mjs [count] [seed] > pkg/scene/testdata/colors.tsv
//
// Each line has a colour, whether Chromium takes it, and the red, green and blue of a box with this background on
// white and on black, in hexadecimal digits. The text colour of the box is the first column of the line, or empty for
// black. Every second box has its background from a style sheet and not from an inline style.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [count, first] = [Number(process.argv[2] ?? 1500), Number(process.argv[3] ?? 1)];
let state = first;
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];
const chance = (percent) => pick(100) < percent;
const number = (low, high, digits = 3) => String(Number((low + ((high - low) * pick(100001)) / 100000).toFixed(digits)));

const RGB = ["srgb", "srgb-linear", "display-p3", "display-p3-linear", "a98-rgb", "prophoto-rgb", "rec2020"];
const XYZ = ["xyz", "xyz-d50", "xyz-d65"];
const alpha = () => (chance(65) ? "" : ` / ${one([() => number(0, 1), () => `${number(0, 100, 1)}%`, () => "0", () => "1.5", () => "none", () => "50%"])()}`);
const none = (text) => (chance(4) ? "none" : text);
const hue = () => none(one([() => number(0, 360, 2), () => number(0, 360, 1), () => number(-400, 800, 1), () => `${number(0, 360, 1)}deg`, () => `${number(0, 1)}turn`, () => `${number(0, 6)}rad`])());
const sum = (text) => (chance(4) ? one([`calc(${text} * 0.7)`, `calc(${text} + ${text} / 2)`, `min(${text}, ${text} * 0.4)`]) : text);
const share = (low, high, whole) => none(sum(chance(50) ? number(low, high, 4) : `${number((low / whole) * 100, (high / whole) * 100, 2)}%`));
const light = (whole) => none(chance(6) ? one(["0", "0%", "100%", String(whole), String(whole * 1.2), "-5%"]) : chance(50) ? number(0, whole, 4) : `${number(0, 100, 2)}%`);
const LEGACY = [() => "red", () => "white", () => "black", () => "transparent", () => "rebeccapurple", () => `#${pick(4096).toString(16).padStart(3, "0")}`, () => `#${pick(16777216).toString(16).padStart(6, "0")}80`, () => `rgb(${pick(256)}, ${pick(256)}, ${pick(256)}, ${number(0, 1, 2)})`, () => `hsl(${pick(360)} ${pick(101)}% ${pick(101)}%)`];
const legacy = () => one(LEGACY)();
const FORMS = {
  oklch: () => `oklch(${light(1)} ${chance(5) ? "0" : share(0, chance(20) ? 0.5 : 0.25, 0.4)} ${hue()}${alpha()})`,
  oklab: () => `oklab(${light(1)} ${share(-0.3, 0.3, 0.4)} ${share(-0.3, 0.3, 0.4)}${alpha()})`,
  lab: () => `lab(${light(100)} ${share(-100, 100, 125)} ${share(-100, 100, 125)}${alpha()})`,
  lch: () => `lch(${light(100)} ${chance(5) ? "0" : share(0, 130, 150)} ${hue()}${alpha()})`,
  color: () => (chance(75) ? `color(${one(RGB)} ${share(-0.1, 1.1, 1)} ${share(-0.1, 1.1, 1)} ${share(-0.1, 1.1, 1)}${alpha()})` : `color(${one(XYZ)} ${share(0, 1, 1)} ${share(0, 1, 1)} ${share(0, 1, 1)}${alpha()})`),
  hwb: () => `hwb(${hue()} ${none(`${pick(101)}%`)} ${none(chance(50) ? `${pick(60)}%` : String(pick(60)))}${alpha()})`,
  rgb: () => `rgb(${none(number(-20, 280, 1))} ${none(`${number(0, 100, 1)}%`)} ${none(number(0, 255, 1))}${alpha()})`,
  hsl: () => `hsl(${hue()} ${none(`${pick(101)}%`)} ${none(`${pick(101)}%`)}${alpha()})`,
};
const plain = (current) => (current && chance(12) ? "currentcolor" : chance(35) ? legacy() : one(Object.values(FORMS))());
const SPACES = ["srgb", "srgb-linear", "display-p3", "a98-rgb", "prophoto-rgb", "rec2020", "lab", "oklab", "oklab", "oklab", "xyz", "xyz-d50", "hsl", "hwb", "lch", "oklch", "oklch"];
const percent = () => (chance(45) ? "" : ` ${one(["50%", "0%", "100%", "30%", `${number(0, 100, 1)}%`])}`);
const mix = (current, depth = 0) => {
  const space = one(SPACES);
  const way = ["hsl", "hwb", "lch", "oklch"].includes(space) && chance(40) ? ` ${one(["shorter", "longer", "increasing", "decreasing"])} hue` : "";
  const color = () => (depth < 2 && chance(12) ? mix(current, depth + 1) : plain(current));
  const part = () => {
    const share = chance(5) ? one([" calc(20% + 25%)", " calc(0.4 * 100%)", " calc(130%)", " min(30%, 45%)"]) : percent();
    return share && chance(15) ? `${share.trim()} ${color()}` : `${color()}${share}`;
  };
  return `color-mix(in ${space}${way}, ${part()}, ${part()})`;
};
const LETTERS = { rgb: ["r", "g", "b"], hsl: ["h", "s", "l"], hwb: ["h", "w", "b"], lab: ["l", "a", "b"], oklab: ["l", "a", "b"], lch: ["l", "c", "h"], oklch: ["l", "c", "h"] };
const relative = (current) => {
  const origin = chance(15) ? mix(current) : plain(current);
  const end = chance(50) ? "" : ` / ${one(["0.5", "50%", "alpha", "calc(alpha * 0.5)", "calc(alpha + 0.2)"])}`;
  const change = (c) => (chance(60) ? c : one([`calc(${c} * 0.8)`, `calc(${c} * 1.2)`, `calc(${c} / 2)`, `min(${c}, 50)`, `max(${c}, 0.3)`, `clamp(0, ${c}, 0.6)`, `calc(1 - ${c})`, `calc((${c} + 0.1) * 0.9)`]));
  if (chance(15)) { const x = chance(30); return `color(from ${origin} ${one(x ? XYZ : RGB)} ${(x ? ["x", "y", "z"] : ["r", "g", "b"]).map(change).join(" ")}${end})`; }
  const name = one(Object.keys(LETTERS));
  return `${name}(from ${origin} ${LETTERS[name].map(change).join(" ")}${end})`;
};
const cases = Array.from({ length: count }, () => {
  const roll = pick(100);
  const text = chance(30) ? one([legacy, FORMS.oklch, FORMS.lab])() : "";
  return [text, roll < 45 ? one([...Object.values(FORMS), FORMS.oklch, FORMS.oklch])() : roll < 75 ? mix(true) : relative(true)];
});
// What the text of the standard leaves open, or says in another way. Each of these is at the end of the file.
const shades = (space, list) => list.map((x) => `color(${space} ${x} ${x} ${x})`);
const chosen = [
  ...shades("rec2020", [0.02, 0.05, 0.08, 0.1, 0.2, 0.3, 0.5, 0.7]),
  ...shades("prophoto-rgb", [0.01, 0.015, 0.02, 0.025, 0.03, 0.035, 0.1, 0.5]),
  // Fractions of a channel inside of another colour.
  "rgb(from rgb(100.4 100.4 100.4) calc(r * 2.5) calc(g * 2.5) calc(b * 2.5))",
  "color-mix(in oklch, color(srgb 0.8494 0.8587 0.4183) 30%, rgb(125.4 48.9% 131.3) 100%)",
  // A mix in hsl or hwb keeps its hue, also if it is grey or cannot be seen.
  "color-mix(in hsl, color-mix(in hsl, transparent, black 0%), color(xyz 0.5426 0.7923 none) 30%)",
  "color-mix(in hsl, color-mix(in hsl, hsl(110 74% 50% / 0), hsl(110 74% 50% / 0)), hsl(200 74% 50%))",
  "color-mix(in hwb, rebeccapurple, color-mix(in hwb, hwb(255.9deg 50% 59% / 50%), white))",
  // Ordinary colours that are nearly greys, and greys: two of the ones nearest to a grey among those with whole channels, a
  // named one, one of Tailwind, and white and gray.
  ...["#feffff", "#040505", "#808081", "snow", "oklch(98.5% 0.001 106.423)", "white", "gray"].flatMap((x) => ["lch", "oklch"].map((space) => `color-mix(in ${space}, ${x}, blue)`)),
  "color-mix(in lch, lab(50 0.25 0), blue)",
  // An alpha that is missing on both sides, with less than 100% together.
  "color-mix(in oklab, color-mix(in srgb, rgb(0 255 0 / none) 30%, rgb(0 255 0 / none) 30%), red)",
  // The lightness is cut before the division by alpha.
  "color-mix(in oklch, #0ce 0%, lab(120 69.39% -64.914 / 50%))",
  "color-mix(in lch, 1.6% transparent, oklch(1 0.0833 176))",
  // Two hues that are the same, or opposite.
  "color-mix(in lch increasing hue, tomato, tomato)",
  "color-mix(in lch longer hue, tomato, tomato)",
  "color-mix(in hsl, red, cyan)",
  "color-mix(in oklch longer hue, oklch(0.5 0.1 20), oklch(0.5 0.1 20.01))",
  "color-mix(in oklch decreasing hue, oklch(0.5 0.1 20), oklch(0.5 0.1 20.01))",
  // Channels that are 0 up to rounding, where the curve is steep.
  "color-mix(in a98-rgb, red, blue)",
  "color(from red a98-rgb r g b)",
  // A grey that has a hue in Chromium, and one that has none.
  "color-mix(in oklch, color(a98-rgb 0.9 0.9 0.9), blue)",
  "color-mix(in oklch, color(srgb 0.9 0.9 0.9), blue)",
];
for (const color of chosen) cases.push(["", color]);
cases.push(["hsl(3 68% 0%)", "color-mix(in hsl, hsl(89.3deg 6% 74%), currentcolor)"], ["rgb(100.4 100.4 100.4)", "rgb(from currentcolor calc(r * 2.5) calc(g * 2.5) calc(b * 2.5))"]);

const [CELL, WIDE, HIGH] = [4, 1280, 720];
const PER_PAGE = Math.floor((WIDE / CELL) * (HIGH / CELL) / 2);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH } });
for (let from = 0; from < cases.length; from += PER_PAGE) {
  const part = cases.slice(from, from + PER_PAGE);
  await page.setContent("<!doctype html><style>html, body { margin: 0; background: #fff }</style><body></body>");
  const taken = await page.evaluate(({ part, CELL, WIDE }) => {
    const rules = [];
    const out = part.map(([text, color], i) => {
      for (const k of [0, 1]) {
        const at = 2 * i + k;
        const [x, y] = [(at * CELL) % WIDE, Math.floor((at * CELL) / WIDE) * CELL];
        const under = document.body.appendChild(document.createElement("div"));
        under.style.cssText = `position: absolute; left: ${x}px; top: ${y}px; width: ${CELL}px; height: ${CELL}px; background: ${k ? "#000" : "#fff"}`;
        const e = under.appendChild(document.createElement("div"));
        e.style.cssText = `width: ${CELL}px; height: ${CELL}px; color: ${text || "black"}`;
        if (i % 2) e.style.backgroundColor = color;
        else { e.id = `c${at}`; rules.push(`#c${at} { background-color: ${color} }`); }
      }
      return CSS.supports("color", color);
    });
    document.head.appendChild(document.createElement("style")).textContent = rules.join("\n");
    return out;
  }, { part, CELL, WIDE });
  const picture = (await page.screenshot()).toString("base64");
  const pixels = await page.evaluate(async ({ picture, length, CELL, WIDE }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob(), { colorSpaceConversion: "none" });
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    return Array.from({ length }, (_, at) => {
      const place = ((Math.floor((at * CELL) / WIDE) * CELL + 1) * image.width + ((at * CELL) % WIDE) + 1) * 4;
      return [0, 1, 2].map((k) => data[place + k].toString(16).padStart(2, "0")).join("");
    });
  }, { picture, length: part.length * 2, CELL, WIDE });
  part.forEach(([text, color], i) => console.log([text, color, taken[i] ? 1 : 0, pixels[2 * i], pixels[2 * i + 1]].join("\t")));
}
await browser.close();
