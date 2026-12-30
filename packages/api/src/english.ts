// Texts in English, as Chrome writes them with "en-US". Other languages are refused, because we have no words and rules for them.
// The steps are those of ECMA-402. What it leaves open is recorded in test/observed-numbers.json, observed-dates.json and observed-sorting.json.
import { refuse } from "./problem.ts";

const ONLY_ENGLISH = "only English texts are supported, as in en-US";
type Warn = (feature: string) => void;

/** Refuses every language but English. Calls `warn` if the project leaves it to the computer. */
export function checkLanguage(locales: unknown, feature: string, warn: Warn): void {
  // A browser takes the first one that it knows, and it knows English.
  const first: unknown = Array.isArray(locales) ? (locales as unknown[])[0] : locales;
  // "default" is no language, so a browser takes that of the computer. shadcn/ui writes it.
  if (first === undefined || first === "default") return warn(feature);
  if (typeof first === "string" && /^en(-us)?$/i.test(first)) return;
  refuse("browserGlobal", `${feature} for ${typeof first === "string" ? `"${first}"` : `a ${first === null ? "null" : typeof first}`}`, ONLY_ENGLISH, 'Use "en-US", or build the text yourself.');
}

export interface NumberRules {
  least: number;
  most: number;
  grouped: boolean;
}
/** The options that ECMA-402 knows, and the only values that change nothing here. Every other name is ignored, as in a browser. */
type Plain = Record<string, readonly unknown[]>;
function optionsOf(options: unknown, plain: Plain, feature: string): Record<string, unknown> {
  if (options === null) throw new TypeError("Cannot convert null to an object");
  const given = Object(options ?? {}) as Record<string, unknown>;
  for (const name in plain) {
    const value = given[name];
    if (value !== undefined && !plain[name]!.includes(value)) refuse("browserGlobal", `${name} of ${feature}`, "this option is not supported yet", "Build this part of the text yourself.");
  }
  return given;
}
const PLAIN_NUMBER: Plain = {
  localeMatcher: ["lookup", "best fit"], numberingSystem: ["latn"], style: ["decimal"], currency: [], currencyDisplay: [], currencySign: [], unit: [], unitDisplay: [],
  notation: ["standard"], compactDisplay: [], signDisplay: ["auto"], minimumIntegerDigits: [1], minimumSignificantDigits: [], maximumSignificantDigits: [],
  roundingIncrement: [1], roundingMode: ["halfExpand"], roundingPriority: ["auto"], trailingZeroDisplay: ["auto"],
};

/** https://tc39.es/ecma402/#sec-setnfdigitoptions, for decimals only. */
export function numberRules(options: unknown, feature: string): NumberRules {
  const given = optionsOf(options, PLAIN_NUMBER, feature);
  const digits = (name: string): number | undefined => {
    if (given[name] === undefined) return undefined;
    const value = Number(given[name]);
    if (!(value >= 0 && value <= 100)) throw new RangeError(`${name} value is out of range.`);
    return Math.floor(value);
  };
  let least = digits("minimumFractionDigits");
  let most = digits("maximumFractionDigits");
  if (least === undefined) least = Math.min(0, most ?? 0);
  else if (most === undefined) most = Math.max(3, least);
  most ??= 3;
  if (least > most) throw new RangeError("maximumFractionDigits value is out of range.");
  const { useGrouping } = given;
  if (![undefined, true, false, "auto", "always"].includes(useGrouping as string)) refuse("browserGlobal", `useGrouping of ${feature}`, "only true and false are supported here", "Use true or false.");
  return { least, most, grouped: useGrouping !== false };
}

/** Rounds the shortest text of a number, and not its exact value: 1.005 is 1.01 with two decimals. Half goes away from zero. */
export function numberText(value: number | bigint, { least, most, grouped }: NumberRules): string {
  if (Number.isNaN(value)) return "NaN";
  const sign = value < 0 || Object.is(value, -0) ? "-" : "";
  if (value === Infinity || value === -Infinity) return `${sign}∞`;
  // As in 12.5, 1e+21 or 1.5e-7.
  const [, whole = "", part = "", power = "0"] = /^-?(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value))!;
  let digits = whole + part;
  /** Where the point is among the digits. */
  let point = whole.length + Number(power);
  if (point < 0) [digits, point] = ["0".repeat(-point) + digits, 0];
  digits = digits.padEnd(point, "0");
  const end = point + most;
  if (digits.length > end) {
    const isUp = digits[end]! >= "5";
    digits = digits.slice(0, end);
    if (isUp) {
      const next = String(BigInt(`1${digits}`) + 1n);
      // "1" was in front, so that zeros stay. It is a 2 if there is one more digit now.
      if (next[0] === "2") [digits, point] = [`1${next.slice(1)}`, point + 1];
      else digits = next.slice(1);
    }
  }
  const before = digits.slice(0, point).replace(/^0+(?=\d)/, "") || "0";
  const after = digits.slice(point).replace(/0+$/, "").padEnd(least, "0");
  return sign + (grouped ? before.replace(/\B(?=(\d{3})+$)/g, ",") : before) + (after === "" ? "" : `.${after}`);
}

