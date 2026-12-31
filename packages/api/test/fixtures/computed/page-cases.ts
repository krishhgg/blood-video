// What we expect a browser to say about <html> and <body>, written down before the first run of record-page.mjs. The page is <html lang="en"> in standards
// mode, as Remotion has it. <body> has no attributes.
// https://drafts.csswg.org/css-writing-modes-4/#block-flow and #principal-flow (what <body> says does not change the computed value of <html>),
// https://drafts.csswg.org/css-flexbox-1/#flex-direction-property, https://drafts.csswg.org/cssom-view/#dom-element-clientwidth (the root element
// has the size of the viewport without scroll bars),
// https://drafts.csswg.org/css-writing-modes-4/#propdef-writing-mode (it is inherited, and flex-direction is not) and https://drafts.csswg.org/css-display-4/#root (<html> is always a block).
// The size was expected to be another one in three cases, and the first run gave the size of the viewport there too: with "display: none", with
// "zoom", and with scroll bars that have a size of their own while the browser hides scroll bars, as Remotion lets it.
type Part = "writingMode" | "flexDirection" | "direction" | "position";
export interface PageCase {
  sheet?: string;
  /** Content of this size in the body. The viewport is 800 by 600. */
  content?: [number, number];
  /** What a browser says. Without it: the first values of both, and the size of the viewport. */
  writingMode?: string;
  flexDirection?: string;
  /** https://drafts.csswg.org/css-writing-modes-4/#direction. It is inherited too, and `all` does not reset it. */
  direction?: string;
  /** https://drafts.csswg.org/css-position-3/#position-property. It is not inherited, and "static" at first. */
  position?: string;
  /** Which of them we do not know for certain, so that they are errors. */
  unsure?: Part[];
  /** The same for <body>. */
  body?: { writingMode?: string; flexDirection?: string; direction?: string; position?: string; unsure?: Part[] };
}
/** What <body> has from <html>. */
const INHERITS: PageCase["body"] = { writingMode: "vertical-rl", unsure: ["writingMode"] };
/** The same if our reading of the selector, which takes such parts as true, cannot tell that it is not for <body>. */
const MAY_BE: PageCase["body"] = { writingMode: "vertical-rl", unsure: ["writingMode", "flexDirection"] };
const ON_ONE: PageCase["body"] = { writingMode: "vertical-rl", flexDirection: "column", unsure: ["writingMode", "flexDirection"] };
const BOTH: PageCase = { ...ON_ONE, body: INHERITS };
const TWO = "writing-mode: vertical-rl; flex-direction: column";

