// Which signs a browser takes for white space in a value of CSS, and which numbers it takes. All of this was written before Chrome was asked:
// https://drafts.csswg.org/css-syntax-3/#whitespace knows a tab, the ends of a line and a space, where `\s` and trim() of JavaScript know many
// more. After a dot in a number there has to be a digit: #consume-number.
// Each case has the kind, the text, and what a browser gives for it.
const SPACES = ["\t", "\n", "\f", "\r", " "];
/** White space for JavaScript only. */
export const OTHERS = ["\v", "\u00a0", "\u1680", "\u2003", "\u2028", "\u3000", "\ufeff"];

const withEach = (make, right, wrong) => [...SPACES.map((sign) => [...make(sign), right]), ...OTHERS.map((sign) => [...make(sign), wrong])];
/**
 * In a name, all of the others but \v are letters. It was expected that a browser no longer takes them, because today's list of #non-ascii-ident-code-point
 * is without them. The recording showed that Chrome 161 does. It also takes a weight that it cannot read as none, where an error was expected.
 */
const inNames = (make, right, asLetter, wrong) => withEach(make, right, asLetter).map((one) => (one[1].includes("\v") ? [one[0], one[1], wrong] : one));
/** The value before each case is `1px`, `none`, or `0.5`, and it stays if a browser cannot read the new one. */
export const BEFORE = { width: "1px", margin: "1px", transform: "none", opacity: "0.5" };
const style = (name, text, back) => [`style ${name}`, text, back];

export const CASES = [
  ...withEach((sign) => ["style width", `${sign}5px`], "5px", "1px"),
  ...withEach((sign) => ["style width", `5px${sign}`], "5px", "1px"),
  ...withEach((sign) => ["style margin", `5px${sign}6px`], "5px 6px", "1px"),
  ...withEach((sign) => ["style transform", `translateX(1px)${sign}rotate(5deg)`], "translateX(1px) rotate(5deg)", "none"),
  // A custom property keeps every sign that is no white space around it.
  ...withEach((sign) => ["style --a", `${sign}5px`], "5px", null).map(([kind, text, back]) => [kind, text, back ?? text]),

  style("width", "1.px", "1px"), style("width", "7.px", "1px"), style("width", "7.", "1px"), style("width", "0.", "1px"), style("width", "7.e1px", "1px"), style("width", ".5px", "0.5px"), style("width", "+7.0px", "7px"),
  style("transform", "rotate(1.deg)", "none"), style("transform", "translateX(3.px)", "none"), style("transform", "scale(2.)", "none"), style("transform", "scale(2.0)", "scale(2)"), style("transform", "translate(0., 1px)", "none"),
  style("opacity", "1.", "0.5"), style("opacity", "0.", "0.5"), style("opacity", ".25", "0.25"),

  // The whole text of a style, after `color: blue`, which is written first. The width is asked.
  ...withEach((sign) => ["text", `${sign}width${sign}:${sign}5px${sign}`], "5px", ""),

  // The size in the font of a canvas, which was 20px before.
  ...withEach((sign) => ["font", `${sign}12px Arial${sign}`], "12px", "20px"),
  ...withEach((sign) => ["font", `bold${sign}12px${sign}Arial`], "12px", "20px"),
  ...inNames((sign) => ["font", `12px Arial${sign},${sign}serif`], "12px", "12px", "20px"),
  ...inNames((sign) => ["font", `12px Open${sign}Sans`], "12px", "12px", "20px"),
  ["font", "12.px Arial", "20px"], ["font", "bold 12.5px Arial", "12.5px"],

  // Whether the page, which has some width, matches.
  ...withEach((sign) => ["media", `(min-width:${sign}1px)`], true, false),
  ...withEach((sign) => ["media", `${sign}(min-width: 1px)`], true, false),
  ...withEach((sign) => ["media", `(min-width: 1px)${sign}and${sign}(min-height: 1px)`], true, false),
  ["media", "(min-width: 1.px)", false],

  // How many elements are found in SEARCHED, or an error.
  ...inNames((sign) => ["search", `${sign}p${sign}`], 1, 0, "SyntaxError"),
  ...inNames((sign) => ["search", `div${sign}p`], 1, 0, "SyntaxError"),
  ...inNames((sign) => ["search", `[title${sign}="t"]`], 1, 0, "SyntaxError"),
  // One word cannot have white space in it. The attribute has each of the other signs between `a` and `b`.
  ...withEach((sign) => ["search", `[data-words~="a${sign}b"]`], 0, 1).filter(([, text]) => !/[\n\f\r]/.test(text)),

  // Whether the source and the weight of a FontFace can be read.
  ...withEach((sign) => ["face", `${sign}url(${sign}x.woff${sign})${sign}`], true, false),
  ...withEach((sign) => ["weight", `${sign}400${sign}`], "400", "normal"),
];
/** The tag, the attributes and what is inside. */
export const SEARCHED = ["div", {}, ["p", { title: "t", "data-words": OTHERS.map((sign) => `a${sign}b`).join(" ") }]];
