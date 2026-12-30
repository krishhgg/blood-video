// Records which transitions Chromium starts when the inline style of an element changes, for transition_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_transitions.mjs [count] [seed] > pkg/scene/testdata/transitions.jsonl
//
// Each line has the style of the box around the element, the style before and after, and the properties of the
// transitions that start, in the order of the alphabet. The first lines ask about one property each: all pairs of its
// values, with `transition: all 1s`. The others are random.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [count, first] = [Number(process.argv[2] ?? 700), Number(process.argv[3] ?? 1)];
let state = first;
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];
const chance = (percent) => pick(100) < percent;

const EXTENTS = ["0", "7px", "2em", "10%", "calc(10% + 3px)"];
const OFFSETS = ["auto", ...EXTENTS, "-4px"];
const COLORS = ["red", "#0f06", "currentcolor", "transparent", "black"];
const SPREADS = ["normal", "center", "flex-end", "space-between"];
/** Longhands of what the package reads. The first value is the initial one, unless it is `none` of these. */
const LONG = {
  color: ["red", "#0f06", "black", "currentcolor", "transparent"], "font-size": ["16px", "20px", "2em", "50%"], "font-weight": ["normal", "bold", "300"], "font-family": ["A", "B", "A, B"], "font-kerning": ["auto", "none", "normal"],
  "line-height": ["normal", "2", "1.5", "30px", "200%"], "letter-spacing": ["normal", "0", "1px", "0.1em"], "text-align": ["start", "center", "right"], "white-space": ["normal", "nowrap"],
  display: ["block", "inline", "flex"], position: ["static", "relative", "absolute"], "z-index": ["auto", "0", "1", "-2"], "box-sizing": ["content-box", "border-box"],
  width: ["auto", ...EXTENTS], height: ["auto", ...EXTENTS], "min-width": ["auto", ...EXTENTS], "min-height": ["auto", ...EXTENTS], "max-width": ["none", ...EXTENTS], "max-height": ["none", ...EXTENTS],
  "margin-top": OFFSETS, "margin-left": OFFSETS, "padding-right": EXTENTS, "padding-bottom": EXTENTS, top: OFFSETS, right: OFFSETS, bottom: OFFSETS, left: OFFSETS,
  "border-top-width": ["medium", "0", "1px", "1.5px", "7px"], "border-top-style": ["none", "solid", "hidden"], "border-top-color": COLORS, "border-top-left-radius": ["0", "9px", "1px 5%", "50%"],
  "flex-grow": ["0", "1", "2.5"], "flex-shrink": ["1", "0", "2"], "flex-basis": ["auto", ...EXTENTS], "flex-direction": ["row", "column"], "flex-wrap": ["nowrap", "wrap"], "row-gap": ["normal", "0", "6px", "10%"], "column-gap": ["normal", "0", "6px"],
  "justify-content": SPREADS, "align-content": SPREADS, "align-items": ["normal", "center", "flex-end"], "align-self": ["auto", "center", "stretch"],
  overflow: ["visible", "hidden"], opacity: ["1", "0.5", "0"], "background-color": COLORS, "background-image": ["none", "linear-gradient(red, blue)", "linear-gradient(blue, red)", "linear-gradient(90deg, #111, #222 30%)"],
  "aspect-ratio": ["auto", "1", "2 / 2", "16 / 9", "0 / 1"],
  "-webkit-text-fill-color": ["red", "#0f06", "currentcolor", "lime"], "background-clip": ["border-box", "text"],
  "background-size": ["auto", "20px", "20px 10%", "auto 10%", "50% auto", "0", "cover", "contain", "calc(10% + 3px) 4px"], "background-position-x": ["0%", "10px", "right", "calc(10% + 3px)", "0px"], "background-position-y": ["0%", "10px", "bottom", "-20%"], "background-repeat": ["repeat", "no-repeat", "repeat-x"],
  "box-shadow": ["none", "1px 2px 3px red", "0 0 4px", "1px 2px 3px red, 5px 5px blue"], transform: ["none", "scale(2)", "translate(10%, 2px)", "translate(0)", "rotate(30deg)", "scale(2) rotate(30deg)", "scale(1)"], "transform-origin": ["50% 50%", "0 0", "left"],
};
const SHORT = {
  margin: ["0", "1px 2em", "auto"], padding: ["0", "3px 10%"], inset: ["auto", "0", "5px 1px"], border: ["none", "1px solid red", "2px solid", "solid blue"], "border-width": ["1px 2px", "5px"], "border-color": COLORS, "border-style": ["solid", "none solid"],
  "border-radius": ["0", "4px", "1px 2px / 3px"], flex: ["1", "none", "2 3 10px"], gap: ["1px", "2px 3px"], background: ["red", "none", "linear-gradient(red, blue)"], font: ["12px A", "bold 1.5em/2 A"], "margin-inline": ["0", "5px auto"], "inset-block": ["1px", "auto"],
};
const NAMES = Object.keys(LONG);
const TIMES = ["1s", "0s", "200ms", "0.5s", "0s, 1s", "1s, 0s, 2s"];
const NAMED = [
  "all", "none", "opacity", "width, opacity", "margin", "border", "border-color", "background", "inset", "font", "padding, all", "all, opacity", "opacity, all", "transform, OPACITY", "zed, color", "flex, gap", "border-radius", "margin-inline-start, inset-block",
  "inherit, color", "all, none", "border-top, color", "-webkit-transform", "color, color",
];
const transition = () => {
  const roll = pick(4);
  if (roll === 0) return "transition: all 1s";
  if (roll === 1) return `transition: ${one(["opacity 1s", "all 0s 1s", "all 1s -1s", "all 1s -0.5s", "all .3s cubic-bezier(.4, 0, .2, 1)", "1s", "color 1s, all 0s", "all 0s, color 1s", "width 1s ease-in-out 2s, opacity 0s", "none", "margin 1s steps(2, end), color 1s linear(0, 0.5 20%, 1)", "all 1s allow-discrete", "inset 1s, left 0s", "opacity 0s, width", "0s all", "none 1s", "ease", "all 1s, bogus 2s", "all 1ms", "font-size 1s"])}`;
  return [`transition-property: ${one(NAMED)}`, `transition-duration: ${one(TIMES)}`, ...(chance(40) ? [`transition-delay: ${one(["0s", "1s", "-1s", "-0.3s, 0s", "-3s"])}`] : []), ...(chance(20) ? ["transition-behavior: allow-discrete, normal"] : [])].join("; ");
};
const declaration = (names) => { const name = one(names); return `${name}: ${one(LONG[name] ?? SHORT[name])}`; };
const cases = [];
for (const [name, values] of Object.entries(LONG)) {
  for (const before of values) for (const after of values) if (before !== after) cases.push({ around: "color: lime", before: `${name}: ${before}`, after: `${name}: ${after}; transition: all 1s` });
}
for (let i = 0; i < count; i++) {
  const some = Array.from({ length: 5 }, () => (chance(25) ? one(Object.keys(SHORT)) : one(NAMES)));
  const list = () => Array.from({ length: 1 + pick(5) }, () => declaration(some)).join("; ");
  const same = chance(50) ? `${list()}; ` : "";
  cases.push({ around: one(["", "color: lime", "display: flex", "font-size: 30px; line-height: 2"]), before: `${same}${list()}; ${transition()}`, after: `${same}${list()}; ${transition()}` });
}