// ---- Dates and times, in UTC

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NUMBERS = ["numeric", "2-digit"] as const;
const WORDS = ["long", "short", "narrow"] as const;
const DATE_PARTS = { weekday: WORDS, year: NUMBERS, month: [...NUMBERS, ...WORDS], day: NUMBERS } as const;
const TIME_PARTS = { hour: NUMBERS, minute: NUMBERS, second: NUMBERS } as const;
const PARTS = { ...DATE_PARTS, ...TIME_PARTS };
type Part = keyof typeof PARTS;
export type DateRules = { [P in Part]?: (typeof PARTS)[P][number] } & { hour12: boolean };
const PLAIN_DATE: Plain = {
  localeMatcher: ["lookup", "best fit"], calendar: ["gregory"], numberingSystem: ["latn"], timeZone: ["UTC"], hourCycle: [], era: [], dayPeriod: [],
  fractionalSecondDigits: [], timeZoneName: [], formatMatcher: ["basic", "best fit"], dateStyle: [], timeStyle: [],
};

/** https://tc39.es/ecma402/#sec-createdatetimeformat. A method for dates adds a date if no part of one is asked for, and one for times a time. */
export function dateRules(options: unknown, kind: "date" | "time" | "any", feature: string): DateRules {
  const given = optionsOf(options, PLAIN_DATE, feature);
  const rules: DateRules = { hour12: given["hour12"] === undefined || Boolean(given["hour12"]) };
  for (const name in PARTS) {
    if (given[name] === undefined) continue;
    const value = String(given[name]);
    if (!(PARTS[name as Part] as readonly string[]).includes(value)) throw new RangeError(`Value ${value} out of range for ${feature} options property ${name}`);
    Object.assign(rules, { [name]: value });
  }
  const has = (parts: object) => Object.keys(parts).some((name) => name in rules);
  if (kind === "any" ? !has(PARTS) : !has(kind === "date" ? DATE_PARTS : TIME_PARTS)) {
    if (kind !== "time") Object.assign(rules, { year: "numeric", month: "numeric", day: "numeric" });
    if (kind !== "date") Object.assign(rules, { hour: "numeric", minute: "numeric", second: "numeric" });
  }
  // Browsers have no form for these either. They write "2026 (day: 5)" or "3 PM (second: 5)", and not in the same way for all values.
  const { weekday, year, month, day, hour, minute, second } = rules;
  const lack = (what: string, missing: string) => refuse("browserGlobal", `${what} without ${missing} in ${feature}`, "there is no usual way to write this in English", `Ask for the ${missing} too, or build the text yourself.`);
  if (year && day && !month) lack("year and day", "month");
  if (weekday && (year || month) && !day) lack(`weekday and ${month ? "month" : "year"}`, "day");
  if (hour && second && !minute) lack("hour and second", "minute");
  return rules;
}

