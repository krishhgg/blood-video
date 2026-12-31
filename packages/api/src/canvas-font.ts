// What a project writes to `font` of a canvas. A browser leaves out what it cannot read, and here that is an error, because then the letters
// would be those of another font. https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-font

export interface CanvasFont {
  /** As `font-family` has it. The renderer reads the names. */
  readonly family: string;
  /** In CSS pixels, before the transform of the canvas. */
  readonly size: number;
  readonly weight: number;
  readonly isItalic: boolean;
}
/** #concept-canvas-font: 10px sans-serif. */
export const FIRST_FONT: CanvasFont = { family: "sans-serif", size: 10, weight: 400, isItalic: false };

/** The white space of CSS: https://drafts.csswg.org/css-syntax-3/#whitespace. `\s` and trim() also take a no-break space, which is a letter of a name. */
const SPACE = String.raw`[\t\n\f\r ]`;
const AROUND = new RegExp(`^${SPACE}+|${SPACE}+$`, "g");
const trimmed = (text: string): string => text.replace(AROUND, "");
const wordsIn = (text: string): string[] => text.split(new RegExp(`${SPACE}+`)).filter((one) => one !== "");

const START = new RegExp(String.raw`^((?:(?:normal|italic|bold|\d{1,4})${SPACE}+)*)((?:\d+(?:\.\d+)?|\.\d+))px${SPACE}+([^\t\n\f\r ].*)$`, "is");
/** A name in quotes, or words. https://drafts.csswg.org/css-fonts-4/#family-name-syntax. Signs with a backslash are left to the error. */
const NAME = String.raw`(?:"[^"\\\n]*"|'[^'\\\n]*'|-?[a-z_\u0080-\uffff][-\w\u0080-\uffff]*(?:${SPACE}+-?[a-z_\u0080-\uffff][-\w\u0080-\uffff]*)*)`;
const NAMES = new RegExp(String.raw`^${NAME}(?:${SPACE}*,${SPACE}*${NAME})*$`, "i");
/** They stand for a whole value and are no name: https://drafts.csswg.org/css-values-4/#common-keywords, and `default`. */
const NO_NAMES = /^(?:inherit|initial|unset|revert|revert-layer|default)$/i;

/** In lower case and without quotes. `text` is a list that readFont() takes. */
export const namesIn = (text: string): string[] => [...text.matchAll(/"([^"]*)"|'([^']*)'|[^\t\n\f\r ,][^,]*/g)].map(([all, double, single]) => (double ?? single ?? wordsIn(all).join(" ")).toLowerCase());

/** `italic` or `normal`, a weight, a size in px and names, or null for anything else. */
export function readFont(text: string): CanvasFont | null {
  const [, words, size, names] = START.exec(trimmed(text)) ?? [];
  if (words === undefined || size === undefined || names === undefined || !NAMES.test(names)) return null;
  if (names.split(",").some((name) => NO_NAMES.test(trimmed(name)))) return null;
  let [weight, isItalic, normal] = [0, false, 0];
  for (const word of wordsIn(words.toLowerCase())) {
    if (word === "normal") normal++;
    else if (word === "italic") {
      if (isItalic) return null;
      isItalic = true;
    } else {
      const number = word === "bold" ? 700 : Number(word);
      if (weight !== 0 || number < 1 || number > 1000) return null;
      weight = number;
    }
  }
  // Style, variant, weight and stretch: at most four, and each `normal` stands for one of them.
  if (normal + Number(isItalic) + Number(weight !== 0) > 4) return null;
  return { family: names, size: Number(size), weight: weight || 400, isItalic };
}

/** What document.fonts has. environment.ts gives it, which this file cannot import without a circle. */
interface AddedFace { readonly face: object; readonly family: string; readonly isLoaded: boolean }
let addedFaces: () => AddedFace[] = () => [];
export const setFaceSource = (source: () => AddedFace[]): void => void (addedFaces = source);
/** The added and loaded faces for a list of families. */
export function usableFaces(family: string): object[] {
  const added = addedFaces();
  if (added.length === 0) return [];
  const names = new Set(namesIn(family));
  return added.filter((one) => one.isLoaded && names.has(one.family.toLowerCase())).map(({ face }) => face);
}
