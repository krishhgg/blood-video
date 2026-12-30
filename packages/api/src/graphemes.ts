// The characters of a text as a reader counts them: a flag or a letter with its accents is one. The rules are those of
// https://www.unicode.org/reports/tr29/#Grapheme_Cluster_Boundary_Rules, and the engine knows which character has which property.
// What Chrome does is recorded in test/observed-graphemes.json.
import { refuse } from "./problem.ts";

const EXTEND = String.raw`\p{Grapheme_Extend}\p{Emoji_Modifier}`;
const JOINER = String.raw`\u200d`;
/** What stays with the character before it. Two letters of Thai and Lao are named in table 2 of the report, then the marks of Devanagari with a width of their own. */
const TRAILING = String.raw`[${EXTEND}${JOINER}\u0e33\u0eb3\u0903\u093b\u093e-\u0940\u0949-\u094c\u094e\u094f]`;
const PICTURE = String.raw`\p{Extended_Pictographic}`;

/** Korean syllables are in the order of the Unicode Standard, section 3.12: every 28th one has no last consonant. */
function korean(): string {
  const [first, vowel, last] = [String.raw`[\u1100-\u115f\ua960-\ua97c]`, String.raw`[\u1160-\u11a7\ud7b0-\ud7c6]`, String.raw`[\u11a8-\u11ff\ud7cb-\ud7fb]`];
  const open = `[${Array.from({ length: 399 }, (_, at) => String.fromCharCode(0xac00 + at * 28)).join("")}]`;
  return `${first}*(?:${open}${vowel}*|${vowel}+|[\\uac00-\\ud7a3])${last}*|${first}+|${last}+`;
}
/** Consonants of Devanagari with a virama between them are one character, by rule GB9c. Both are in the names of https://www.unicode.org/charts/PDF/U0900.pdf. */
function hindi(): string {
  const [consonant, virama, mark] = [String.raw`[\u0915-\u0939\u0958-\u095f\u0978-\u097f]`, String.raw`\u094d`, String.raw`(?!\u200c)[${EXTEND}${JOINER}]`];
  return `${consonant}(?:(?:(?!${virama})${mark})*${virama}(?:${mark})*${consonant})*`;
}
function clusters(): RegExp {
  // The report also counts half of a surrogate pair here. Chrome does not: an accent after it stays with it.
  const control = String.raw`(?!${TRAILING})[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]`;
  const picture = `${PICTURE}(?:(?:(?!${JOINER})[${EXTEND}])*${JOINER}${PICTURE})*`;
  return new RegExp(String.raw`\r\n|${control}|(?:${picture}|\p{Regional_Indicator}{2}|${korean()}|${hindi()}|[^])${TRAILING}*`, "gu");
}

/**
 * What we refuse: marks with a width of their own, characters that hold on to the next one, scripts in which consonants join, and what
 * has no meaning in Unicode yet. For these the report needs lists that a regular expression does not have.
 */
const SCRIPTS = "Balinese Bengali Chakma Dives_Akuru Gujarati Javanese Kawi Kharoshthi Khmer Kirat_Rai Malayalam Masaram_Gondi Meetei_Mayek Myanmar Oriya Sharada Soyombo Sundanese Tai_Tham Telugu Tulu_Tigalari Zanabazar_Square";
const UNSUPPORTED = String.raw`(?!\p{Script=Devanagari})[\p{Mc}\p{Cn}\u0600-\u0605\u06dd\u070f\u0890\u0891\u08e2\u{110bd}\u{110cd}]`;

// Made when they are first needed, because most projects never ask.
let made: { all: RegExp; unsupported: RegExp } | undefined;

export function graphemes(text: string, feature: string): string[] {
  // Each of these is a character of its own.
  if (/^[ -~]*$/.test(text)) return text.split("");
  made ??= { all: clusters(), unsupported: new RegExp(`${UNSUPPORTED}|[${SCRIPTS.split(" ").map((script) => `\\p{Script=${script}}`).join("")}]`, "u") };
  const [found] = made.unsupported.exec(text) ?? [];
  if (found !== undefined) refuse("browserGlobal", `${feature} of a text with U+${found.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`, "we cannot tell yet where such a character begins and ends in this script", "Split the text yourself, and pass the parts in as a prop.");
  return text.match(made.all) ?? [];
}
