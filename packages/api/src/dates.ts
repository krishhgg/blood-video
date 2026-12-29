// Dates in UTC. The language reads and writes dates in the time zone of the computer, so a frame would depend on where it is made.
import { refuse } from "./problem.ts";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (value: number) => String(value).padStart(2, "0");
const year = (value: number) => (value < 0 ? `-${String(-value).padStart(4, "0")}` : String(value).padStart(4, "0"));

function dateText(date: Date): string {
  return `${DAYS[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${two(date.getUTCDate())} ${year(date.getUTCFullYear())}`;
}
function timeText(date: Date): string {
  return `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}:${two(date.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}
const orInvalid = (text: (date: Date) => string) =>
  function (this: Date): string {
    return Number.isNaN(this.getTime()) ? "Invalid Date" : text(this);
  };

// ---- Reading text. The engine never reads any, because engines read most forms as local time, and each in its own way.
// These are the forms of the language itself (ECMAScript, "Date Time String Format"), those that Date writes, and a few common
// ones whose meaning is clear. Without a zone the time is UTC. Any other text with a digit is refused.

const DAY_NAME = "(?:sun|mon|tue|wed|thu|fri|sat|sunday|monday|tuesday|wednesday|thursday|friday|saturday),? ";
const MONTH_NAME = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)";
const CLOCK = "(\\d{1,2}):(\\d\\d)(?::(\\d\\d)(?:\\.(\\d+))?)?(?: ([ap]m))?";
// Text in brackets says the zone again, as in "GMT-0700 (Pacific Daylight Time)". Without a zone before it, it may mean one, so it is refused.
const OFFSET = "[+-]\\d\\d:?\\d\\d";
const ZONE = `(?:((?<=\\d)(?:z|${OFFSET})| (?:z|[ecmp][sd]t|${OFFSET}|(?:utc|gmt)(?:${OFFSET})?))(?: ?\\([^()]*\\))?)?`;
const form = (pattern: string) => new RegExp(`^${pattern}$`, "i");

/** The date of each form, and which group is the year, the month and the day. */
const FORMS: [pattern: RegExp, year: number, month: number, day: number][] = [
  [form(`(\\d{4})-(\\d{1,2})-(\\d{1,2})(?:,? ${CLOCK}${ZONE})?`), 1, 2, 3],
  [form(`(\\d{4})/(\\d{1,2})/(\\d{1,2})(?:,? ${CLOCK}${ZONE})?`), 1, 2, 3],
  [form(`(\\d{1,2})/(\\d{1,2})/(\\d{4})(?:,? ${CLOCK}${ZONE})?`), 3, 1, 2],
  [form(`(?:${DAY_NAME})?${MONTH_NAME} (\\d{1,2}),? (\\d{4})(?:,? ${CLOCK}${ZONE})?`), 3, 1, 2],
  [form(`(?:${DAY_NAME})?(\\d{1,2}) ${MONTH_NAME},? (\\d{4})(?:,? ${CLOCK}${ZONE})?`), 3, 2, 1],
];
const ISO = form("(\\d{4}|[+-]\\d{6})(?:-(\\d\\d)(?:-(\\d\\d))?)?(?:T(\\d\\d):(\\d\\d)(?::(\\d\\d)(?:\\.(\\d+))?)?(z|[+-]\\d\\d:?\\d\\d)?)?");
/** Hours from UTC of the names in RFC 822. */
const ZONES: Record<string, number> = { est: -5, edt: -4, cst: -6, cdt: -5, mst: -7, mdt: -6, pst: -8, pdt: -7 };

/** Minutes from UTC, or null if there is no such zone. */
function offsetOf(zone: string): number | null {
  const named = ZONES[zone.trim().toLowerCase()];
  if (named !== undefined) return named * 60;
  const [, sign, hours, minutes] = /([+-])(\d\d):?(\d\d)$/.exec(zone) ?? [];
  if (sign === undefined) return 0;
  return Number(hours) < 24 && Number(minutes) < 60 ? (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) : null;
}

/** Milliseconds since 1970, NaN for a time that no Date can hold, or null if this is not one of the forms above. */
function read(given: string): number | null {
  const text = given.trim().replace(/\s+/g, " ");
  let found: (string | undefined)[] | null = ISO.exec(text);
  const iso = found !== null;
  // Engines do not read a time with a "T" if there is space around it.
  if (iso && found![4] !== undefined && text !== given) return null;
  let date = [found?.[1], found?.[2] ?? "1", found?.[3] ?? "1"];
  let clock = found?.slice(4) ?? [];
  if (iso) clock.splice(4, 0, undefined); // No "PM" in this form.
  else {
    for (const [pattern, ...places] of FORMS) {
      found = pattern.exec(text);
      if (found === null) continue;
      date = places.map((place) => found![place]);
      clock = found.slice(4);
      break;
    }
  }
  if (found === null || date[0] === "-000000") return null;
  const [years, day] = [Number(date[0]), Number(date[2])];
  const month = /^\d/.test(date[1]!) ? Number(date[1]) - 1 : MONTHS.findIndex((name) => name.toLowerCase() === date[1]!.slice(0, 3).toLowerCase());
  const [minutes, seconds] = [Number(clock[1] ?? 0), Number(clock[2] ?? 0)];
  const thousandths = Number((clock[3] ?? "").slice(0, 3).padEnd(3, "0"));
  let hours = Number(clock[0] ?? 0);
  if (clock[4] !== undefined) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (clock[4].toLowerCase() === "pm" ? 12 : 0);
  }
  const midnight = iso && hours === 24 && minutes + seconds === 0 && !/[1-9]/.test(clock[3] ?? ""); // The end of the day, in the form of the language only.
  if (month < 0 || month > 11 || (hours > 23 && !midnight) || minutes > 59 || seconds > 59) return null;
  // Engines read a year such as 0020 in other forms as 1920, 2020 or 20.
  if ((!iso || text !== given) && years < 100) return null;
  const offset = offsetOf(clock[5] ?? "z");
  if (offset === null) return null;
  const at = new Date(0);
  at.setUTCFullYear(years, month, day);
  if (!Number.isNaN(at.getTime()) && at.getUTCDate() !== day) return null; // February 30
  at.setUTCHours(hours, minutes, seconds, thousandths);
  // Beyond the first or last day that a Date can hold, V8 still reads a time whose zone brings it back, and QuickJS does not.
  // Both read the end of the day before the first one, which the steps above cannot.
  if (Number.isNaN(at.getTime()) && (offset !== 0 || midnight)) return null;
  at.setUTCMinutes(minutes - offset);
  return at.getTime();
}

function parse(text: string): number {
  // Tested with generated texts in V8 and QuickJS: a text without a digit is no date in any time zone. Libraries ask for this with isNaN().
  if (!/[0-9]/.test(text)) return NaN;
  return (
    read(text) ??
    refuse("browserGlobal", `the date ${JSON.stringify(text.length > 60 ? `${text.slice(0, 60)}…` : text)}`, "it is not in a form that means the same in every engine and time zone", 'Write it as "2020-06-01" or "2020-06-01T10:00:00Z".')
  );
}

/** What the language does with an object before it knows whether it stands for text or a number. */
function primitive(value: unknown): unknown {
  const isObject = (one: unknown) => (typeof one === "object" && one !== null) || typeof one === "function";
  if (!isObject(value)) return value;
  const object = value as Record<string | symbol, unknown>;
  const convert = object[Symbol.toPrimitive];
  const ways = convert === undefined || convert === null ? [object["valueOf"], object["toString"]] : [convert];
  for (const way of ways) {
    if (typeof way !== "function") continue;
    const result: unknown = Reflect.apply(way, value, convert === way ? ["default"] : []);
    if (!isObject(result)) return result;
  }
  throw new TypeError("Cannot convert object to primitive value");
}

type Parts = [year: number, month: number, ...rest: number[]];

/** Changes the engine's own dates to UTC, and returns the `Date` for projects. `clock` answers questions about the time now, and may give parts of a millisecond. */
export function utcDates(clock: (feature: string) => number): DateConstructor {
  const RealDate = Date;
  const shared = RealDate.prototype as unknown as Record<string, unknown>;
  for (const part of ["FullYear", "Month", "Date", "Day", "Hours", "Minutes", "Seconds", "Milliseconds"]) {
    shared[`get${part}`] = shared[`getUTC${part}`];
    if (part !== "Day") shared[`set${part}`] = shared[`setUTC${part}`];
  }
  const fullYear = (value: unknown) => {
    const whole = Math.trunc(Number(value));
    return whole >= 0 && whole <= 99 ? 1900 + whole : whole;
  };
  Object.assign(shared, {
    getTimezoneOffset(this: Date) {
      return Number.isNaN(this.getTime()) ? NaN : 0;
    },
    getYear(this: Date) {
      return this.getUTCFullYear() - 1900;
    },
    setYear(this: Date, value: unknown) {
      return this.setUTCFullYear(fullYear(value));
    },
    toString: orInvalid((date) => `${dateText(date)} ${timeText(date)}`),
    toDateString: orInvalid(dateText),
    toTimeString: orInvalid(timeText),
  });

  const valueOf = (args: unknown[]): unknown => {
    if (args.length === 0) return clock("new Date()");
    if (args.length > 1) return RealDate.UTC(...(args as Parts));
    const [given] = args;
    if (given instanceof RealDate) return given.getTime();
    const simple = primitive(given);
    return typeof simple === "string" ? parse(simple) : simple;
  };
  const known: Record<string | symbol, unknown> = { now: () => Math.trunc(clock("Date.now()")), parse: (text: unknown) => parse(String(text)) };
  const ours = new Proxy(RealDate, {
    construct: (target, args: unknown[], self) => Reflect.construct(target, [valueOf(args)], self) as object,
    apply: (target) => new target(clock("Date()")).toString(),
    get: (target, name, self) => (Object.hasOwn(known, name) ? known[name] : (Reflect.get(target, name, self) as unknown)),
  });
  shared["constructor"] = ours; // Or `new date.constructor(2020, 0, 1)` would be local time.
  return ours;
}
