// One element that both React and the project's own code write to: the steps, and what the element should show after them.
//
// These expectations were written before anything was recorded. record.mjs runs the steps in Chrome with react-dom, and compares the real
// element with a new one that has only what is expected here. So a style is right if every computed style is the same, whatever the order.
// REFUSED is where Blood Video cannot say what a browser shows, so it reports an error. What Chrome shows there is only recorded.
export const REFUSED = "refused";

const render = (props) => ["render", props];
const assign = (name, value) => ["assign", name, value];
const setProperty = (name, value) => ["setProperty", name, value];
const removeProperty = (name) => ["removeProperty", name];
const setAttribute = (name, value) => ["setAttribute", name, value];
const removeAttribute = (name) => ["removeAttribute", name];
const text = (value) => ["text", value];
const styled = (style, more = {}) => render({ style, ...more });

/** After a step: the style as CSS text, all other attributes, and the text. What is not named is as it was after the step before. */
export const CASES = [
  // ---- A write stays until the same name is written again.
  { name: "a write stays when React renders the same", steps: [[styled({ opacity: 1 }), { style: "opacity: 1" }], [assign("opacity", "0.5"), { style: "opacity: 0.5" }], [styled({ opacity: 1 }), {}]] },
  { name: "a write stays when React changes another style", steps: [[styled({ opacity: 1, color: "red" }), { style: "opacity: 1; color: red" }], [assign("opacity", "0.5"), { style: "color: red; opacity: 0.5" }], [styled({ opacity: 1, color: "blue" }), { style: "color: blue; opacity: 0.5" }]] },
  { name: "React wins when it changes the same style", steps: [[styled({ opacity: 1 }), { style: "opacity: 1" }], [assign("opacity", "0.5"), { style: "opacity: 0.5" }], [styled({ opacity: 0.8 }), { style: "opacity: 0.8" }], [styled({ opacity: 0.8 }), {}]] },
  { name: "React writes the value that the project has written", steps: [[styled({ opacity: 1 }), { style: "opacity: 1" }], [assign("opacity", "0.5"), { style: "opacity: 0.5" }], [styled({ opacity: 0.5 }), {}], [styled({ opacity: 1 }), { style: "opacity: 1" }]] },
  { name: "another value with the same text counts as a change for React", steps: [[styled({ opacity: 1 }), { style: "opacity: 1" }], [assign("opacity", "0.5"), { style: "opacity: 0.5" }], [styled({ opacity: "1" }), { style: "opacity: 1" }]] },
  { name: "a new style that React never had stays", steps: [[styled({}), { style: "" }], [assign("transform", "translateX(10px)"), { style: "transform: translateX(10px)" }], [styled({ color: "red" }), { style: "transform: translateX(10px); color: red" }], [render({}), { style: "transform: translateX(10px)" }]] },
  { name: "React takes away a style that the project has written", steps: [[styled({ opacity: 1, color: "red" }), { style: "opacity: 1; color: red" }], [assign("opacity", "0.5"), { style: "color: red; opacity: 0.5" }], [styled({ color: "red" }), { style: "color: red" }], [styled({ color: "red", opacity: 1 }), { style: "color: red; opacity: 1" }]] },
  { name: "React has no style any more", steps: [[styled({ opacity: 1 }), { style: "opacity: 1" }], [assign("opacity", "0.5"), { style: "opacity: 0.5" }], [render({}), { style: "" }]] },

  // ---- Taking away.
  { name: "an empty text takes the style away", steps: [[styled({ opacity: 0.4 }), { style: "opacity: 0.4" }], [assign("opacity", ""), { style: "" }], [styled({ opacity: 0.4 }), {}], [styled({ opacity: 0.3 }), { style: "opacity: 0.3" }]] },
  { name: "null takes the style away", steps: [[styled({ opacity: 0.4 }), { style: "opacity: 0.4" }], [assign("opacity", null), { style: "" }]] },
  { name: "setProperty() with an empty text or null takes the style away", steps: [[styled({ opacity: 0.4, color: "red", "--a": 1 }), { style: "opacity: 0.4; color: red; --a: 1" }], [setProperty("opacity", ""), { style: "color: red; --a: 1" }], [setProperty("color", null), { style: "--a: 1" }], [setProperty("--a", ""), { style: "" }], [setProperty("width", ""), {}]] },
  { name: "taking away what is not there", steps: [[styled({ color: "red" }), { style: "color: red" }], [assign("transform", ""), {}], [assign("opacity", null), {}], [removeProperty("--a"), {}]] },
  { name: "undefined is no value, so the style stays", steps: [[styled({ opacity: 0.4, width: 20, transform: "scale(2)" }), { style: "opacity: 0.4; width: 20px; transform: scale(2)" }], [assign("opacity", undefined), {}], [assign("width", undefined), {}], [assign("transform", undefined), {}], [setProperty("opacity", undefined), {}]] },
  { name: "clearing the parts of a margin that the project has set one by one", steps: [[styled({}), { style: "" }], [assign("marginTop", "5px"), { style: "margin-top: 5px" }], [assign("marginLeft", "6px"), { style: "margin-top: 5px; margin-left: 6px" }], [assign("marginTop", ""), { style: "margin-left: 6px" }], [assign("margin", ""), { style: "" }]] },
  { name: "removeProperty()", steps: [[styled({ backgroundColor: "red", width: 10 }), { style: "background-color: red; width: 10px" }], [removeProperty("background-color"), { style: "width: 10px" }], [removeProperty("height"), {}]] },
  { name: "removeProperty() does not know camel case", steps: [[styled({ backgroundColor: "red" }), { style: "background-color: red" }], [removeProperty("backgroundColor"), {}]] },

  // ---- Names.
  { name: "setProperty() with a custom property", steps: [[styled({ "--a": 1 }), { style: "--a: 1" }], [setProperty("--a", "2"), { style: "--a: 2" }], [setProperty("--B", " x "), { style: "--a: 2; --B: x" }], [removeProperty("--a"), { style: "--B: x" }]] },
  { name: "setProperty() with a hyphen, and in capital letters", steps: [[styled({}), { style: "" }], [setProperty("background-color", "red"), { style: "background-color: red" }], [setProperty("COLOR", "blue"), { style: "background-color: red; color: blue" }]] },
  { name: "setProperty() does not know camel case", steps: [[styled({}), { style: "" }], [setProperty("backgroundColor", "red"), {}]] },
  { name: "a custom property cannot be assigned", steps: [[styled({}), { style: "" }], [assign("--a", "1"), {}]] },
  { name: "names with a hyphen, float and cssFloat can be assigned", steps: [[styled({}), { style: "" }], [assign("background-color", "red"), { style: "background-color: red" }], [assign("cssFloat", "left"), { style: "background-color: red; float: left" }], [assign("float", "right"), { style: "background-color: red; float: right" }]] },
  { name: "the prefix webkit in both spellings", steps: [[styled({}), { style: "" }], [assign("webkitLineClamp", "2"), { style: "-webkit-line-clamp: 2" }], [assign("WebkitLineClamp", "3"), { style: "-webkit-line-clamp: 3" }]] },

  // ---- Numbers.
  { name: "a number has no unit", steps: [[styled({ width: 20 }), { style: "width: 20px" }], [assign("width", 5), {}], [assign("width", 0), { style: "width: 0" }], [assign("opacity", 0.5), { style: "width: 0; opacity: 0.5" }]] },
  { name: "a number as text has no unit either", steps: [[styled({ width: 20 }), { style: "width: 20px" }], [assign("width", "5"), {}], [setProperty("width", "7"), {}], [assign("width", "7px"), { style: "width: 7px" }]] },
  { name: "properties where a number is enough", steps: [[styled({}), { style: "" }], [assign("lineHeight", 2), { style: "line-height: 2" }], [assign("zIndex", 3), { style: "line-height: 2; z-index: 3" }], [assign("flexGrow", 1), { style: "line-height: 2; z-index: 3; flex-grow: 1" }]] },
  { name: "NaN is ignored", steps: [[styled({ opacity: 0.4 }), { style: "opacity: 0.4" }], [assign("opacity", NaN), REFUSED]] },
  { name: "a word that is no value is ignored by a browser", steps: [[styled({ width: 20 }), { style: "width: 20px" }], [assign("width", "wide"), REFUSED]] },
  // react-dom takes away every sign that JavaScript calls white space, before a browser sees the text. A name of the project's own is given as it is.
  { name: "a space that is none in CSS, around a style of React", steps: [[styled({ width: "\u00a05px\u2003" }), { style: "width: 5px" }], [styled({ width: "\u00a07px" }), { style: "width: 7px" }]] },
  { name: "a space that is none in CSS, written by the project", steps: [[styled({ width: 20 }), { style: "width: 20px" }], [setProperty("--a", " \u00a0x "), { style: "width: 20px; --a: \u00a0x" }]] },
  { name: "a space that is none in CSS, in a name of its own", steps: [[styled({ "--a": "\u00a0x " }), { style: "--a: \u00a0x" }]] },
  { name: "important in setProperty()", steps: [[styled({ color: "red" }), { style: "color: red" }], [["setProperty", "color", "blue", "important"], REFUSED]] },

  // ---- Short and long forms. The last write goes last.
  { name: "a short form written over a long form of React", steps: [[styled({ marginTop: 5, color: "red" }), { style: "margin-top: 5px; color: red" }], [assign("margin", "10px"), { style: "margin-top: 5px; color: red; margin: 10px" }], [styled({ marginTop: 5, color: "red" }), {}], [styled({ marginTop: 7, color: "red" }), { style: "color: red; margin: 10px; margin-top: 7px" }], [assign("margin", "1px"), { style: "color: red; margin-top: 7px; margin: 1px" }]] },
  { name: "a long form written over a short form of React", steps: [[styled({ margin: 10 }), { style: "margin: 10px" }], [assign("marginTop", "5px"), { style: "margin: 10px; margin-top: 5px" }], [styled({ margin: 20 }), { style: "margin: 20px" }]] },
  { name: "the same with a background", steps: [[styled({ backgroundColor: "red" }), { style: "background-color: red" }], [assign("background", "blue"), { style: "background-color: red; background: blue" }], [styled({ backgroundColor: "green" }), { style: "background: blue; background-color: green" }], [assign("background", "none"), { style: "background-color: green; background: none" }]] },
  { name: "the same with a border, whose forms cross each other", steps: [[styled({ borderTop: "4px solid red" }), { style: "border-top: 4px solid red" }], [assign("borderColor", "blue"), { style: "border-top: 4px solid red; border-color: blue" }], [styled({ borderTop: "2px solid green" }), { style: "border-color: blue; border-top: 2px solid green" }], [assign("borderWidth", "8px"), { style: "border-color: blue; border-top: 2px solid green; border-width: 8px" }]] },
  { name: "the same with inset, font and gap", steps: [[styled({ top: 1, lineHeight: 3, rowGap: 4 }), { style: "top: 1px; line-height: 3; row-gap: 4px" }], [assign("inset", "9px"), { style: "top: 1px; line-height: 3; row-gap: 4px; inset: 9px" }], [assign("font", "20px serif"), { style: "top: 1px; line-height: 3; row-gap: 4px; inset: 9px; font: 20px serif" }], [assign("gap", "6px"), { style: "top: 1px; line-height: 3; row-gap: 4px; inset: 9px; font: 20px serif; gap: 6px" }], [styled({ top: 2, lineHeight: 3, rowGap: 4 }), { style: "inset: 9px; font: 20px serif; gap: 6px; top: 2px" }]] },
  { name: "removing a short form takes its parts along", steps: [[styled({ margin: 10 }), { style: "margin: 10px" }], [assign("marginTop", "5px"), { style: "margin: 10px; margin-top: 5px" }], [removeProperty("margin"), { style: "" }]] },
  { name: "React takes a short form away, with a part that the project has written", steps: [[styled({ margin: 10 }), { style: "margin: 10px" }], [assign("marginTop", "5px"), { style: "margin: 10px; margin-top: 5px" }], [styled({}), { style: "" }]] },
  { name: "removing a part of a short form", steps: [[styled({ margin: 10 }), { style: "margin: 10px" }], [removeProperty("margin-top"), REFUSED]] },
  { name: "React takes away a part of a short form that the project has written", steps: [[styled({ marginTop: 5 }), { style: "margin-top: 5px" }], [assign("margin", "10px"), { style: "margin-top: 5px; margin: 10px" }], [styled({}), REFUSED]] },
  { name: "names that begin alike but are no parts", steps: [[styled({ flex: "1 1 0px", flexDirection: "column" }), { style: "flex: 1 1 0px; flex-direction: column" }], [removeProperty("flex-direction"), { style: "flex: 1 1 0px" }]] },

  // ---- Attributes.
  { name: "attributes", steps: [[render({ id: "a", title: "t" }), { attributes: { id: "a", title: "t" } }], [setAttribute("title", "u"), { attributes: { id: "a", title: "u" } }], [render({ id: "a", title: "t" }), {}], [setAttribute("data-n", 5), { attributes: { id: "a", title: "u", "data-n": "5" } }], [render({ id: "b", title: "t" }), { attributes: { id: "b", title: "u", "data-n": "5" } }], [removeAttribute("id"), { attributes: { title: "u", "data-n": "5" } }], [render({ id: "b" }), { attributes: { "data-n": "5" } }]] },
  { name: "null and true become text in setAttribute()", steps: [[render({}), { attributes: {} }], [setAttribute("data-a", null), { attributes: { "data-a": "null" } }], [setAttribute("data-b", true), { attributes: { "data-a": "null", "data-b": "true" } }]] },
  { name: "names of attributes are written small in HTML", steps: [[render({}), { attributes: {} }], [setAttribute("DATA-Big", "1"), { attributes: { "data-big": "1" } }], [removeAttribute("Data-BIG"), { attributes: {} }]] },
  { name: "the class", steps: [[render({ className: "a" }), { attributes: { class: "a" } }], [setAttribute("class", "a b"), { attributes: { class: "a b" } }], [render({ className: "a" }), {}], [render({ className: "c" }), { attributes: { class: "c" } }], [setAttribute("class", "d"), { attributes: { class: "d" } }], [removeAttribute("class"), { attributes: {} }]] },
  { name: "the attribute style", steps: [[styled({ color: "red" }), { style: "color: red" }], [setAttribute("style", "color: blue"), { style: "color: blue" }]] },
  { name: "names keep their letters in SVG", tag: "svg", steps: [[render({ viewBox: "0 0 10 10" }), { attributes: { viewBox: "0 0 10 10" } }], [setAttribute("viewBox", "0 0 20 20"), { attributes: { viewBox: "0 0 20 20" } }], [setAttribute("viewbox", "1"), { attributes: { viewBox: "0 0 20 20", viewbox: "1" } }]] },
  { name: "an attribute of SVG that JSX writes in camel case", tag: "svg", steps: [[render({ strokeWidth: 2 }), { attributes: { "stroke-width": "2" } }], [setAttribute("stroke-width", 4), { attributes: { "stroke-width": "4" } }], [render({ strokeWidth: 2 }), {}], [render({ strokeWidth: 3 }), { attributes: { "stroke-width": "3" } }]] },

  // ---- Text.
  { name: "text stays when React renders the same", steps: [[render({ children: "0" }), { text: "0" }], [text("5"), { text: "5" }], [render({ children: "0" }), {}], [render({ children: "1" }), { text: "1" }]] },
  { name: "text in an element that is empty for React", steps: [[render({}), { text: "" }], [text(12), { text: "12" }], [render({ title: "x" }), { attributes: { title: "x" } }], [text(null), { text: "" }]] },
  { name: "undefined and an empty text take the text away", steps: [[render({ children: "a" }), { text: "a" }], [text(undefined), { text: "" }], [render({ children: "a" }), {}], [text("b"), { text: "b" }], [text(""), { text: "" }], [render({ children: "c" }), { text: "c" }]] },
  { name: "React writes text into an element that was empty", steps: [[render({}), { text: "" }], [text("a"), { text: "a" }], [render({ children: "b" }), { text: "b" }], [render({}), { text: "" }]] },
  { name: "text in an element with two texts of React", steps: [[render({ children: ["a", "b"] }), { text: "ab" }], [text("c"), { text: "c" }], [render({ children: ["a", "d"] }), {}]] },
  { name: "text in an element with an element of React", steps: [[render({ children: { tag: "b", children: "x" } }), { text: "x" }], [text("c"), { text: "c" }], [render({ children: { tag: "b", children: "y" } }), {}]] },
  { name: "React adds an element where the project has written text", steps: [[render({}), { text: "" }], [text("c"), { text: "c" }], [render({ children: { tag: "b", children: "y" } }), REFUSED]] },
  { name: "React takes away an element that the text has replaced", steps: [[render({ children: { tag: "b", children: "x" } }), { text: "x" }], [text("c"), { text: "c" }], [render({}), REFUSED]] },
];

