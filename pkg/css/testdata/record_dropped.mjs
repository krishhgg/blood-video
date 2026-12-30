// Records which values Chromium drops, for the tests of pkg/css.
//
//   npm ci --prefix tools/reference && npx --prefix tools/reference playwright install --only-shell chromium
//   node pkg/css/testdata/record_dropped.mjs 2026 1500 > pkg/css/testdata/dropped.tsv
//
// The arguments are the seed and the number of random values that follow the ones listed here.
//
// Each line has the property, the value, and four words. What the property has with an earlier declaration before this
// one: "earlier" if that one stays, or "read". The same with an empty `var()` in the value: "initial" or "read". The
// same in a keyframe. And what `@supports` says. Uses the browser of the reference pages.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = Number(process.argv[2] ?? 1) >>> 0;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;

// What each property has without the value, and nothing below gives.
const EARLIER = { width: "777px", "background-image": "linear-gradient(red, lime)", transition: "opacity 7s linear 1s" };

const stop = (x) => `linear-gradient(-75deg, ${x}, blue 60%)`;
const cases = [
  ["transition", "background-position 1s cubic-bezier(.6, .6, 0, 1) infinite"],
  ["background-image", "linear-gradient(-75deg,oklch(.205 0 0)/**//10% calc(-11.88455%/**/+20%),oklch(.205 0 0)/**//50% calc(-11.88455%/**/+25%),oklch(.205 0 0)/**//10% calc(-11.88455%/**/+100%))"],
  ...["1s infinite", "infinite 1s", "all 1s infinite", "opacity 1s allow-discrete", "opacity 1s normal", "normal 1s", "1s ease 2s, stroke 1s ease 2s", "opacity 1s infinite, color 1s", "none", "none 1s"].map((v) => ["transition", v]),
  ...["red/10%", "red / 10% 5%", "rgb(1 2 3 / 10%)", "rgb(1 2 3/10%) 5%", "color-mix(in srgb, red, blue 10%) 5%", "red calc(10%/2)", "red calc(5% /**/+/**/ 20%)"].map((v) => ["background-image", stop(v)]),
  ...["radial-gradient(circle at 5px / 6px, red, blue)", "conic-gradient(from 5deg / 2, red, blue)", "repeating-linear-gradient(red / 5px, blue 9px)", "url(\"a/b.png\")"].map((v) => ["background-image", v]),
  ...["min(5px, 6px)", "max(5px + 1px, 6px)", "clamp(1px, 5px, 9px)", "calc(1px * pi)", "calc(1px * (2 + 3))", "calc((5px))", "calc(5px)", "calc(-5px + 9px)", "calc(- 5px)", "calc()", "calc(5px-2px)", "calc(1px*2 3)", "calc(9px - -2px)", "calc(9px + (2px))", "calc(9px +(2px))", "calc(9px (2px))"].map((v) => ["width", v]),
];
const space = () => pick(["", "", " ", " ", " ", "  ", "/**/", " /**/", "/**/ ", " /**/ "]);
const number = (unit) => `${some(0.15) ? pick(["+", "-"]) : ""}${1 + Math.floor(next() * 40)}${some(0.2) ? ".5" : ""}${unit}`;
const sum = (unit, depth) => {
  let out = `${space()}${number(unit)}`;
  for (let n = Math.floor(next() * 3); n > 0; n--) {
    const sign = pick(["+", "-", "+", "-", "*", "/", ""]);
    const right = sign === "*" || sign === "/" ? `${1 + Math.floor(next() * 4)}` : some(0.2) && depth < 2 ? `(${sum(unit, depth + 1)})` : some(0.1) ? `max(${number(unit)}, ${number(unit)})` : number(unit);
    // Mostly as people write it.
    out += some(0.4) ? ` ${sign} ${right}` : `${space()}${sign}${space()}${right}`;
  }
  return out + space();
};
const color = () => pick(["red", "#0f08", "rgb(1, 2, 3)", "rgb(1 2 3 / 50%)", "oklch(.5 .1 9)", "oklch(.5 .1 9 / .5)"]);
const place = () => (some(0.3) ? "" : some(0.5) ? ` calc(${sum("%", 0)})` : ` ${number("%")}`);
const part = () => {
  const words = [];
  if (some(0.8)) words.push(pick(["opacity", "all", "width", "infinite", "none", "stroke", "-webkit-transform"]));
  if (some(0.9)) words.push(pick(["1s", ".5s", "200ms"]));
  if (some(0.5)) words.push(pick(["ease", "linear", "ease-in-out", "step-end", "cubic-bezier(.6, .6, 0, 1)", "steps(3, end)"]));
  if (some(0.3)) words.push(pick(["2s", "-1s"]));
  if (some(0.25)) words.push(pick(["infinite", "alternate", "allow-discrete", "normal", "color", "Infinite", "both"]));
  return words.sort(() => next() - 0.5).join(" ") || "all";
};
for (let n = 0; n < Number(process.argv[3] ?? 1500); n++) {
  if (n % 3 === 0) cases.push(["width", `calc(${sum("px", 0)})`]);
  else if (n % 3 === 1) cases.push(["transition", some(0.3) ? `${part()}, ${part()}` : part()]);
  else {
    const stops = Array.from({ length: 2 + Math.floor(next() * 2) }, () => `${color()}${some(0.15) ? `${space()}/${space()}${number("%")}` : ""}${place()}`).join(", ");
    cases.push(["background-image", `${pick(["linear-gradient(", "linear-gradient(to left, ", "radial-gradient(", "repeating-linear-gradient(45deg, ", "conic-gradient(from 5deg, "])}${stops})`]);
  }
}

const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!DOCTYPE html><style></style><p style=\"width: 50px\"><b></b></p>");
const words = await page.evaluate(([list, before]) => {
  const sheet = document.querySelector("style");
  const box = document.querySelector("b");
  // Without a paused transition, a change of the width would take time.
  const read = (css, name) => { sheet.textContent = `b { display: block } ${css}`; return getComputedStyle(box).getPropertyValue(name); };
  return list.map(([name, value]) => {
    const old = `${name}: ${before[name]}`;
    const initial = read("", name);
    const earlier = read(`b { ${old} }`, name);
    const plain = read(`b { ${old}; ${name}: ${value} }`, name) === earlier ? "earlier" : "read";
    const filled = read(`b { --e: ; ${old}; ${name}: ${value} var(--e) }`, name) === initial ? "initial" : "read";
    sheet.textContent = `@keyframes k { from { ${old}; ${name}: ${value} } }`;
    const text = document.styleSheets[0].cssRules[0].cssRules[0].style.getPropertyValue(name);
    sheet.textContent = `@keyframes k { from { ${old} } }`;
    const frame = text === document.styleSheets[0].cssRules[0].cssRules[0].style.getPropertyValue(name) ? "earlier" : "read";
    return [plain, filled, frame, CSS.supports(name, value) ? "yes" : "no"].join("\t");
  });
}, [cases, EARLIER]);
for (let i = 0; i < cases.length; i++) console.log([...cases[i], words[i]].join("\t"));
await browser.close();
