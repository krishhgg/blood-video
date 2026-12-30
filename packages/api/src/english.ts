// Texts in English, as Chrome writes them with "en-US". Other languages are refused, because we have no words and rules for them.
// The steps are those of ECMA-402. What it leaves open is recorded in test/observed-numbers.json.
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
const PLAIN: Record<string, readonly unknown[]> = {
  localeMatcher: ["lookup", "best fit"], numberingSystem: ["latn"], style: ["decimal"], currency: [], currencyDisplay: [], currencySign: [], unit: [], unitDisplay: [],
  notation: ["standard"], compactDisplay: [], signDisplay: ["auto"], minimumIntegerDigits: [1], minimumSignificantDigits: [], maximumSignificantDigits: [],
  roundingIncrement: [1], roundingMode: ["halfExpand"], roundingPriority: ["auto"], trailingZeroDisplay: ["auto"],
};

/** https://tc39.es/ecma402/#sec-setnfdigitoptions, for decimals only. */
export function numberRules(options: unknown, feature: string): NumberRules {
  if (options === null) throw new TypeError("Cannot convert null to an object");
  const given = Object(options ?? {}) as Record<string, unknown>;
  for (const name in PLAIN) {
    const value = given[name];
    if (value !== undefined && !PLAIN[name]!.includes(value)) refuse("browserGlobal", `${name} of ${feature}`, "this option is not supported yet", "Build this part of the text yourself.");
  }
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
