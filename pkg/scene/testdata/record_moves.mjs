// Records what Chromium computes for animations of style sheets, for animation_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_moves.mjs > pkg/scene/testdata/moves.jsonl
//
// Each line has a style sheet, the style of an element of 200 x 100 px, a property, times in ms, and the computed value of
// the property at each of these times after the start. The times are set for each animation. Computed values of
// `transform` are matrices, for the size of the element.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const TIMES = [0, 100, 250, 333.3333333333333, 500, 999, 1000, 1100, 1250, 1500, 1999, 2000, 2250, 2600, 3000, 5000];
const cases = [];
const add = (css, style, property, times = TIMES) => cases.push({ css, style, property, times });

// Where an animation is.
const fade = "@keyframes a { from { opacity: 0 } to { opacity: 1 } }";
for (const count of ["", " 0", " 0.5", " 1.5", " 2", " 2.25", " infinite"]) for (const turn of ["", " reverse", " alternate", " alternate-reverse"]) for (const fill of ["", " forwards", " backwards", " both"]) for (const delay of [" 0s", " 0.25s", " -0.5s"]) add(fade, `animation: a 1s linear${delay}${count}${turn}${fill}`, "opacity");
for (const time of ["0s", "0s 1s", "0s -1s"]) for (const fill of ["none", "forwards", "backwards", "both"]) for (const turn of ["normal", "reverse"]) for (const count of ["1", "2", "infinite", "0"]) add(fade, `animation: a ${time} ${fill} ${turn} ${count}`, "opacity", [0, 500, 1000, 1500]);