/** The order of the parts and what stands between them is recorded: test/observed-dates.json. */
export function englishDate(date: Date, { weekday, year, month, day, hour, minute, second, hour12 }: DateRules): string {
  const number = (value: number, style: string) => (style === "2-digit" ? String(value % 100).padStart(2, "0") : String(value));
  const word = (name: string, style: string) => (style === "long" ? name : name.slice(0, style === "short" ? 3 : 1));
  const isWord = month !== undefined && month !== "numeric" && month !== "2-digit";
  const fullYear = date.getUTCFullYear();
  // The year before 1 is 1 too, namely 1 BC.
  const years = year && number(fullYear > 0 ? fullYear : 1 - fullYear, year);
  const months = month && (isWord ? word(MONTHS[date.getUTCMonth()]!, month) : number(date.getUTCMonth() + 1, month));
  const days = day && number(date.getUTCDate(), day);
  const weekdays = weekday && word(DAYS[date.getUTCDay()]!, weekday);
  const joined = (parts: (string | undefined)[], between: string) => parts.filter((part) => part !== undefined).join(between);

  let dates = !isWord ? joined([months, days, years], "/") : joined([joined([months, days], " "), years], days ? ", " : " ");
  if (weekdays) dates = month ? `${weekdays}, ${dates}` : joined([days, weekdays], " ");

  const hours = date.getUTCHours();
  const clock: string[] = [];
  if (hour) clock.push(hour12 ? number(hours % 12 || 12, hour) : number(hours, "2-digit"));
  // Two digits, except for one that stands alone.
  const alone = !hour && !(minute && second);
  if (minute) clock.push(number(date.getUTCMinutes(), alone ? "numeric" : "2-digit"));
  if (second) clock.push(number(date.getUTCSeconds(), alone ? "numeric" : "2-digit"));
  const times = clock.join(":") + (hour && hour12 ? (hours < 12 ? " AM" : " PM") : "");
  if (dates === "" || times === "") return dates + times;
  const onlyWeekday = weekday && !month && !day && hour && (minute || hour12);
  return `${dates}${month === "long" ? " at " : onlyWeekday ? " " : ", "}${times}`;
}

// ---- The order of names, for printable ASCII characters. The levels are those of https://unicode.org/reports/tr10/.

/** The order of the characters as Chrome has it, from test/observed-sorting.json. A small letter and its capital are at the same place. */
const ORDER = " _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz";
const ZERO = ORDER.indexOf("0");
/** Our own limit. We have not tried longer numbers in a browser. */
const MOST_DIGITS = 100;
const PLAIN_SORT: Plain = { localeMatcher: ["lookup", "best fit"], usage: ["sort"], collation: ["default"], caseFirst: ["false"], ignorePunctuation: [false] };

export interface SortRules {
  numeric: boolean;
  /** Whether a small letter and its capital differ. */
  cased: boolean;
}
/** https://tc39.es/ecma402/#sec-intl.collator */
export function sortRules(options: unknown, feature: string): SortRules {
  const given = optionsOf(options, PLAIN_SORT, feature);
  const sensitivity = given["sensitivity"] === undefined ? "variant" : String(given["sensitivity"]);
  if (!["base", "accent", "case", "variant"].includes(sensitivity)) throw new RangeError(`Value ${sensitivity} out of range for ${feature} options property sensitivity`);
  return { numeric: Boolean(given["numeric"]), cased: sensitivity === "case" || sensitivity === "variant" };
}

/** The places of the characters. A number is the place of 0, how many digits it has without zeros in front, and these digits. */
function places(text: string, numeric: boolean, feature: string): number[] {
  if (/[^ -~]/.test(text)) refuse("browserGlobal", `${feature} of a text with other characters than those of ASCII`, "only the order of plain English letters, digits and signs is supported", "Sort by a key of your own, or sort the list before the render.");
  const found: number[] = [];
  for (const part of text.toLowerCase().match(numeric ? /\d+|\D/g : /./g) ?? []) {
    if (part.length > MOST_DIGITS) refuse("browserGlobal", `${feature} of a number with more than ${MOST_DIGITS} digits`, "this is not supported", "Compare it as a bigint.");
    const digits = numeric && /\d/.test(part) ? part.replace(/^0+/, "") : null;
    if (digits !== null) found.push(ZERO, digits.length);
    for (const one of digits ?? part) found.push(ORDER.indexOf(one));
  }
  return found;
}
export function compareNames(a: string, b: string, { numeric, cased }: SortRules, feature: string): number {
  const [ours, theirs] = [places(a, numeric, feature), places(b, numeric, feature)];
  for (let i = 0; i < ours.length && i < theirs.length; i++) if (ours[i] !== theirs[i]) return ours[i]! < theirs[i]! ? -1 : 1;
  if (ours.length !== theirs.length) return ours.length < theirs.length ? -1 : 1;
  if (!cased) return 0;
  // Now both have the same letters. The first one that is small in one text and a capital in the other decides, and the small one is first.
  const [letters, others] = [a.replace(/[^a-z]/gi, ""), b.replace(/[^a-z]/gi, "")];
  return letters === others ? 0 : letters > others ? -1 : 1;
}