export const PAGE_CASES: Record<string, PageCase> = {
  plain: {},
  "rules for a class": { sheet: `.a, div.b, .a > p, :root .a { ${TWO} }` },
  "rules for :root": { sheet: `:root { ${TWO} }`, ...BOTH },
  "rules for html": { sheet: `HTML { ${TWO} }`, ...BOTH },
  "rules for everything": { sheet: `* { ${TWO} }`, ...BOTH, body: ON_ONE },
  "rules for an attribute": { sheet: `[lang] { ${TWO} }`, ...BOTH, body: MAY_BE },
  "in a list": { sheet: `.a, :root, .b { ${TWO} }`, ...BOTH },
  "in :is()": { sheet: `:is(.a, html) { ${TWO} }`, ...BOTH, body: MAY_BE },
  "in :where()": { sheet: `:where(:root) { ${TWO} }`, ...BOTH, body: MAY_BE },
  "with :not()": { sheet: `:root:not(.a) { ${TWO} }`, ...BOTH },
  "a class of :root": { sheet: `:root.dark, .dark:root, html.dark { ${TWO} }` },
  "rules for the body": { sheet: `body { ${TWO} }`, body: ON_ONE },
  "the body in :root": { sheet: `:root > body { ${TWO} }`, body: ON_ONE },
  "nested, for the body": { sheet: `:root { color: red; body { ${TWO} } }`, body: ON_ONE },
  "a class of the body": { sheet: `body.dark, .dark body.a { ${TWO} }` },
  "without the body": { sheet: `:not(body) { ${TWO} }`, ...BOTH, body: MAY_BE },
  "before :root": { sheet: `:root::before { content: ""; ${TWO} }` },
  "nested, for something in it": { sheet: `:root { color: red; .a { ${TWO} } & .b { ${TWO} } &.dark { ${TWO} } }` },
  "nested, for itself": { sheet: `:root { &:not(.a) { ${TWO} } }`, ...BOTH },
  "@media in it": { sheet: `:root { @media (min-width: 1px) { ${TWO} } }`, ...BOTH },
  "in @layer": { sheet: `@layer base { :root { ${TWO} } }`, ...BOTH },
  "variables only": { sheet: ":root { --flex-direction: column; --writing-mode: vertical-rl; --direction: rtl; display: flex }" },
  "a direction": { sheet: ":root { direction: rtl }", direction: "rtl", unsure: ["direction"], body: { direction: "rtl", unsure: ["direction"] } },
  "a direction of the body": { sheet: "body { direction: rtl }", body: { direction: "rtl", unsure: ["direction"] } },
  "a direction of a class": { sheet: ".rtl, .rtl p { direction: rtl }" },
  // Our reading of a selector looks only at its last part.
  "a direction of the body in a class": { sheet: ".rtl body { direction: rtl }", body: { unsure: ["direction"] } },
  "a direction for everything": { sheet: "* { direction: rtl }", direction: "rtl", unsure: ["direction"], body: { direction: "rtl", unsure: ["direction"] } },
  "a direction of an attribute": { sheet: `[dir="rtl"] { direction: rtl }`, unsure: ["direction"], body: { unsure: ["direction"] } },
  all: { sheet: `:root { all: unset }`, unsure: ["writingMode", "flexDirection", "direction", "position"], body: { unsure: ["writingMode", "direction"] } },
  "all of a direction": { sheet: ":root { direction: rtl; all: unset }", direction: "rtl", unsure: ["writingMode", "flexDirection", "direction", "position"], body: { direction: "rtl", unsure: ["writingMode", "direction"] } },
  "a position": { sheet: ":root { position: relative }", position: "relative", unsure: ["position"] },
  "a position of the body": { sheet: "body { position: fixed }", body: { position: "fixed", unsure: ["position"] } },
  "a position for everything": { sheet: "* { position: relative }", position: "relative", unsure: ["position"], body: { position: "relative", unsure: ["position"] } },
  "a position of a class": { sheet: ".a, body .a, body > p { position: absolute } body::before { content: ''; position: fixed }" },
  "a position in @media": { sheet: "@media (min-width: 1px) { body { position: relative } }", body: { position: "relative", unsure: ["position"] } },
  "a body that is not displayed, or floats": { sheet: "body { display: none; float: left; top: 5px; inset: 3px }" },
  "an animation of a position": { sheet: "@keyframes k { from, to { position: relative } } body { animation: k 9s }", body: { position: "relative", unsure: ["position"] } },
  "flex-flow": { sheet: ":root { flex-flow: column wrap }", flexDirection: "column", unsure: ["flexDirection"] },
  "older names": { sheet: ":root { -webkit-writing-mode: vertical-rl; -webkit-flex-direction: column }", ...BOTH },
  "another older name": { sheet: ":root { -epub-writing-mode: vertical-rl; -webkit-flex-flow: column }", ...BOTH },
  "an animation of it": { sheet: "@keyframes k { from, to { flex-direction: column; writing-mode: vertical-rl } } :root { animation: k 9s }", flexDirection: "column", unsure: ["writingMode", "flexDirection"], body: { unsure: ["writingMode"] } },
  "an animation of another element": { sheet: "@keyframes k { from, to { flex-direction: column } } .a { animation: k 9s }" },

  "content that is larger": { content: [3000, 4000] },
  "content that is larger, and scrolls": { sheet: ":root { overflow: scroll }", content: [3000, 4000] },
  "a size of its own": { sheet: "html { width: 100px; height: 50px; padding: 7px; border: 3px solid; margin: 5px }" },
  "display: inline": { sheet: "html { display: inline }" },
  "display: contents": { sheet: "html { display: contents }" },
  "display: none": { sheet: "html { display: none }" },
  zoom: { sheet: "html { zoom: 2 }" },
  "a transform": { sheet: "html { transform: scale(2) }" },
  "scroll bars with a size": { sheet: "::-webkit-scrollbar { width: 20px; height: 10px }", content: [3000, 4000] },
  "scroll bars of a class": { sheet: ".a::-webkit-scrollbar { width: 20px }", content: [3000, 4000] },
  "scroll bars that are not displayed": { sheet: "::-webkit-scrollbar { display: none }", content: [3000, 4000] },
  "a place for scroll bars": { sheet: "html { scrollbar-gutter: stable }" },
  "thin scroll bars": { sheet: "html { scrollbar-width: thin }", content: [3000, 4000] },
};
