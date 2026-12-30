// Order of names in English, for printable ASCII characters. EXPECTED was written before Chrome was asked. That there are levels
// (first the letters, then small and capital ones) is from the Unicode Collation Algorithm, https://unicode.org/reports/tr10/.
// The order of the 95 characters among themselves is not written down here: Chrome is asked for it (CHARACTERS).
// PASS LINE: 0 of RANDOM and of KEPT may differ. KEPT is made after the code is finished.

/** [a, b, options, result] */
export const EXPECTED = [
  ["a", "b", undefined, -1],
  ["b", "a", undefined, 1],
  ["a", "a", undefined, 0],
  ["", "a", undefined, -1],
  ["", "", undefined, 0],
  // Small before capital, but only if everything else is the same.
  ["a", "A", undefined, -1],
  ["A", "b", undefined, -1],
  ["Ab", "aB", undefined, 1],
  ["aB", "Ab", undefined, -1],
  ["A", "ab", undefined, -1],
  // Signs count, and come before digits, and digits before letters.
  ["-", "1", undefined, -1],
  ["1", "a", undefined, -1],
  ["a b", "ab", undefined, -1],
  ["a-b", "ab", undefined, -1],
  ["_a", "a", undefined, -1],
  ["index.ts", "index.test.ts", undefined, 1],
  // Digits one by one, or as numbers.
  ["file10", "file2", undefined, -1],
  ["file10", "file2", { numeric: true }, 1],
  ["file2", "file10", { numeric: true }, -1],
  ["file2a", "file2b", { numeric: true }, -1],
  ["1.10", "1.9", { numeric: true }, 1],
  ["a1b2", "a1b10", { numeric: true }, -1],
  // A guess: zeros in front change nothing.
  ["file02", "file2", { numeric: true }, 0],
  ["file02", "file2", undefined, -1],
  ["0", "00", { numeric: true }, 0],
  ["12345678901234567890", "12345678901234567891", { numeric: true }, -1],
  // Sensitivity. Without accents, "accent" is as "base", and "case" as "variant".
  ["a", "A", { sensitivity: "base" }, 0],
  ["a", "A", { sensitivity: "accent" }, 0],
  ["a", "A", { sensitivity: "case" }, -1],
  ["a", "A", { sensitivity: "variant" }, -1],
  ["a", "b", { sensitivity: "base" }, -1],
  ["README.md", "readme.md", { sensitivity: "base", numeric: true }, 0],
];
export const CHARACTERS = Array.from({ length: 95 }, (_, at) => String.fromCharCode(32 + at));

const OPTIONS = [undefined, { numeric: true }, { sensitivity: "base" }, { numeric: true, sensitivity: "base" }, { sensitivity: "case" }, { sensitivity: "accent" }, { numeric: true, sensitivity: "variant" }, { numeric: true, sensitivity: "case" }];
/** A fixed series, so that the page and the test have the same names. The factors are those of our Math.random(). */
let state;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
const one = (list) => list[Math.floor(random() * list.length)];
const text = (from, most) => Array.from({ length: Math.floor(random() * (most + 1)) }, () => one(from)).join("");

/** Two names that are often nearly the same, because only those ask for the later levels. */
function pair() {
  const from = one([CHARACTERS, [..."abAB"], [..."aA019"], [..."aAbB-_. 0129"], [..."file.tsxFILE0123456789"]]);
  const a = text(from, 8);
  const kind = random();
  if (kind < 0.3) return [a, text(from, 8)];
  const at = Math.floor(random() * (a.length + 1));
  if (kind < 0.5) return [a, a.slice(0, at) + text(from, 2) + a.slice(at)];
  if (kind < 0.7) return [a, a.slice(0, at) + text(from, 1) + a.slice(at + 1)];
  if (kind < 0.85) return [a, Array.from(a, (c) => (random() < 0.5 ? c.toUpperCase() : c.toLowerCase())).join("")];
  return [a, a.replace(/\d+/g, (digits) => (random() < 0.5 ? `0${digits}` : digits)) + text(from, 1)];
}
/** [a, b, options] */
function series(seed, count) {
  state = seed;
  return Array.from({ length: count }, () => [...pair(), one(OPTIONS)]);
}
export const RANDOM = series(20270101, 6000);
export const KEPT = series(5702887, 6000);
