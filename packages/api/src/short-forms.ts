// Which CSS properties a short form such as `margin` stands for. Only needed to take a name away: whatever is set goes last, so there the
// order decides, as in a browser. The parts are those that each property's page on MDN lists under "Constituent properties":
// https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascade/Shorthand_properties
const words = (text: string) => text.trim().split(/\s+/);
const SIDES = ["top", "right", "bottom", "left"];
const LOGICAL = ["block-start", "block-end", "inline-start", "inline-end"];
const IMAGE = words("border-image-source border-image-slice border-image-width border-image-outset border-image-repeat");

const PARTS = new Map<string, readonly string[]>([
  ["animation", words("animation-name animation-duration animation-timing-function animation-delay animation-iteration-count animation-direction animation-fill-mode animation-play-state animation-timeline animation-range-start animation-range-end")],
  ["animation-range", words("animation-range-start animation-range-end")],
  ["background", words("background-attachment background-clip background-color background-image background-origin background-position-x background-position-y background-repeat background-size")],
  ["background-position", words("background-position-x background-position-y")],
  ["border", [...SIDES.flatMap((side) => lines(side)), ...IMAGE]],
  ["border-image", IMAGE],
  ["border-radius", words("border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius")],
  ["column-rule", words("column-rule-width column-rule-style column-rule-color")],
  ["columns", words("column-width column-count")],
  ["container", words("container-name container-type")],
  ["flex", words("flex-grow flex-shrink flex-basis")],
  ["flex-flow", words("flex-direction flex-wrap")],
  ["font", words("font-family font-size font-size-adjust font-stretch font-style font-variant-alternates font-variant-caps font-variant-east-asian font-variant-emoji font-variant-ligatures font-variant-numeric font-variant-position font-weight font-kerning font-feature-settings font-optical-sizing font-variation-settings font-language-override line-height")],
  ["font-synthesis", words("font-synthesis-weight font-synthesis-style font-synthesis-small-caps font-synthesis-position")],
  ["font-variant", words("font-variant-alternates font-variant-caps font-variant-east-asian font-variant-emoji font-variant-ligatures font-variant-numeric font-variant-position")],
  ["gap", words("row-gap column-gap")],
  ["grid", words("grid-auto-columns grid-auto-flow grid-auto-rows grid-template-areas grid-template-columns grid-template-rows")],
  ["grid-area", words("grid-row-start grid-column-start grid-row-end grid-column-end")],
  ["grid-column", words("grid-column-start grid-column-end")],
  ["grid-row", words("grid-row-start grid-row-end")],
  ["grid-template", words("grid-template-areas grid-template-columns grid-template-rows")],
  ["inset", SIDES],
  ["list-style", words("list-style-image list-style-position list-style-type")],
  ["mask", words("mask-image mask-mode mask-position mask-size mask-repeat mask-origin mask-clip mask-composite")],
  ["offset", words("offset-anchor offset-distance offset-path offset-position offset-rotate")],
  ["outline", words("outline-width outline-style outline-color")],
  ["overflow", words("overflow-x overflow-y")],
  ["overscroll-behavior", words("overscroll-behavior-x overscroll-behavior-y")],
  ["place-content", words("align-content justify-content")],
  ["place-items", words("align-items justify-items")],
  ["place-self", words("align-self justify-self")],
  ["text-decoration", words("text-decoration-line text-decoration-style text-decoration-color text-decoration-thickness")],
  ["text-emphasis", words("text-emphasis-style text-emphasis-color")],
  ["text-wrap", words("text-wrap-mode text-wrap-style")],
  ["transition", words("transition-property transition-duration transition-timing-function transition-delay transition-behavior")],
  ["white-space", words("white-space-collapse text-wrap-mode")],
]);
function lines(side: string): string[] {
  return ["width", "style", "color"].map((what) => `border-${side}-${what}`);
}
for (const side of [...SIDES, ...LOGICAL]) PARTS.set(`border-${side}`, lines(side));
for (const what of ["width", "style", "color"]) PARTS.set(`border-${what}`, SIDES.map((side) => `border-${side}-${what}`));
for (const axis of ["block", "inline"]) {
  const ends = ["start", "end"].map((end) => `${axis}-${end}`);
  PARTS.set(`border-${axis}`, ends.flatMap(lines));
  for (const what of ["width", "style", "color"]) PARTS.set(`border-${axis}-${what}`, ends.map((end) => `border-${end}-${what}`));
  for (const name of ["margin", "padding", "inset", "scroll-margin", "scroll-padding"]) PARTS.set(`${name}-${axis}`, ends.map((end) => `${name}-${end}`));
}
for (const name of ["margin", "padding", "scroll-margin", "scroll-padding"]) PARTS.set(name, SIDES.map((side) => `${name}-${side}`));

/** Without the prefix that Chrome takes as another spelling, such as in -webkit-transform. */
const partsOf = (name: string): readonly string[] => {
  const plain = name.replace(/^-webkit-/, "");
  return PARTS.get(plain) ?? [plain];
};
/** Every name in the table, short or long. */
export const NAMES_IN_TABLE: ReadonlySet<string> = new Set([...PARTS.keys(), ...[...PARTS.values()].flat()]);

/** What happens to `other` when `taken` is taken away: nothing, it goes too, or only a part of it goes. */
export function whenTaken(taken: string, other: string): "stays" | "goes" | "breaks" {
  if (taken === other) return "goes";
  if (taken.startsWith("--") || other.startsWith("--")) return "stays";
  if (taken === "all" || other === "all") return "breaks";
  const [gone, parts] = [partsOf(taken), partsOf(other)];
  const left = parts.filter((part) => !gone.includes(part));
  return left.length === parts.length ? "stays" : left.length === 0 ? "goes" : "breaks";
}
