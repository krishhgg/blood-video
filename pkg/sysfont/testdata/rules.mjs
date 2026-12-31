// The rules by which Chromium chooses a font of the computer on Linux, for check_choices.mjs. pkg/sysfont/README.md has them in words, with their origin.

/** Families with letters of the same widths, from the list in fontconfig's own configuration file 30-metric-aliases.conf. Chromium takes one for another. */
const TWINS = [
  ["arial", "helvetica", "arimo", "liberation sans"],
  ["times new roman", "times", "tinos", "liberation serif"],
  ["courier new", "courier", "cousine", "liberation mono"],
  ["calibri", "carlito"],
  ["cambria", "caladea"],
];
const GENERIC = ["serif", "sans-serif", "monospace", "system-ui", "emoji"];
/** Names that fontconfig itself gives a meaning to, and that Chromium lets it answer. `sans-serif` in quotes is not one of them. */
const OF_FONTCONFIG = ["monospace", "sans", "serif"];
/** Words for which Chromium has a font of its own, in quotes or not. We have no rule for it. */
const WITHOUT_RULE = ["cursive", "fantasy", "math"];
/** Recorded: with a capital letter, `sans-serif` without quotes and `system-ui` in quotes are not what they are in small letters. */
const hasNoRule = (name, generic) => {
  const lower = name.toLowerCase();
  return WITHOUT_RULE.includes(lower) || (name !== lower && lower === (generic ? "sans-serif" : "system-ui"));
};

/** fontconfig's weights for those of CSS, from the names that both have (fontconfig's user manual, CSS Fonts 4), and straight lines between them. */
const WEIGHTS = [[100, 0], [200, 40], [300, 50], [350, 55], [380, 75], [400, 80], [500, 100], [600, 180], [700, 200], [800, 205], [900, 210], [1000, 215]];
export function weightOf(css) {
  if (css <= 100) return 0;
  const i = WEIGHTS.findIndex(([w]) => css <= w);
  const [[a, x], [b, y]] = [WEIGHTS[i - 1], WEIGHTS[i]];
  return x + ((css - a) * (y - x)) / (b - a);
}

/** The names in a `font-family`, as they are written. A generic one has no quotes. */
export function families(list) {
  return list.split(",").map((part) => part.trim()).filter((part) => part !== "").map((part) => {
    if (part.startsWith("'")) return { name: part.slice(1, -1), generic: false };
    return { name: part, generic: GENERIC.includes(part.toLowerCase()) };
  });
}

const escaped = (name) => name.replace(/[\\\-:,]/g, "\\$&");
// Chromium passes a whole number, rounded down.
const look = (q) => `:weight=${Math.floor(weightOf(q.weight))}:slant=${q.style === "italic" ? 100 : 0}:scalable=true`;
const REGULAR = `:weight=80:slant=0:scalable=true`;
/** The answer of `choose` where the rules make no claim. */
export const UNSURE = Symbol("unsure");
/** Stands in a list for the font of a word without a rule. */
const NO_RULE = { families: [] };
/** What a character is made of, by the canonical decomposition of Unicode: another character, or a shorter one and its last part. */
const madeOf = (c) => {
  const one = c.normalize("NFC"), parts = [...c.normalize("NFD")];
  if (one !== c && [...one].length === 1) return [one];
  return parts.length === 1 ? null : [parts.slice(0, -1).join("").normalize("NFC"), parts.at(-1)];
};
/** Whether Chromium can write a character with others of a font. It takes the hyphen for the one that does not break. */
function canMake(font, c, has) {
  if (c === "\u2011") return has(font, "\u2010");
  const [first, ...marks] = madeOf(c) ?? [];
  return first !== undefined && marks.every((m) => has(font, m)) && (has(font, first) || canMake(font, first, has));
}
/** The character and all that `choose` can ask for instead. */
export const withParts = (c) => [c, ...(c === "\u2011" ? ["\u2010"] : (madeOf(c) ?? []).flatMap(withParts))];
/** Characters that Chromium looks for among the emoji fonts first. */
const isEmoji = (c) => /^[\p{Emoji_Presentation}\p{Emoji_Modifier_Base}]$/u.test(c);
const isBold = (font) => font.weight >= 180, isSlanted = (font) => font.slant > 0;

/** The fonts for all characters of a question's text, by `choose`. UNSURE if one of them is. */
export function chooseAll(q, ...others) {
  const fonts = [...new Set(q.text)].map((text) => choose({ ...q, text }, ...others));
  return fonts.includes(UNSURE) ? UNSURE : [...new Set(fonts.filter((font) => font !== null))];
}
/** DevTools gives every weight of a variable font the same name, so only its family can be compared. */
export const isVariable = (font) => font.index > 0xffff;
/** Whether these fonts are the ones that DevTools says. fontconfig leaves out the spaces in a font's PostScript name. */
export function isChosen(fonts, chosen) {
  const isSame = (font, c) => isVariable(font) ? font.families.includes(c.family) : font.name === c.name.replaceAll(" ", "");
  return fonts.every((font) => chosen.some((c) => isSame(font, c))) && chosen.every((c) => fonts.some((font) => isSame(font, c)));
}

