// What we expect a browser to say about <html>, written down before the first run of record-page.mjs. The page is <html lang="en"> in standards
// mode, as Remotion has it.
// https://drafts.csswg.org/css-writing-modes-4/#block-flow and #principal-flow (what <body> says does not change the computed value of <html>),
// https://drafts.csswg.org/css-flexbox-1/#flex-direction-property, https://drafts.csswg.org/cssom-view/#dom-element-clientwidth (the root element
// has the size of the viewport without scroll bars) and https://drafts.csswg.org/css-display-4/#root (<html> is always a block).
export interface PageCase {
  sheet?: string;
  /** Content of this size in the body. The viewport is 800 by 600. */
  content?: [number, number];
  /** What a browser says. Without it: the first values of both, and the size of the viewport. */
  writingMode?: string;
  flexDirection?: string;
  size?: [number, number];
  /** Which of them we do not know for certain, so that they are errors. */
  unsure?: ("writingMode" | "flexDirection" | "size")[];
}
const BOTH: Pick<PageCase, "writingMode" | "flexDirection" | "unsure"> = { writingMode: "vertical-rl", flexDirection: "column", unsure: ["writingMode", "flexDirection"] };
const TWO = "writing-mode: vertical-rl; flex-direction: column";

export const PAGE_CASES: Record<string, PageCase> = {
  plain: {},
  "rules for a class": { sheet: `.a, div.b, .a > p, :root .a { ${TWO} }` },
  "rules for :root": { sheet: `:root { ${TWO} }`, ...BOTH },
  "rules for html": { sheet: `HTML { ${TWO} }`, ...BOTH },
  "rules for everything": { sheet: `* { ${TWO} }`, ...BOTH },
  "rules for an attribute": { sheet: `[lang] { ${TWO} }`, ...BOTH },
  "in a list": { sheet: `.a, :root, .b { ${TWO} }`, ...BOTH },
  "in :is()": { sheet: `:is(.a, html) { ${TWO} }`, ...BOTH },
  "in :where()": { sheet: `:where(:root) { ${TWO} }`, ...BOTH },
  "with :not()": { sheet: `:root:not(.a) { ${TWO} }`, ...BOTH },
  "a class of :root": { sheet: `:root.dark, .dark:root, html.dark { ${TWO} }` },
  "rules for the body": { sheet: `body { ${TWO} }` },
  "before :root": { sheet: `:root::before { content: ""; ${TWO} }` },
  "nested, for something in it": { sheet: `:root { color: red; .a { ${TWO} } & .b { ${TWO} } &.dark { ${TWO} } }` },
  "nested, for itself": { sheet: `:root { &:not(.a) { ${TWO} } }`, ...BOTH },
  "@media in it": { sheet: `:root { @media (min-width: 1px) { ${TWO} } }`, ...BOTH },
  "in @layer": { sheet: `@layer base { :root { ${TWO} } }`, ...BOTH },
  "variables only": { sheet: ":root { --flex-direction: column; --writing-mode: vertical-rl; direction: rtl; display: flex }" },
  all: { sheet: `:root { all: unset }`, unsure: ["writingMode", "flexDirection", "size"] },
  "flex-flow": { sheet: ":root { flex-flow: column wrap }", flexDirection: "column", unsure: ["flexDirection"] },
  "older names": { sheet: ":root { -webkit-writing-mode: vertical-rl; -webkit-flex-direction: column }", ...BOTH },
  "another older name": { sheet: ":root { -epub-writing-mode: vertical-rl; -webkit-flex-flow: column }", ...BOTH },
  "an animation of it": { sheet: "@keyframes k { from, to { flex-direction: column; writing-mode: vertical-rl } } :root { animation: k 9s }", flexDirection: "column", unsure: ["writingMode", "flexDirection"] },
  "an animation of another element": { sheet: "@keyframes k { from, to { flex-direction: column } } .a { animation: k 9s }" },

  "content that is larger": { content: [3000, 4000] },
  "content that is larger, and scrolls": { sheet: ":root { overflow: scroll }", content: [3000, 4000] },
  "a size of its own": { sheet: "html { width: 100px; height: 50px; padding: 7px; border: 3px solid; margin: 5px }" },
  "display: inline": { sheet: "html { display: inline }" },
  "display: contents": { sheet: "html { display: contents }" },
  "display: none": { sheet: "html { display: none }", size: [0, 0], unsure: ["size"] },
  zoom: { sheet: "html { zoom: 2 }", size: [400, 300], unsure: ["size"] },
  "a transform": { sheet: "html { transform: scale(2) }" },
  // Not sure at all: whether scroll bars with a size of their own are there although the browser hides scroll bars.
  "scroll bars with a size": { sheet: "::-webkit-scrollbar { width: 20px; height: 10px }", content: [3000, 4000], size: [780, 590], unsure: ["size"] },
  "scroll bars of a class": { sheet: ".a::-webkit-scrollbar { width: 20px }", content: [3000, 4000] },
  "scroll bars that are not displayed": { sheet: "::-webkit-scrollbar { display: none }", content: [3000, 4000], unsure: ["size"] },
  "a place for scroll bars": { sheet: "html { scrollbar-gutter: stable }" },
  "thin scroll bars": { sheet: "html { scrollbar-width: thin }", content: [3000, 4000] },
};