// Easing functions, for the whole animation, for single keyframes, and for one that is missing.
const easings = ["ease", "linear", "ease-in", "ease-out", "ease-in-out", "step-start", "step-end", "steps(1)", "steps(4)", "steps(4, start)", "steps(4, jump-start)", "steps(4, jump-end)", "steps(4, jump-both)", "steps(4, jump-none)", "steps(3, end)", "cubic-bezier(0.68, -0.55, 0.27, 1.55)", "cubic-bezier(0, 1, 1, 0)", "cubic-bezier(1, 0, 0, 1)", "cubic-bezier(0.16, 1, 0.3, 1)", "linear(0, 1)", "linear(0, 0.25, 1)", "linear(0, 0.5 20%, 0.6, 1)", "linear(0 20%, 1 80%)", "linear(0, 0.5 30% 60%, 1)", "linear(0, 1.2, 0.9 40%, 0.3 20%, 1)", "linear(20% 0, 1)"];
const slide = "@keyframes a { from { left: 0px } to { left: 100px } }";
for (const easing of easings) {
  add(slide, `position: absolute; animation: a 2s ${easing}`, "left");
  add(slide, `position: absolute; animation: a 1s ${easing} infinite alternate`, "left");
  add(`@keyframes a { from { left: 0px; animation-timing-function: ${easing} } 50% { left: 100px } to { left: 30px } }`, "position: absolute; animation: a 2s linear", "left");
}
for (const css of [
  "from { left: 0px } 25% { left: 100px } 60% { left: 20px } to { left: 40px }", "to { left: 100px }", "from { left: 100px }", "50% { left: 100px }", "20%, 80% { left: 100px } 50% { left: 0px }",
  "from { left: 0px } 50% { top: 5px } to { left: 100px }", "50% { left: 10px } 50% { left: 90px }", "0% { left: 10px } 0% { left: 90px }", "100% { left: 10px } 100% { left: 90px }", "50% { left: 10px; left: 90px }",
  "0% { left: 10px; animation-timing-function: step-end } 0% { left: 20px } to { left: 90px }", "from { animation-timing-function: step-end } to { left: 90px }", "", "from { left: 0px !important } to { left: 90px }",
]) add(`@keyframes a { ${css} }`, "position: absolute; left: 7px; animation: a 2s", "left");
// Several animations of the same property, and what counts more than they do.
add(`${slide} @keyframes b { from { left: 50px } }`, "position: absolute; animation: a 2s, b 1s", "left");
add(`${slide} @keyframes b { from { left: 50px } }`, "position: absolute; animation: b 1s, a 2s 0.5s", "left");
add(`${slide} @keyframes b { from { left: 50px } }`, "position: absolute; animation-name: a, b; animation-duration: 2s; animation-delay: 0s, 0.25s; animation-iteration-count: 1, infinite", "left");
add(`${slide} div { left: 5px !important }`, "position: absolute; animation: a 2s", "left");
add(`${slide} div { left: 5px }`, "position: absolute; left: 9px; animation: a 2s 1s", "left");
// Values with `var()`, `em` and keywords.
add("@keyframes a { from { left: var(--from) } to { left: calc(var(--to, 3px) * 2) } }", "--from: 10px; position: absolute; animation: a var(--time, 2s) linear", "left");
add("@keyframes a { to { left: var(--none) } }", "position: absolute; left: 10px; animation: a 2s linear", "left");
// Without the variable the property counts as not set: some take the value of the parent then, and others start anew.
for (const property of ["color", "letter-spacing", "opacity", "width"]) {
  const value = { color: "#f00", opacity: "0.5" }[property] ?? "5px";
  add(`@keyframes a { from { ${property}: var(--none) } to { ${property}: ${value} } }`, `${property}: ${value}; animation: a 2s linear`, property);
  add(`div { ${property}: ${value} } div { ${property}: var(--none) }`, "", property, [0]);
}
add("div { opacity: 0.5; opacity: calc(var(--none) * 2) }", "", "opacity", [0]);
// What sums of numbers and angles give.
for (const [property, sums] of Object.entries({
  "z-index": ["1.5", "-1.5", "-0.5", "0.49", "2.5", "10 * -1", "5 / 2", "7 / 3 - 1"],
  opacity: ["1 / 3", "50% / 2", "20% + 15%", "0.2 - 0.7", "3 * 0.5", "(1 - 0.25) * 0.5"],
  "flex-grow": ["1 / 3", "2 - 5", "2 * 1.5"], "flex-shrink": ["1 / 3", "2 - 5", "2 * 1.5"],
})) for (const sum of sums) add(`div { ${property}: calc(${sum}) }`, "", property, [0]);
for (const sum of ["45deg * 3", "0.25turn + 10deg", "-1 * 30deg", "(360deg / 7) * 2", "1rad - 20grad", "2 * (10deg + 5deg) / 4", "1turn / 3"]) for (const name of ["rotate", "skewX", "skewY"]) add(`div { transform: ${name}(calc(${sum})) }`, "", "transform", [0]);
for (const list of ["scale(calc(1 / 3), calc(50% + 10%))", "scale(max(0.5, 2), min(1, 3))", "rotate(calc(var(--angle) * 1deg)) translateY(calc(var(--angle) * 1px)) rotate(calc(var(--angle) * -1deg))", "matrix(calc(1 / 2), 0, 0, 1, calc(2 * 3), 0)"]) add(`div { --angle: 35; transform: ${list} }`, "", "transform", [0]);
add("@keyframes a { from { transform: rotate(calc(var(--angle) * 1deg)) translateY(20px) rotate(calc(var(--angle) * -1deg)) } to { transform: rotate(calc(var(--angle) * 1deg + 360deg)) translateY(20px) rotate(calc((var(--angle) * -1deg) - 360deg)) } }", "--angle: 35; animation: a 2s linear", "transform");
add("@keyframes a { from { left: 1em } to { left: 10vw } }", "position: absolute; font-size: 20px; animation: a 2s linear", "left");
add("@keyframes a { from { left: initial } to { left: 10px } }", "position: absolute; left: 4px; animation: a 2s linear", "right");
add(slide, "position: absolute; animation: a calc(20 * 0.1s) linear", "left");
add(slide, "position: absolute; animation: a calc(3s - 1s) linear calc(-1 * 250ms)", "left");

