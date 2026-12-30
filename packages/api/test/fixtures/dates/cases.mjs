// Dates and times as English text, in UTC. The texts in EXPECTED were written before Chrome was asked. Which parts there are
// is from ECMA-402 (https://tc39.es/ecma402/#sec-createdatetimeformat). Their order and what stands between them is left open there,
// so those are guesses from how dates are written in American English.
// PASS LINE: 0 texts of RANDOM and of KEPT may differ, among the options that we do not refuse. KEPT is made after the code is finished.

const at = (...parts) => Date.UTC(...parts);
const MONDAY = at(2026, 0, 5, 15, 4, 5);
const [DATE, TIME, BOTH] = ["toLocaleDateString", "toLocaleTimeString", "toLocaleString"];

/** [milliseconds, method, options, text] */
export const EXPECTED = [
  // Without options.
  [MONDAY, DATE, undefined, "1/5/2026"],
  [MONDAY, TIME, undefined, "3:04:05 PM"], // A guess: the space before PM is a common one, and not a narrow one.
  [MONDAY, BOTH, undefined, "1/5/2026, 3:04:05 PM"],
  [at(2026, 11, 31, 0, 0, 0), BOTH, undefined, "12/31/2026, 12:00:00 AM"],
  [at(2026, 11, 31, 12, 0, 0), TIME, undefined, "12:00:00 PM"],
  [NaN, DATE, undefined, "Invalid Date"],
  // A method adds its own parts if there are none of them.
  [MONDAY, DATE, { hour: "numeric" }, "1/5/2026, 3 PM"],
  [MONDAY, TIME, { month: "short" }, "Jan, 3:04:05 PM"],
  [MONDAY, TIME, { hour: "numeric", minute: "2-digit" }, "3:04 PM"],
  // One part.
  [MONDAY, BOTH, { month: "short" }, "Jan"],
  [MONDAY, BOTH, { month: "long" }, "January"],
  [MONDAY, BOTH, { month: "narrow" }, "J"],
  [MONDAY, BOTH, { month: "numeric" }, "1"],
  [MONDAY, BOTH, { month: "2-digit" }, "01"],
  [MONDAY, BOTH, { weekday: "long" }, "Monday"],
  [MONDAY, BOTH, { weekday: "short" }, "Mon"],
  [MONDAY, BOTH, { weekday: "narrow" }, "M"],
  [MONDAY, BOTH, { day: "numeric" }, "5"],
  [MONDAY, BOTH, { day: "2-digit" }, "05"],
  [MONDAY, BOTH, { year: "numeric" }, "2026"],
  [MONDAY, BOTH, { year: "2-digit" }, "26"],
  // Months as words.
  [MONDAY, DATE, { year: "numeric", month: "long", day: "numeric" }, "January 5, 2026"],
  [MONDAY, DATE, { year: "numeric", month: "short", day: "numeric" }, "Jan 5, 2026"],
  [MONDAY, DATE, { year: "numeric", month: "short", day: "2-digit" }, "Jan 05, 2026"],
  [MONDAY, DATE, { weekday: "long", year: "numeric", month: "long", day: "numeric" }, "Monday, January 5, 2026"],
  [MONDAY, DATE, { weekday: "short", month: "short", day: "numeric" }, "Mon, Jan 5"],
  [MONDAY, DATE, { month: "long", year: "numeric" }, "January 2026"],
  [MONDAY, DATE, { month: "short", day: "numeric" }, "Jan 5"],
  // Months as numbers.
  [MONDAY, DATE, { year: "numeric", month: "2-digit", day: "2-digit" }, "01/05/2026"],
  [MONDAY, DATE, { year: "2-digit", month: "numeric", day: "numeric" }, "1/5/26"],
  [MONDAY, DATE, { month: "numeric", day: "numeric" }, "1/5"],
  [MONDAY, DATE, { month: "2-digit", year: "numeric" }, "01/2026"],
  [MONDAY, DATE, { weekday: "short", year: "numeric", month: "numeric", day: "numeric" }, "Mon, 1/5/2026"],
  // Times. A guess: minutes and seconds have two digits as soon as there is something in front of them.
  [MONDAY, TIME, { hour: "2-digit", minute: "2-digit" }, "03:04 PM"],
  [MONDAY, TIME, { hour: "numeric" }, "3 PM"],
  [MONDAY, TIME, { hour: "numeric", minute: "numeric", second: "numeric" }, "3:04:05 PM"],
  [MONDAY, TIME, { minute: "2-digit", second: "2-digit" }, "04:05"],
  [MONDAY, TIME, { minute: "numeric", second: "numeric" }, "04:05"],
  [MONDAY, TIME, { hour12: false }, "15:04:05"],
  [MONDAY, TIME, { hour: "2-digit", minute: "2-digit", hour12: false }, "15:04"],
  [MONDAY, TIME, { hour12: true }, "3:04:05 PM"],
  // The one wrong guess: it was that midnight is 24 with hour12: false.
  [at(2026, 0, 5, 0, 4, 5), TIME, { hour12: false }, "00:04:05"],
  // Both. A guess: "at" if the month is written out, and a comma otherwise.
  [MONDAY, BOTH, { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }, "January 5 at 3:04 PM"],
  [MONDAY, BOTH, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, "Jan 5, 3:04 PM"],
  // The time zone that we have.
  [MONDAY, BOTH, { timeZone: "UTC" }, "1/5/2026, 3:04:05 PM"],
];

/** Every value of each option. */
const VALUES = {
  weekday: ["long", "short", "narrow"], year: ["numeric", "2-digit"], month: ["numeric", "2-digit", "long", "short", "narrow"], day: ["numeric", "2-digit"],
  hour: ["numeric", "2-digit"], minute: ["numeric", "2-digit"], second: ["numeric", "2-digit"], hour12: [true, false],
};
/** A fixed series, so that the page and the test have the same dates. The factors are those of our Math.random(). */
let state;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
const one = (list) => list[Math.floor(random() * list.length)];
const whole = (from, to) => from + Math.floor(random() * (to - from + 1));

function anyDate() {
  const date = new Date(0);
  const kind = random();
  date.setUTCFullYear(kind < 0.75 ? whole(1950, 2050) : kind < 0.95 ? whole(1, 9999) : whole(-300, 0), whole(0, 11), whole(1, 31));
  date.setUTCHours(random() < 0.2 ? one([0, 12]) : whole(0, 23), whole(0, 59), whole(0, 59), whole(0, 999));
  return date.getTime();
}
function anyOptions() {
  const options = {};
  // Half of them have only a date, and a quarter only a time.
  const kind = random();
  for (const name in VALUES) {
    const isTime = ["hour", "minute", "second", "hour12"].includes(name);
    if ((isTime && kind < 0.5) || (!isTime && kind >= 0.75)) continue;
    if (random() < 0.6) options[name] = one(VALUES[name]);
  }
  return options;
}
/** [milliseconds, method, options] */
function series(seed, count) {
  state = seed;
  return Array.from({ length: count }, () => [anyDate(), one([DATE, TIME, BOTH]), anyOptions()]);
}
export const RANDOM = series(20261231, 3000);
export const KEPT = series(30843, 3000);