// Pictures as a background. They come last, so that the random cases above stay as they are.
const dot = (rgb) => Buffer.from([0x42, 0x4d, 58, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 24, 0, ...Array(24).fill(0), ...rgb, 0]);
const files = { "red.bmp": dot([0, 0, 255]), "blue.bmp": dot([255, 0, 0]) };
const layers = ["none", ...Object.keys(files).map((name) => `url(${name})`), "linear-gradient(red, blue)", "linear-gradient(blue, red)"];
for (const before of layers) for (const after of layers) if (before !== after) cases.push({ around: "color: lime", before: `background-image: ${before}`, after: `background-image: ${after}; transition: all 1s` });
// Several images, also against a single one.
const lists = ["url(red.bmp), url(red.bmp)", "url(red.bmp), url(blue.bmp), url(blue.bmp)", "url(red.bmp), url(blue.bmp), url(red.bmp)", "none, url(red.bmp)", "none, url(blue.bmp)", "url(red.bmp), none", "url(red.bmp), url(blue.bmp)", "url(blue.bmp), url(red.bmp)", "url(red.bmp), linear-gradient(red, blue)", "url(blue.bmp), linear-gradient(red, blue)", "linear-gradient(red, blue), linear-gradient(blue, red)", "linear-gradient(blue, red), linear-gradient(red, blue)"];
for (const before of [...layers, ...lists]) for (const after of [...layers, ...lists]) if (before !== after && (lists.includes(before) || lists.includes(after))) cases.push({ around: "color: lime", before: `background-image: ${before}`, after: `background-image: ${after}; transition: all 1s` });

const browser = await launch();
const page = await browser.newPage();
await page.route("https://pictures.test/**", (route) => route.fulfill({ contentType: "image/bmp", body: files[route.request().url().split("/").pop()] }));
await page.setContent('<!doctype html><html lang="en"><base href="https://pictures.test/"><style>* { box-sizing: border-box }</style><body><div id="around"></div></body></html>');
// They have to be loaded, or nothing can fade.
await page.evaluate(async (list) => { for (const src of list) await Object.assign(new Image(), { src }).decode(); }, Object.keys(files));
const lines = await page.evaluate(({ cases, known }) => {
  const around = document.querySelector("#around");
  const look = (e) => getComputedStyle(e).opacity;
  return cases.map((one) => {
    around.style.cssText = one.around;
    const e = document.createElement("div");
    e.textContent = "x";
    e.style.cssText = one.before;
    around.append(e);
    look(e);
    e.style.cssText = one.after;
    look(e);
    const starts = [...new Set(e.getAnimations().map((a) => a.transitionProperty))].filter((name) => known.includes(name)).sort();
    e.remove();
    return JSON.stringify({ ...one, starts });
  });
}, { cases, known: [...NAMES, ...["margin", "padding"].flatMap((n) => ["top", "right", "bottom", "left"].map((s) => `${n}-${s}`)), ...["top", "right", "bottom", "left"].flatMap((s) => ["width", "style", "color"].map((p) => `border-${s}-${p}`)), "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "justify-items", "justify-self"] });
await browser.close();
console.log(lines.join("\n"));
