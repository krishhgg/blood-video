// Which faces of document.fonts a browser takes for a font: https://drafts.csswg.org/css-font-loading/#font-face-set-load. The answers of a
// browser are in test/observed-fonts-load.json. What we cannot answer is a reason in words.
import { readFont } from "./canvas-font.ts";
import { trimmed, wordsIn, withSingleSpaces } from "./css-text.ts";

interface Face { readonly family: string; readonly weight: string; readonly style: string; readonly stretch: string; readonly unicodeRange: string }
type Range = readonly [from: number, to: number];

const ONE_NAME = /"([^"]*)"|'([^']*)'|[^\t\n\f\r ,][^,]*/g;
/** They are never the name of a face: https://drafts.csswg.org/css-fonts-4/#generic-font-families. */
const GENERIC = /^(?:(?:ui-)?(?:serif|sans-serif|monospace)|ui-rounded|system-ui|cursive|fantasy|math|fangsong)$/i;

/** `400`, `bold` or `100 900`. */
function weightsOf(text: string): Range | null {
  const [from, to = from, more] = wordsIn(text).map((one) => (/^normal$/i.test(one) ? 400 : /^bold$/i.test(one) ? 700 : /^\d{1,4}$/.test(one) ? Number(one) : NaN));
  return more === undefined && from! >= 1 && to! <= 1000 && from! <= to! ? [from!, to!] : null;
}
/** https://drafts.csswg.org/css-syntax-3/#urange-syntax: `U+41`, `U+0-FF` or `U+4??`, with commas between them. */
function rangesOf(text: string): Range[] | null {
  const ranges = text.split(",").map((one): Range | null => {
    const [, from, to] = /^u\+([\da-f]{1,6}|(?=.{1,6}$)[\da-f]*\?+)(?:-([\da-f]{1,6}))?$/i.exec(trimmed(one)) ?? [];
    if (from === undefined || (to !== undefined && from.includes("?"))) return null;
    const range = [parseInt(from.replaceAll("?", "0"), 16), parseInt(to ?? from.replaceAll("?", "f"), 16)] as const;
    return range[0] <= range[1] && range[1] <= 0x10ffff ? range : null;
  });
  return ranges.every((one) => one !== null) ? ranges : null;
}
/** How far a face is from the wanted weight, for a comparison: https://drafts.csswg.org/css-fonts-4/#font-style-matching, step 4.3. */
function distance([from, to]: Range, wanted: number): number {
  if (from <= wanted && wanted <= to) return 0;
  const [isAbove, away] = from > wanted ? [true, from - wanted] : [false, wanted - to];
  if (wanted < 400 || wanted > 500) return away + (isAbove === wanted > 500 ? 0 : 1000);
  // From 400 to 500: first up to 500, then those below, then those above 500.
  return away + (!isAbove ? 1000 : from <= 500 ? 0 : 2000);
}

export function facesFor<F extends Face>(added: readonly F[], font: string, text: string): F[] | string {
  const wanted = readFont(font);
  if (wanted === null) return "we do not read this text as a font";
  const signs = [...text].map((sign) => sign.codePointAt(0)!);
  const found: F[] = [];
  for (const [all, double, single] of wanted.family.matchAll(ONE_NAME)) {
    const name = double ?? single ?? withSingleSpaces(all);
    const known = added.filter(({ family }) => family.toLowerCase() === name.toLowerCase());
    const isGeneric = (double ?? single) === undefined && GENERIC.test(name);
    if (isGeneric && known.length === 0) continue;
    // A browser would also find a face of a style sheet.
    if (isGeneric || known.length === 0) return `the project has not added a font with the name ${name} to document.fonts, and we do not know if a style sheet has one`;
    const faces = [];
    for (const face of known) {
      const [weights, ranges, style] = [weightsOf(face.weight), rangesOf(face.unicodeRange), trimmed(face.style).toLowerCase()];
      if (weights === null || ranges === null || !["normal", "italic"].includes(style) || !/^(?:normal|100%)$/i.test(trimmed(face.stretch))) return `the FontFace ${name} has a weight, style, stretch or range that we do not compare`;
      faces.push({ face, weights, ranges, isItalic: style === "italic" });
    }
    // The style comes before the weight. If there is none of the wanted one, it is the other.
    const hasStyle = faces.some(({ isItalic }) => isItalic === wanted.isItalic);
    const styled = faces.filter(({ isItalic }) => !hasStyle || isItalic === wanted.isItalic);
    const least = Math.min(...styled.map(({ weights }) => distance(weights, wanted.weight)));
    const nearest = styled.filter(({ weights }) => distance(weights, wanted.weight) === least);
    // Two ranges of weights can be equally near without being the same, and that was not recorded.
    if (nearest.some(({ weights }) => listOf(weights) !== listOf(nearest[0]!.weights))) return `two FontFaces ${name} are equally near to the weight ${wanted.weight}`;
    found.push(...nearest.filter(({ ranges }) => signs.some((sign) => ranges.some(([from, to]) => from <= sign && sign <= to))).map(({ face }) => face));
  }
  return found;
}
const listOf = (range: Range): string => range.join(" ");
