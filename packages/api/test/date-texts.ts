// Texts that a project may turn into a date: known forms, and the same with spaces, comments, other case and odd separators mixed in.
const KNOWN = [
  "2020-06-01", "2020-06", "2020", "2020-06-01T10:00", "2020-06-01T10:00:00.5", "2020-06-01T10:00Z", "2020-06-01T10:00:00+02:00", "2020-06-01T24:00", "2020T10:00", "2020-06T10:00Z", "+012020-06-01T10:00", "0050-01-01",
  "2020-06-01 10:00", "2020-06-01 10:00-0500", "2020-06-01 10:00 PST", "2020-6-1", "2020-06-01, 10:00:00 AM", "2020/6/1 5:06 PM", "6/1/2020", "12/31/2020, 11:59:59 PM",
  "June 1, 2020", "Jun 1 2020 10:00", "Jun 1 2020 10:00 EST", "May 31, 2020 12:00 AM", "1 June 2020 10:00 GMT+0200", "31 Dec 2020", "Mon, 01 Jun 2020 10:00:00 GMT", "Monday, June 1, 2020", "Mon Jun 01 2020 10:00:00 GMT-0700 (Pacific Daylight Time)",
];
const ODD = [
  " 2020-06-01 ", " 2020-06 ", " 2020 ", "2020-06-01 10:00 (UTC)", "Jun 1, 2020 10:00 (PST)", "2020-06-01 (GMT)", "(UTC) 2020-06-01 10:00", "2020-06-01t10:00:00", "2020-06-01T10:00:00z", "2020-02-30", "2020-13-01", "2020-06-01T25:00", "2020-06-01 10:60",
  "Jun 1 2020 13:00 PM", "2020-06-01T10:00+25:00", "2020-06-01T10:00+00:60", "2020-06-01T10:00:60Z", "2020-06-01 0:00 AM", "2020-06-01 24:00", "2020-06-01T24:00:00.0001Z", "2020-06-01T24:00:00.000Z", "-271821-04-19T24:00:00Z", "-271821-04-19T23:00:00-02:00", "-271821-04-20T00:00+01:00", "+275760-09-13T01:00:00+01:00", "+275760-09-13T00:00Z", "-000000-01-01T00:00Z", "+275760-09-13T00:00:00.001Z", "1/2/20", "Jun 1 0020", "5", "", "nonsense", "Invalid Date", "10:00", "June 2020", "2020-06-01T10", "2020.06.01", "20200601", "1591005600000", "2020-W23-1", "today",
];

/** A fixed series, so that a failure can be repeated. */
function series(state: number) {
  const below = (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * limit);
  };
  return { below, pick: <T>(items: readonly T[]) => items[below(items.length)]! };
}

// Everything that engines look for in a date, but no digit from 0 to 9. The digits of other scripts are here too.
const PIECES = [
  ..."TZtz+-:/.,;()[]'\"\\_ \t\n\r\u00a0\u2212\u2013\ufeff\0", "((", "))", "()", "Jan", "february", "MAR", "Apr", "may", "Dec", "Mon", "sunday", "GMT", "utc", "UT", "Z", "EST", "pdt", "MEZ", "AM", "pm", "T:", "::", "--", "+:", "\u0662\u0660\u0662\u0660", "\uff12\uff10", "\u00b2",
  "today", "now", "nonsense", "Invalid Date", "null", "undefined", "NaN", "Infinity", "-Infinity", "true", "[object Object]", "hello world", "e", "x", "\u00e9", "\u{1f600}", "\ud83d",
];
export function textsWithoutDigits(count: number): string[] {
  const { below, pick } = series(19700101);
  // "2020-06-01" in the digits of every other script.
  const zeros = Array.from({ length: 0x1ffff }, (_, code) => code).filter((code) => code > 0x7f && /\p{Nd}/u.test(String.fromCodePoint(code)) && !/\p{Nd}/u.test(String.fromCodePoint(code - 1)));
  const scripts = zeros.map((zero) => "2020-06-01".replace(/\d/g, (digit) => String.fromCodePoint(zero + Number(digit))));
  const texts = ["", ...scripts, ...PIECES, ...PIECES.flatMap((a) => PIECES.map((b) => a + b))];
  while (texts.length < count) texts.push(Array.from({ length: 3 + below(8) }, () => pick(PIECES)).join(pick(["", "", " ", "-"])));
  return texts;
}

export function dateTexts(count: number): string[] {
  const { below, pick } = series(20200601);
  const place = (text: string, added: string, from = below(text.length + 1), length = 0) => text.slice(0, from) + added + text.slice(from + length);
  const changes: ((text: string) => string)[] = [
    (text) => pick([" ", "  ", "\t", "\n", "\u00a0"]) + text,
    (text) => text + pick([" ", "  ", "\t"]),
    (text) => text.replace(" ", pick(["  ", "\t", ", ", "", "T", "t", " \n "])),
    (text) => text + pick([" (UTC)", "(PST)", " (Z)", " (+02:00)", " ()", " ((GMT))"]),
    (text) => place(text, pick(["(UTC)", " (PST) ", "(", ")", " (GMT+2) "])),
    (text) => text.toLowerCase(),
    (text) => text.toUpperCase(),
    (text) => text.replaceAll(pick(["-", "/", ":", " ", ","]), pick(["-", "/", ".", " ", ":", ",", "\u2212"])),
    (text) => place(text, "", below(text.length), 1),
    (text) => place(text, pick(["0", "1", "2", "9", "+", "-", "Z", "T", "."])),
    (text) => text + pick([" UTC", " GMT", "Z", " Z", "+02:00", " +0200", " -0730", " PDT", " EDT", " MEZ", " +2", " GMT+2", " UT", " A"]),
  ];
  const texts = [...KNOWN, ...ODD];
  while (texts.length < count) {
    let text = pick(KNOWN);
    for (let times = 1 + below(3); times > 0; times--) text = pick(changes)(text);
    texts.push(text);
  }
  return texts;
}