/**
 * The font for the first character of a question. `project` has the fonts of the project by family. `system` is fontconfig:
 * `match(pattern)` is the best font, as `fc-match` prints it. `sorted` has all fonts as `fc-match -s` prints them, without those that add no character,
 * and `emoji` the same for the family `emoji`. `fonts` has every font, as `fc-list` prints them.
 * A font is { families, name, file, index, weight, slant, color, format }, as in its file: `fc-match` can print a slant that is only artificial.
 * `unmarked` says that a slanted one does not call itself slanted in its file, and fontconfig only takes it for that.
 * `has(font, character)` says whether it has a character. Returns null without any font, and UNSURE.
 */
export function choose(q, project, { match, sorted, emoji, fonts: all }, has) {
  // Chromium does not take a font of another format. If fontconfig's best one is of such a format, the name counts as missing.
  const isUsable = (font) => font.format === "TrueType" || font.format === "CFF";
  // A name that was missing once stays so for all later text of the page. So nothing is certain if other weights of the family can be of such a format,
  // or if they have another name: fontconfig ignores spaces in names, Chromium does not.
  const isMixed = (font) => {
    const names = (f, change = (name) => name) => f.families.map((name) => change(name.toLowerCase()));
    const noSpaces = (name) => name.replaceAll(" ", "");
    if (all.some((f) => names(f, noSpaces).some((n) => names(font, noSpaces).includes(n)) && !names(f).some((n) => names(font).includes(n)))) return true;
    const family = all.filter((f) => f.families.some((name) => font.families.includes(name)));
    return family.some((f) => !isUsable(f) && !family.some((g) => isUsable(g) && g.weight === f.weight && g.slant === f.slant));
  };
  const system = {
    match: (pattern) => {
      const font = match(pattern);
      return font !== null && isUsable(font) ? font : null;
    },
    first: (fonts) => fonts.find((font) => isUsable(font) && has(font, character)),
  };
  const character = String.fromCodePoint(q.text.codePointAt(0));
  const named = (name, how = look(q)) => {
    if (name.toLowerCase() === "system-ui") return system.match("sans" + how);
    const font = system.match(escaped(name) + how);
    if (font === null) return null;
    const got = font.families.map((f) => f.toLowerCase()), wanted = name.toLowerCase();
    const isTwin = TWINS.some((t) => t.includes(wanted) && t.some((f) => got.includes(f)));
    return OF_FONTCONFIG.includes(wanted) || got.includes(wanted) || isTwin ? font : null;
  };
  const colour = () => {
    const font = system.match("emoji:scalable=true:color=true");
    return font !== null && font.color ? font : null;
  };
  const list = families(q.family), fonts = [];
  for (const { name: written, generic } of list) {
    const name = generic ? written.toLowerCase() : written;
    const own = generic ? undefined : project[name.toLowerCase()];
    if (own === undefined && hasNoRule(written, generic)) {
      // Any font tells that there is one.
      if (match(escaped(name) + look(q)) !== null) fonts.push(NO_RULE);
      continue;
    }
    const font = own ?? (!generic || name === "system-ui" ? named(name)
      : name === "emoji" ? colour()
      : name === "sans-serif" ? named("Arial") ?? system.match(escaped("sans-serif") + look(q))
      : name === "serif" ? named("Times New Roman") ?? system.match("serif" + look(q))
      : system.match(name + look(q)));
    if (font !== null) fonts.push(font);
  }
  const standard = named("Times New Roman") ?? (list.some((f) => f.generic && f.name.toLowerCase() !== "emoji") ? null : system.match("sans" + look(q)));
  if (standard !== null) fonts.push(standard);
  if (fonts.some((font) => font.file !== undefined && isMixed(font))) return UNSURE;
  const listed = fonts.find((font) => font === NO_RULE || has(font, character));
  if (fonts.slice(0, listed === undefined ? fonts.length : fonts.indexOf(listed)).some((font) => canMake(font, character, has))) return UNSURE;
  if (listed !== undefined) return listed === NO_RULE ? UNSURE : listed;
  const bold = q.weight >= 600, slanted = q.style === "italic";
  // For bold or slanted text, the first name of the list again, as it is without both. A generic name counts like one in quotes here.
  if ((bold || slanted) && !isEmoji(character) && list.length > 0 && project[list[0].name.toLowerCase()] === undefined) {
    const regular = named(list[0].name, REGULAR);
    if (regular !== null && has(regular, character)) return regular;
  }
  const other = (isEmoji(character) ? system.first(emoji) : undefined) ?? system.first(sorted);
  // The box for a missing character.
  if (other === undefined) return fonts[0] ?? null;
  // A font of the same family, if it is as bold and as slanted as the text. Other weights than bold count for nothing here.
  if (!bold && !slanted) return other;
  const styled = system.match(escaped(other.families[0]) + look(q));
  const fits = styled !== null && styled.families.some((f) => other.families.includes(f)) && (!bold || isBold(styled)) && (!slanted || isSlanted(styled)) && has(styled, character);
  if (fits && slanted && styled.unmarked) return UNSURE;
  return fits ? styled : other;
}
