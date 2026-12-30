// Dates as English text, against what Chrome wrote. fixtures/dates has the cases and the script that asked it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
// Puts our toLocaleString() and Intl in place of those of Node.
import "../src/setup.ts";
import { problemsWhileLoading } from "../src/environment.ts";
import { refusalOf, takeNoted } from "../src/problem.ts";
// @ts-expect-error A plain script, because record.mjs gives it to Chrome too.
import { EXPECTED, KEPT, RANDOM } from "./fixtures/dates/cases.mjs";

type Method = "toLocaleString" | "toLocaleDateString" | "toLocaleTimeString";
type Options = Intl.DateTimeFormatOptions | undefined;
const expected = EXPECTED as [at: number, method: Method, options: Options, text: string][];
type Random = [at: number, method: Method, options: Intl.DateTimeFormatOptions][];
const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as { expected: string[]; same: boolean; random: string[] };
const [seen, kept] = [read("observed-dates.json"), read("observed-dates-kept.json")];
const MONDAY = new Date(Date.UTC(2026, 0, 5, 15, 4, 5));
const DATES = ["weekday", "year", "month", "day"] as const;

/** The options that we refuse, from the list in the README. */
function isRefused(method: Method, given: Intl.DateTimeFormatOptions): boolean {
  let { weekday, year, month, day, hour, minute, second } = given;
  if (method === "toLocaleDateString" && !(weekday || year || month || day)) year = month = day = "numeric";
  if (method === "toLocaleTimeString" && !(hour || minute || second)) hour = minute = second = "numeric";
  return Boolean((year && day && !month) || (weekday && (year || month) && !day) || (hour && second && !minute));
}

test("this is not Node's own text", () => {
  for (const name of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"] as const) {
    assert.doesNotMatch(Function.prototype.toString.call(MONDAY[name]), /native code/);
    assert.equal(MONDAY[name].name, name);
  }
  assert.throws(() => MONDAY.toLocaleString("de"), /only English/);
  takeNoted();
});
test("what was written down before the recording is what Chrome writes, and what we write", () => {
  assert.deepEqual(expected.map(([, , , text]) => text), seen.expected);
  assert.deepEqual(expected.map(([at, method, options]) => new Date(at)[method]("en-US", options)), seen.expected);
});
test("3000 random dates, and 3000 that were made after the code was finished", () => {
  assert.deepEqual([seen.random.length, kept.random.length], [3000, 3000]);
  const wrong: unknown[] = [];
  const texts = [...seen.random, ...kept.random];
  let refused = 0;
  for (const [index, [at, method, options]] of ([...RANDOM, ...KEPT] as Random).entries()) {
    if (isRefused(method, options)) {
      assert.throws(() => new Date(at)[method]("en-US", options), (error: Error) => refusalOf(error)?.code === "BV3007" && / without /.test(error.message));
      refused++;
      continue;
    }
    if (new Date(at)[method]("en-US", options) !== texts[index]) wrong.push([at, method, options, texts[index]]);
    // The recorder has compared these two in Chrome.
    if (DATES.some((name) => name in options) && new Intl.DateTimeFormat("en-US", options).format(at) !== new Date(at).toLocaleDateString("en-US", options)) wrong.push([at, "format", options]);
  }
  assert.deepEqual(wrong, []);
  assert.ok(seen.same);
  assert.ok(refused > 0 && refused < 2400, `${refused} refused`);
  takeNoted();
});
test("options that are not supported are named, and wrong values are a RangeError", () => {
  const refused: [Intl.DateTimeFormatOptions, string][] = [
    [{ timeZone: "Europe/Berlin" }, "timeZone"], [{ dateStyle: "long" }, "dateStyle"], [{ timeStyle: "short" }, "timeStyle"], [{ hourCycle: "h23" }, "hourCycle"], [{ era: "short" }, "era"],
    [{ timeZoneName: "short" }, "timeZoneName"], [{ fractionalSecondDigits: 3 }, "fractionalSecondDigits"], [{ dayPeriod: "long" }, "dayPeriod"], [{ calendar: "buddhist" }, "calendar"], [{ numberingSystem: "arab" }, "numberingSystem"],
  ];
  for (const [options, name] of refused) assert.throws(() => MONDAY.toLocaleString("en-US", options), (error: Error) => refusalOf(error)?.code === "BV3007" && error.message.startsWith(`${name} of Date.toLocaleString()`));
  assert.throws(() => MONDAY.toLocaleDateString("en-US", { month: "big" as never }), RangeError);
  assert.throws(() => MONDAY.toLocaleDateString("en-US", null as never), TypeError);
  takeNoted();
});
test("values and ways to call it", () => {
  const { format } = Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC", era: undefined });
  assert.deepEqual([format(MONDAY), format(+MONDAY), format(0)], ["Jan 5", "Jan 5", "Jan 1"]);
  assert.equal(new Intl.DateTimeFormat("en-US").format(MONDAY), "1/5/2026");
  assert.throws(() => format(NaN), RangeError);
  assert.equal(new Date(NaN).toLocaleTimeString("en-US", { hour: "numeric" }), "Invalid Date");
  assert.throws(() => Date.prototype.toLocaleString.call({} as never), TypeError);
  assert.deepEqual(takeNoted(), []);
});
test("a call that names no language is English, with one warning for each kind of call", () => {
  const before = problemsWhileLoading().length;
  for (let i = 0; i < 3; i++) assert.deepEqual([MONDAY.toLocaleDateString(), MONDAY.toLocaleString("default", { month: "short" }), MONDAY.toLocaleTimeString([], { hour: "numeric" }), Intl.DateTimeFormat().format(MONDAY)], ["1/5/2026", "Jan", "3 PM", "1/5/2026"]);
  const found = problemsWhileLoading().slice(before);
  assert.deepEqual(found.map(({ code, severity, feature }) => [code, severity, feature]), ["Date.toLocaleDateString()", "Date.toLocaleString()", "Date.toLocaleTimeString()", "Intl.DateTimeFormat()"].map((name) => ["BV3008", "warning", name]));
});