// ---- Reading a style back: [name, text that is written, text that is expected back]. Also written before the recording.
// Expected for every number: rounded to six digits that count, without zeros at the end. Below 0.0001 and from 1000000 on it is written with
// an exponent of at least two digits. CSSOM asks for six decimals and no exponent (https://drafts.csswg.org/cssom/#serialize-a-css-component-value),
// so the recording decides.
// The first recording showed that a length in px loses what is after its seventh decimal, unless it is written with an exponent. NEAR has the
// cases for that, written before the second recording. ONE_OF_TWO is exactly between two numbers: Chrome does not round it the same way everywhere.
const NUMBERS_READ = [
  ["0.1", "0.1"], ["0.50", "0.5"], ["+3", "3"], [".25", "0.25"], ["0.1234567", "0.123457"], ["-27.9544854783533", "-27.9545"], ["99.99999999", "100"], ["148.33333333333331", "148.333"],
  ["1234.5678", "1234.57"], ["12345.678", "12345.7"], ["123456.78", "123457"], ["999999", "999999"], ["999999.4", "999999"], ["999999.6", "1e+06"], ["1000000", "1e+06"], ["1234567", "1.23457e+06"],
  ["0.001", "0.001"], ["0.0001", "0.0001"], ["0.00012345678", "0.000123457"], ["0.00009999999", "0.0001"], ["0.00005", "5e-05"], ["-0.0000123456789", "-1.23457e-05"], ["1.5e-7", "1.5e-07"], ["2e2", "200"],
  ["1e-12", "1e-12"], ["0", "0"], ["-0", "0"], ["2.0000005", "2"], ["1.0000050000001", "1.00001"],
];
const LOSSY = { "0.00012345678": "0.0001234", "0.00009999999": "9.99e-05", "-0.0000123456789": "-1.23e-05" };
const inPixels = ([text, back]) => [text, LOSSY[text] ?? back];
/** The text, what comes back of it in px, and what in every other unit. */
const NEAR = [
  ["0.01234567", "0.0123456", "0.0123457"], ["-0.05678999", "-0.0567899", "-0.05679"], ["0.00345678912", "0.0034567", "0.00345679"], ["0.123456789", "0.123457", "0.123457"], ["0.000000123456", "1e-07", "1.23456e-07"],
  ["0.00000001", "0", "1e-08"], ["-0.00000001", "0", "-1e-08"], ["1.23456789e-2", "0.0123457", "0.0123457"], ["3.4567891e-5", "3.45679e-05", "3.45679e-05"], ["0.0999999999", "0.0999999", "0.1"],
  ["0.01234567e0", "0.0123457", "0.0123457"], ["0.000000012345e3", "1.2345e-05", "1.2345e-05"], // Expected before the fourth recording: with an exponent nothing is dropped.
];
export const ONE_OF_TWO = [["opacity", "0.1234565"], ["left", "0.1234565px"], ["transform", "rotate(0.1234565deg)"], ["transform", "translateX(0.1234565px)"], ["left", "100000.5px"], ["opacity", "100000.5"]];
// The second recording and a probe showed that it is not only px. A transform loses decimals if every function in it is one of CUT, and keeps them
// if one of the others is beside them. These pairs were written before the third recording.
const [LONG, SHORT, KEPT] = ["0.04567899", "0.0456789", "0.045679"];
const CUT = { translateX: "px", translateY: "px", translateZ: "px", translate: "px, px", translate3d: "px, px, px", rotate: "deg", rotateZ: "deg", scale3d: ", , " };
const KEEPS = { translate: "px", rotateX: "deg", rotateY: "deg", skewX: "deg", scale: "", scaleX: "", translateX: "%", translateY: "em" };
const call = ([name, units], number) => `${name}(${units.split(", ").map((unit) => number + unit).join(", ")})`;
const together = (list, back) => list.map((functions) => ["transform", functions.map((one) => call(one, LONG)).join(" "), functions.map((one) => call(one, back)).join(" ")]);
const [cut, keeps] = [Object.entries(CUT), Object.entries(KEEPS)];
export const READS = [
  ...together([...cut.map((one) => [one]), ...cut.flatMap((one) => cut.map((other) => [one, other])), cut], SHORT),
  ...together([...keeps.map((one) => [one]), ...cut.flatMap((one) => keeps.flatMap((other) => [[one, other], [other, one]])), [...cut, keeps[3]]], KEPT),
  ...NEAR.flatMap(([text, back]) => [["left", `${text}px`, `${back}px`], ["transform", `translateX(${text}px)`, `translateX(${back}px)`], ["transform", `translate3d(${text}px, 1px, ${text}px)`, `translate3d(${back}px, 1px, ${back}px)`]]),
  ...NEAR.flatMap(([text, back, kept]) => [["left", `${text}%`, `${back}%`], ["gap", `${text.replace(/^-/, "")}px`, `${kept.replace(/^-/, "")}px`]]),
  ...NEAR.flatMap(([text, , back]) => [["top", `${text}em`, `${back}em`], ["top", `${text}rem`, `${back}rem`], ["top", `${text}vw`, `${back}vw`], ["top", `${text}vh`, `${back}vh`]]),
  ...NEAR.map(([text, back]) => ["transform", `rotate(${text}deg)`, `rotate(${back}deg)`]),
  ...NEAR.flatMap(([text, , back]) => [["opacity", text, back], ["transform", `translateY(${text}%)`, `translateY(${back}%)`], ["transform", `scale(${text})`, `scale(${back})`]]),
  ...NUMBERS_READ.map(([text, back]) => ["opacity", text, back]),
  ...NUMBERS_READ.map(inPixels).map(([text, back]) => ["left", `${text}px`, `${back}px`]),
  ...NUMBERS_READ.map(inPixels).map(([text, back]) => ["transform", `translateX(${text}px)`, `translateX(${back}px)`]),
  ...NUMBERS_READ.map(([text, back]) => ["transform", `rotate(${text}deg) scale(${text})`, `rotate(${back}deg) scale(${back})`]),
  ["transform", "translateX(0)", "translateX(0px)"],
  ["transform", "translate(1.23456789px, 0)", "translate(1.23457px, 0px)"],
  ["transform", "translate3d(0, 10.00000001%, 0)", "translate3d(0px, 10%, 0px)"],
  ["transform", "rotate(0)", "rotate(0deg)"],
  ["transform", "translateX(10px)  rotate(5deg)", "translateX(10px) rotate(5deg)"],
  ["transform", "translate(1px,2px)", "translate(1px, 2px)"],
  ["transform", "scale(0.5,0.25)", "scale(0.5, 0.25)"],
  ["transform", "scale(2, 2)", "scale(2, 2)"],
  ["transform", "translate(5px, 0px)", "translate(5px, 0px)"],
  ["transform", "none", "none"],
  // A 0 without a unit is an angle too, so rotate(0) was expected to be one of CUT. The fifth recording showed that it is only one in front,
  // and that behind a length nothing is dropped.
  ...["rotate", "rotateZ"].flatMap((turn) => [["transform", `${turn}(0) translateX(${LONG}px)`, `${turn}(0deg) translateX(${SHORT}px)`], ["transform", `translateX(${LONG}px) ${turn}(0)`, `translateX(${KEPT}px) ${turn}(0deg)`]]),
  ["transform", `skewX(0) translateX(${LONG}px)`, `skewX(0deg) translateX(${KEPT}px)`],
  // Is a length of 0 without a unit like that too? Expected before the sixth recording: no, it is as 0px.
  ...[["translateX(0)", "translateX(0px)"], ["translate(0, 0)", "translate(0px, 0px)"], ["translate3d(0, 0, 0)", "translate3d(0px, 0px, 0px)"]].flatMap(([zero, back]) => [
    ["transform", `${zero} translateY(${LONG}px)`, `${back} translateY(${SHORT}px)`], ["transform", `translateY(${LONG}px) ${zero}`, `translateY(${SHORT}px) ${back}`], ["transform", `rotate(${LONG}deg) ${zero}`, `rotate(${SHORT}deg) ${back}`],
  ]),
  ["transform", `translate(0, ${LONG}px)`, `translate(0px, ${SHORT}px)`],
  ["transform", `translate(${LONG}px, 0)`, `translate(${SHORT}px, 0px)`],
  ["transform", `translate3d(0, ${LONG}px, 0)`, `translate3d(0px, ${SHORT}px, 0px)`],
  ["transform", `translate3d(${LONG}px, 0, 0)`, `translate3d(${SHORT}px, 0px, 0px)`],
];

/** Names that are asked for with `in`, to see which ways of writing a browser knows. */
export const SPELLED = words("transform backgroundColor background-color BackgroundColor background-Color cx d r cssFloat float floot WebkitTransform webkitTransform -webkit-transform webkit-transform Webkit-transform MozTransform msTransform Transform nope --a cssText length setProperty toString constructor webkit Webkit");
function words(text) {
  return text.split(" ");
}
