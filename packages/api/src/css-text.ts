// What CSS takes for white space and for a number. JavaScript takes more: `\s` and trim() also know a no-break space and others, which are
// letters in a name of CSS, and Number() reads "1.". So these are used wherever a value of CSS is read. The answers of a browser are in
// test/fixtures/strict/cases.mjs.

/** https://drafts.csswg.org/css-syntax-3/#whitespace, before a browser has made one sign of the ends of a line. For a regular expression. */
export const SPACE = String.raw`[\t\n\f\r ]`;
/** Any other sign. */
export const NO_SPACE = String.raw`[^\t\n\f\r ]`;
/** #consume-number: a digit has to follow the dot. */
export const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`;

const AROUND = new RegExp(`^${SPACE}+|${SPACE}+$`, "g");
const SPACES = new RegExp(`${SPACE}+`, "g");
/** Takes away the white space around it. */
export const trimmed = (text: string): string => text.replace(AROUND, "");
/** The words between white space. */
export const wordsIn = (text: string): string[] => text.split(SPACES).filter((one) => one !== "");
/** With one space for each run of white space, and none around it. */
export const withSingleSpaces = (text: string): string => wordsIn(text).join(" ");
const IMPORTANT = new RegExp(`${SPACE}*!${SPACE}*important${SPACE}*$`, "i");
export const isImportant = (text: string): boolean => text.includes("!") && IMPORTANT.test(text);
export const withoutImportant = (text: string): string => trimmed(text.replace(IMPORTANT, ""));