// What is between two values.
const short = [0, 250, 500, 777, 1000, 1500, 1900];
const pairs = {
  opacity: ["0", "1", "0.3", "50%"], left: ["0px", "10px", "50%", "calc(20% + 5px)", "auto", "-30px"], width: ["0px", "10px", "50%", "calc(20% + 5px)", "auto"], "max-width": ["none", "10px", "50%"], "min-height": ["0px", "30px", "auto"], "margin-left": ["0px", "10.5px", "-5px", "10%"], "padding-top": ["0px", "10.5px", "10%"],
  color: ["#f00", "#00f8", "transparent", "rgb(10 20 30 / 0.3)", "hsl(120 50% 50%)", "white"], "background-color": ["#f00", "#00f8", "transparent", "rgb(10 20 30 / 0.3)", "currentcolor", "white"], "border-top-color": ["#f00", "#00f8", "currentcolor"], "border-top-width": ["0px", "1px", "4.7px", "10px"],
  "border-top-left-radius": ["0px", "10px", "50%", "10px 20px"], "font-weight": ["400", "700", "900"], "letter-spacing": ["normal", "2px", "-1px", "5%", "calc(1px - 5%)"], "line-height": ["1", "2", "20px", "normal"], "z-index": ["0", "5", "-3", "auto"], "flex-grow": ["0", "1", "3"], "flex-shrink": ["0", "1"], "row-gap": ["normal", "5px", "10%"],
  transform: ["none", "translateX(50px)", "translate(-100%, 20px)", "translateX(calc(-50% - 10px))", "translateY(10%)", "scale(2)", "scale(1, 0.5)", "scaleX(0)", "rotate(90deg)", "rotate(-1turn)", "translate(10px) rotate(30deg)", "translate(-50%, -50%) scale(0.9)", "skewX(20deg)", "matrix(1, 0, 0, 1, 10, 20)"],
  "transform-origin": ["center", "0px 0px", "100% 20px"], "box-shadow": ["none", "0 0 10px #f00", "5px 6px 7px 8px #00f8", "0 0 0 2px #0f0, 1px 1px 3px #000", "0 0 4px currentcolor"], "text-align": ["left", "right"], "flex-direction": ["row", "column"], overflow: ["visible", "hidden"],
  "background-image": ["none", "linear-gradient(#f00, #00f)"],
  "aspect-ratio": ["auto", "1", "16 / 9", "0.4", "3 / 2"],
  "-webkit-text-stroke-color": ["#f00", "#00f8", "currentcolor", "transparent"], "-webkit-text-stroke-width": ["0px", "2.5px", "thick", "0.1em"],
  "-webkit-text-fill-color": ["#f00", "#00f8", "currentcolor"], "background-clip": ["border-box", "text"],
  "background-position": ["0% 0%", "10px 20px", "right", "calc(-100% - 30px) 0", "200% -5px"], "background-size": ["auto", "20px", "20px 10%", "auto 10%", "50% auto", "calc(10% + 5px) 0px", "cover"], "background-repeat": ["repeat", "no-repeat"],
};
for (const [property, values] of Object.entries(pairs)) for (const a of values) for (const b of values) {
  if (a === b) continue;
  const rest = `position: absolute; border-top: 3px solid #123456; color: #336699`;
  add(`@keyframes a { from { ${property}: ${a} } to { ${property}: ${b} } }`, `${rest}; animation: a 2s linear`, property, short);
  if (values.indexOf(a) < 2) add(`@keyframes a { to { ${property}: ${b} } }`, `${rest}; ${property}: ${a}; animation: a 2s cubic-bezier(0.5, -1, 0.5, 2)`, property, short);
}
// The text colour is part of other values.
for (const property of ["-webkit-text-stroke-color: currentcolor", "-webkit-text-fill-color: currentcolor", "-webkit-text-fill-color: #0f0", "background-color: currentcolor", "border-top: 2px solid", "box-shadow: 0 0 4px"]) add("@keyframes a { from { color: #f00 } to { color: #00f } }", `${property}; animation: a 2s linear`, property.split(":")[0] === "border-top" ? "border-top-color" : property.split(":")[0], short);

const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><style>div { box-sizing: border-box; width: 200px; height: 100px }</style><style id=own></style><body style=\"margin: 0\"></body>");
const lines = await page.evaluate((cases) => cases.map(({ css, style, property, times }) => {
  document.querySelector("#own").textContent = css;
  const e = document.createElement("div");
  e.style.cssText = style;
  document.body.append(e);
  const all = e.getAnimations();
  for (const a of all) a.pause();
  const values = times.map((time) => {
    for (const a of all) a.currentTime = time;
    // The other way gives lengths of the box instead of `50%` for some properties.
    return property === "transform" ? getComputedStyle(e).transform : String(e.computedStyleMap().get(property));
  });
  e.remove();
  return JSON.stringify({ css, style, property, times, values });
}), cases);
await browser.close();
console.log(lines.join("\n"));
