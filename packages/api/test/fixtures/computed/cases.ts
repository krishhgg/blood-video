// What we expect getComputedStyle() to say about an element, written down before the first run of record.mjs.
// https://drafts.csswg.org/cssom/#resolved-values, https://drafts.csswg.org/css-transforms-1/#serialization-of-the-computed-value and
// https://drafts.csswg.org/css-color-4/#transparency
export interface Case {
  /** The style sheet of the page. */
  sheet?: string;
  /** "svg" puts the element into an <svg>. */
  tag?: string;
  svg?: boolean;
  className?: string;
  style?: Record<string, string>;
  attributes?: Record<string, string>;
  /** What a browser says. */
  transform: string;
  opacity: string;
  /** Which of the two we do not know for certain, so that they are errors. */
  unsure?: ("transform" | "opacity")[];
}
const PLAIN = { transform: "none", opacity: "1" };
const both = ["transform", "opacity"] as ("transform" | "opacity")[];

export const CASES: Record<string, Case> = {
  plain: PLAIN,
  "svg circle": { svg: true, tag: "circle", ...PLAIN },
  "svg path": { svg: true, tag: "path", ...PLAIN },
  "svg g": { svg: true, tag: "g", ...PLAIN },
  "not displayed": { style: { display: "none" }, ...PLAIN },
  "other properties": { style: { translate: "10px", rotate: "5deg", scale: "2", "--opacity": "0.5" }, ...PLAIN },

  "a rule for another class": { sheet: ".b { transform: scale(2); opacity: 0.5 }", className: "a", ...PLAIN },
  "a rule for its class": { sheet: ".a { transform: scale(2); opacity: 0.5 }", className: "x a", transform: "matrix(2, 0, 0, 2, 0, 0)", opacity: "0.5", unsure: both },
  "a rule for something in it": { sheet: ".a p, .a > .b { transform: scale(2); opacity: 0.5 }", className: "a", ...PLAIN },
  "a rule for its tag": { sheet: "DIV { opacity: 0.5 }", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "a rule for another tag": { sheet: "p, button.a { opacity: 0.5 }", className: "a", ...PLAIN },
  "a rule for everything": { sheet: "* { opacity: 0.5 }", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "a pseudo-element": { sheet: "::placeholder { opacity: 1 } *::before, .a:after { content: ''; opacity: 0; transform: scale(2) }", className: "a", ...PLAIN },
  "one class of two": { sheet: ".a.b { opacity: 0.5 }", className: "a", ...PLAIN },
  "one in a list": { sheet: ".b, .a, .c { opacity: 0.5 }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "a class in large letters": { sheet: ".A { opacity: 0.5 }", className: "a", ...PLAIN },
  "an escaped class": { sheet: String.raw`.w-1\/2 { opacity: 0.5 } .\32 xl { transform: scale(2) }`, className: "w-1/2 2xl", transform: "matrix(2, 0, 0, 2, 0, 0)", opacity: "0.5", unsure: both },
  "another escaped class": { sheet: String.raw`.w-1\/3 { opacity: 0.5 }`, className: "w-1/2", ...PLAIN },
  "with :not()": { sheet: ".a:not(.b) { opacity: 0.5 }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "with :is()": { sheet: ":is(.a, .b) { opacity: 0.5 }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "with an attribute": { sheet: "[title] { opacity: 0.5 }", attributes: { title: "x" }, transform: "none", opacity: "0.5", unsure: ["opacity"] },

  "a mouse": { sheet: String.raw`.hover\:x:hover, .a:hover .b, .a:focus, .a:active { opacity: 0.5 }`, className: "hover:x a b", ...PLAIN },
  "a nested mouse": { sheet: ".a { color: red; &:hover { opacity: 0.5 } }", className: "a", ...PLAIN },
  "a nested rule": { sheet: ".a { &.b { opacity: 0.5 } }", className: "a b", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "a nested rule for another class": { sheet: ".a { &.b { opacity: 0.5 } & .c { transform: scale(2) } }", className: "a", ...PLAIN },
  "after a nested rule": { sheet: ".a { &.b { color: red } opacity: 0.5 }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "in @media": { sheet: "@media (min-width: 1px) { .a { opacity: 0.5 } }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "@media in a rule": { sheet: ".a { @media (min-width: 1px) { opacity: 0.5 } }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "in @layer": { sheet: "@layer x, y; @layer x { .a { opacity: 0.5 } }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },

  all: { sheet: ".a { all: unset }", className: "a", ...PLAIN, unsure: both },
  "-webkit-transform": { sheet: ".a { -webkit-transform: scale(2) }", className: "a", transform: "matrix(2, 0, 0, 2, 0, 0)", opacity: "1", unsure: ["transform"] },
  "large letters": { sheet: ".a { OPACITY: 0.5 }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "an escape in a name": { sheet: String.raw`.a { op\61 city: 0.5 }`, className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "in a comment": { sheet: ".a { /* opacity: 0.5; } .a { */ color: red }", className: "a", ...PLAIN },
  "in a text": { sheet: `.b::after { content: "} .a { opacity: 0.5 }" }`, className: "a", ...PLAIN },
  "in a url": { sheet: ".b { background: url(data:image/png;opacity:0.5) }", className: "b", ...PLAIN },
  "in a value": { sheet: ".a { transition-property: opacity, transform; will-change: opacity }", className: "a", ...PLAIN },
  "@property": { sheet: `@property --opacity { syntax: "*"; inherits: false } .a { --opacity: 0.5 }`, className: "a", ...PLAIN },
  "an animation of it": { sheet: "@keyframes k { from, to { opacity: 0.5 } } .a { animation: k 9s }", className: "a", transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "an animation of another element": { sheet: "@keyframes k { from, to { opacity: 0.5 } } .b { animation: k 9s }", className: "a", ...PLAIN },
  "an animation in style": { sheet: "@keyframes k { from, to { opacity: 0.5 } }", style: { animation: "k 9s" }, transform: "none", opacity: "0.5", unsure: ["opacity"] },

  "opacity in style": { style: { opacity: "0.5" }, transform: "none", opacity: "0.5" },
  "opacity with many digits": { style: { opacity: "0.123456789" }, transform: "none", opacity: "0.123457" },
  "opacity above 1": { style: { opacity: "1.5" }, transform: "none", opacity: "1" },
  "opacity below 0": { style: { opacity: "-1" }, transform: "none", opacity: "0" },
  "opacity in %": { style: { opacity: "50%" }, transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "!important against style": { sheet: ".a { opacity: 0.2 !important }", className: "a", style: { opacity: "0.5" }, transform: "none", opacity: "0.2", unsure: ["opacity"] },
  "no transform in style": { style: { transform: "none" }, ...PLAIN },
  "transform in style": { style: { transform: "translateX(10px)" }, transform: "matrix(1, 0, 0, 1, 10, 0)", opacity: "1", unsure: ["transform"] },
  "opacity as an attribute": { svg: true, tag: "circle", attributes: { opacity: "0.5" }, transform: "none", opacity: "0.5", unsure: ["opacity"] },
  "transform as an attribute": { svg: true, tag: "g", attributes: { transform: "translate(10)" }, transform: "matrix(1, 0, 0, 1, 10, 0)", opacity: "1", unsure: ["transform"] },
};

/** Without a style sheet, these say "none" and "1" too. */
export const TAGS = `
  a abbr address article aside b bdi bdo blockquote button cite code data dd del details dfn div dl dt em fieldset figcaption figure footer form h1 h2 h3 h4
  h5 h6 header hr i img input ins kbd label legend li main mark menu meter nav ol output p pre progress q s samp section select small span strong sub
  summary sup table textarea time u ul var video canvas`.trim().split(/\s+/);
export const SVG_TAGS = "svg g path circle ellipse line polyline polygon rect text tspan use image defs clipPath mask linearGradient stop foreignObject".split(" ");
/** Of an element that is not in the page. https://drafts.csswg.org/cssom/#dom-window-getcomputedstyle */
export const NOT_IN_PAGE = ["", ""];

/**
 * Names that are no CSS properties in Chrome. `motion` looks at the first three. The others are its names for parts of `transform` and of a path, from its
 * documentation. In a browser such a name is not there: undefined, and "" from getPropertyValue().
 * https://drafts.csswg.org/cssom/#dom-cssstyledeclaration-camel_cased_attribute, https://drafts.csswg.org/cssom/#dom-cssstyledeclaration-getpropertyvalue
 */
export const NOT_CSS = `
  originX originY originZ translateX translateY translateZ scaleX scaleY scaleZ rotateX rotateY rotateZ skew skewX skewY z transformPerspective
  pathLength pathOffset pathSpacing`.trim().split(/\s+/);
/** Names of `motion` that are CSS properties, so that nobody takes them for the others. */
export const STILL_CSS = ["x", "y", "translate", "scale", "rotate", "perspective", "transformOrigin"];
