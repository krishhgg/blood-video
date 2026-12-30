// Numbers as English text. The texts in EXPECTED were written before Chrome was asked, from ECMA-402
// (https://tc39.es/ecma402/#sec-formatnumberstring) and, where that leaves a choice, as a guess that says so.
// PASS LINE: 0 texts of RANDOM and of KEPT may differ. KEPT was made after the code was finished.

/** [value, options, text] */
export const EXPECTED = [
  // Groups of three. At most three decimals, if nothing is asked for.
  [0, undefined, "0"],
  [999, undefined, "999"],
  [1000, undefined, "1,000"],
  [1234567.891, undefined, "1,234,567.891"],
  [-1234.5, undefined, "-1,234.5"],
  [0.1234, undefined, "0.123"],
  [0.1235, undefined, "0.124"],
  [1e21, undefined, "1,000,000,000,000,000,000,000"],
  [Number.MAX_SAFE_INTEGER, undefined, "9,007,199,254,740,991"],
  [1e-7, undefined, "0"],
  // A sign stays, also if nothing else is left.
  [-0, undefined, "-0"],
  [-0.0001, undefined, "-0"],
  [NaN, undefined, "NaN"],
  [Infinity, undefined, "∞"],
  [-Infinity, undefined, "-∞"],
  // Half of the last place goes away from zero. A guess: it is half in the shortest text of the number, and not in its exact value.
  [0.5, { maximumFractionDigits: 0 }, "1"],
  [1.5, { maximumFractionDigits: 0 }, "2"],
  [2.5, { maximumFractionDigits: 0 }, "3"],
  [-2.5, { maximumFractionDigits: 0 }, "-3"],
  [1.005, { maximumFractionDigits: 2 }, "1.01"],
  [1.045, { maximumFractionDigits: 2 }, "1.05"],
  [8.345, { maximumFractionDigits: 2 }, "8.35"],
  [999.995, { maximumFractionDigits: 2 }, "1,000"],
  // Zeros at the end.
  [5, { minimumFractionDigits: 2 }, "5.00"],
  [5.12345, { minimumFractionDigits: 2 }, "5.123"],
  [5.12345, { minimumFractionDigits: 4 }, "5.1235"],
  [5.1, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, "5.10"],
  [5.1, { minimumFractionDigits: 0, maximumFractionDigits: 2 }, "5.1"],
  [0.1, { maximumFractionDigits: 20 }, "0.1"],
  [1, { minimumFractionDigits: 20 }, "1.00000000000000000000"],
  // Groups that are switched off.
  [1234567, { useGrouping: false }, "1234567"],
  [1234567, { useGrouping: true }, "1,234,567"],
  // Other kinds of values.
  [1234567890123456789012n, undefined, "1,234,567,890,123,456,789,012"],
  [-5n, { minimumFractionDigits: 2 }, "-5.00"],
];
/** Options that throw a RangeError. */
export const WRONG = [{ minimumFractionDigits: 3, maximumFractionDigits: 2 }, { minimumFractionDigits: -1 }, { maximumFractionDigits: 101 }, { maximumFractionDigits: NaN }];

const OPTIONS = [undefined, { maximumFractionDigits: 0 }, { maximumFractionDigits: 1 }, { maximumFractionDigits: 2 }, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, { minimumFractionDigits: 1 }, { minimumFractionDigits: 5 }, { maximumFractionDigits: 6, useGrouping: false }, { maximumFractionDigits: 15 }];
/** A fixed series, so that the page and the test have the same numbers. The factors are those of our Math.random(). */
let state;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
/** Not 10 ** power: engines differ in its last digit, for example for 23. */
const ten = (power) => Number(`1e${power}`);
function anyNumber() {
  const sign = random() < 0.25 ? -1 : 1;
  const kind = random();
  if (kind < 0.3) return sign * Math.floor(random() * 1e8) / ten(Math.floor(random() * 8)); // Few digits, so it often ends in a 5.
  if (kind < 0.5) return sign * (Math.floor(random() * 1e5) * 10 + 5) / ten(Math.floor(1 + random() * 4)); // Always half of a place.
  if (kind < 0.7) return sign * random() * ten(Math.floor(random() * 12));
  if (kind < 0.85) return sign * random() * ten(Math.floor(random() * 40 - 15));
  return sign * Math.floor(random() * 1e9);
}
/** [value, options] */
function series(seed) {
  state = seed;
  return Array.from({ length: 3000 }, () => [anyNumber(), OPTIONS[Math.floor(random() * OPTIONS.length)]]);
}
export const RANDOM = series(20261230);
export const KEPT = series(911244);
