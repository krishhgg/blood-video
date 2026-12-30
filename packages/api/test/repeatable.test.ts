// The same frame on every computer: dates in UTC, no language settings, no real random values, and nothing left over from a frame that failed.
import "./with-temporal.ts";
import { runJobs } from "./plain-engine.ts";
import { dateTexts, textsWithoutDigits } from "./date-texts.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { Component, type ComponentType, createElement as h, Fragment, lazy, type ReactNode, Suspense, useEffect, useState } from "react";

process.env["TZ"] = "America/Los_Angeles"; // Far from UTC. What a date says must not show it.
const RealDate = runInNewContext("Date") as DateConstructor; // The engine's own.
const { ask, frame, Replayer, shuffled } = await import("./engine-host.ts");
const { cancelRender, Composition, continueRender, delayRender, registerRoot, useCurrentFrame } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { takeNoted } = await import("../src/problem.ts");
const host = { engine, runJobs };

/** Runs in here, and in a Node that is untouched and whose time zone is UTC. */
const DATES = `(() => {
  const texts = ["2020-06-01", "2020-06", "2020", "2020-06-01T10:00", "2020-06-01T10:00:00.5", "2020-06-01T10:00Z", "2020-06-01T10:00:00+02:00", "2020-06-01 10:00", "2020-06-01 10:00-0500",
    "June 1, 2020", "Jun 1 2020 10:00", "1 June 2020 10:00 GMT+0200", "Mon, 01 Jun 2020 10:00:00 GMT", "6/1/2020", "2020/6/1 5:06 PM", "Jun 1 2020 10:00 EST", "nonsense", "", "+012020-06-01T10:00", "Mon Jun 01 2020 10:00:00 GMT-0700 (Pacific Daylight Time)"];
  const dates = [...texts.map((text) => new Date(text)), new Date(2020, 0, 1), new Date(2020, 5), new Date(99, 11, 31, 23, 59, 59, 999), new Date(2020, 12, 0), new Date(2020, NaN), new Date(-1, 0, 1), new Date(0), new Date(8.64e15), new Date(8.64e15 + 1), new Date(undefined), new Date(null), new Date(new Date(2020, 5, 1)), new Date(true), new Date({ valueOf: () => 5 }), new Date({ valueOf: () => null }), new Date({ [Symbol.toPrimitive]: (hint) => hint === "default" ? 7 : "no" }), new Date({ [Symbol.toPrimitive]: null, valueOf: () => ({}), toString: () => "2020" }), new Date({ toString: () => "2020-06-01T10:00" }), new Date(["2020-06-01T10:00"])];
  const reads = ["getFullYear", "getMonth", "getDate", "getDay", "getHours", "getMinutes", "getSeconds", "getMilliseconds", "getTimezoneOffset", "getYear", "toString", "toDateString", "toTimeString", "toUTCString", "toJSON", "getTime"];
  const writes = [["setFullYear", 2021, 1, 28], ["setMonth", 14, 1], ["setDate", 0], ["setHours", 25, 61, 61, 1001], ["setMinutes", -1], ["setSeconds", 3600], ["setMilliseconds", -1], ["setYear", 95], ["setYear", 2095]];
  return JSON.stringify([
    texts.map((text) => Date.parse(text)),
    dates.map((date) => reads.map((name) => String(date[name]()))),
    writes.map(([name, ...values]) => { const date = new Date(2020, 0, 31, 12); return [date[name](...values), date.toString()]; }),
    \`\${new Date(2020, 0, 1)}\`, new Date(2020, 0, 1) + 1, new (new Date(0).constructor)(2020, 0, 1).getTime(), new (class extends Date {})(2020, 0, 1).getTime(),
    Date.UTC(2020, 0, 1), Date.length, Date.name, new Date(0) instanceof Date, Object.prototype.toString.call(new Date(0)),
  ]);
})()`;

test("dates are what they are on a computer whose time zone is UTC", () => {
  const theirs = execFileSync(process.execPath, ["-p", DATES], { env: { ...process.env, TZ: "UTC" }, encoding: "utf8" });
  assert.deepEqual(JSON.parse((0, eval)(DATES) as string), JSON.parse(theirs));
});

const TEXTS = dateTexts(20_000);
const refusedOr = (run: () => number) => {
  try {
    return run();
  } catch (error) {
    assert.equal((error as Error).name, "Refusal");
    return "refused";
  }
};
test("what a text means as a date never depends on the time zone, and is what the engine reads in UTC", () => {
  const READ = `let text = ""; process.stdin.on("data", (part) => (text += part)).on("end", () => console.log(JSON.stringify(JSON.parse(text).map((one) => String(Date.parse(one))))));`;
  const theirs = JSON.parse(execFileSync(process.execPath, ["-e", READ], { input: JSON.stringify(TEXTS), env: { ...process.env, TZ: "UTC" }, encoding: "utf8", maxBuffer: 1e8 })) as string[];
  const zone = process.env["TZ"];
  const raw = new Set<number>();
  let read = 0;
  try {
    for (const TZ of ["UTC", "America/Los_Angeles", "Asia/Kolkata", "Pacific/Kiritimati"]) {
      process.env["TZ"] = TZ;
      raw.add(RealDate.parse("2020-06-01 10:00"));
      for (const [i, text] of TEXTS.entries()) {
        const parsed = refusedOr(() => Date.parse(text));
        assert.equal(refusedOr(() => new Date(text).getTime()), parsed);
        if (parsed === "refused") continue;
        read++;
        assert.equal(String(parsed), theirs[i], `${JSON.stringify(text)} in ${TZ}`);
      }
    }
  } finally {
    process.env["TZ"] = zone;
    takeNoted();
  }
  assert.equal(raw.size, 4, "the engine itself reads four different times");
  assert.ok(read > 4 * 5000 && read < 4 * 10_000, `${read} read`);
});
test("a text that may mean different times is refused", () => {
  for (const text of ["2020-06-01 10:00 (UTC)", "Jun 1, 2020 10:00 (PST)", "2020-02-30", "1/2/20", "5", "today 5", " 2020-06-01T10:00", "2020-06-01 10:00 MEZ", "2020-06-01 0:00 AM", "2020-06-01 13:00 PM", "2020-06-01 24:00", "2020-06-01T10:00:60Z", "2020-06-01T10:00+00:60", "2020-06-01T24:00:00.0001Z", "2020-06-01T24:01Z", "-271821-04-19T24:00:00Z", "-271821-04-19T23:00:00-02:00", "+275760-09-13T01:00:00+01:00"]) assert.throws(() => new Date(text), { name: "Refusal" }, text);
  assert.equal(new Date(" 2020-06 ").getTime(), RealDate.UTC(2020, 5));
  assert.equal(new Date("2020-06-01T24:00:00.000Z").getTime(), RealDate.UTC(2020, 5, 2));
  assert.equal(new Date("+275760-09-13T00:00Z").getTime(), 8.64e15);
  for (const text of ["+275760-09-13T00:00:00.001Z", "-271821-04-20T00:00+01:00"]) assert.ok(Number.isNaN(new Date(text).getTime()), text);
  takeNoted();
});
test("a text without a digit is an invalid date and no error, as in the engine in every time zone", () => {
  const zone = process.env["TZ"];
  const texts = textsWithoutDigits(20_000);
  try {
    for (const TZ of ["UTC", "America/Los_Angeles", "Asia/Kolkata", "Pacific/Kiritimati"]) {
      process.env["TZ"] = TZ;
      for (const text of texts) assert.ok(Number.isNaN(RealDate.parse(text)) && Number.isNaN(Date.parse(text)) && Number.isNaN(new Date(text).getTime()), JSON.stringify(text));
    }
  } finally {
    process.env["TZ"] = zone;
  }
  assert.deepEqual(takeNoted(), []);
});
test("an object that is neither text nor a number is an error, as in the language", () => {
  assert.throws(() => new Date({ valueOf: () => ({}), toString: () => ({}) } as never), TypeError);
});
test("Temporal is gone, because it has a clock and time zones of its own", () => assert.ok(!("Temporal" in globalThis)));

const using = (run: () => unknown) => () => h("p", null, String(run()));
const refused: Record<string, [run: () => unknown, code: string, feature: string]> = {
  Uuid: [() => crypto.randomUUID(), "BV3008", "crypto.randomUUID()"],
  Bytes: [() => crypto.getRandomValues(new Uint8Array(4)), "BV3008", "crypto.getRandomValues()"],
  Subtle: [() => crypto.subtle, "BV3007", "crypto.subtle"],
  IntlDate: [() => new Intl.DateTimeFormat("fr").format(new Date(0)), "BV3007", 'Intl.DateTimeFormat() for "fr"'],
  IntlZone: [() => new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone, "BV3007", "Intl.DateTimeFormat().resolvedOptions"],
  IntlNumber: [() => new Intl.NumberFormat("de-DE"), "BV3007", 'Intl.NumberFormat() for "de-DE"'],
  IntlCurrency: [() => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }), "BV3007", "style of Intl.NumberFormat()"],
  IntlParts: [() => new Intl.NumberFormat("en-US").formatToParts(1), "BV3007", "Intl.NumberFormat().formatToParts"],
  IntlStatic: [() => Intl.NumberFormat.supportedLocalesOf("en"), "BV3007", "Intl.NumberFormat.supportedLocalesOf"],
  LongText: [() => new Intl.NumberFormat("en-US").format("1234567890.123456789" as never), "BV3007", "Intl.NumberFormat().format() of a text"],
  IntlPlural: [() => new Intl.PluralRules("en"), "BV3007", "Intl.PluralRules"],
  OldLanguage: [() => Intl.getCanonicalLocales("iw"), "BV3007", 'Intl.getCanonicalLocales("iw")'],
  CloneDate: [() => structuredClone({ at: new Date(0) }), "BV3007", "structuredClone() of an object of a class"],
  ChildCount: [() => document.childNodes.length, "BV3007", "document.childNodes.length"],
  FirstChild: [() => document.childNodes[0], "BV3007", "document.childNodes.0"],
  ChildList: [() => Object.keys(document.childNodes), "BV3007", "the list of what is in document.childNodes"],
  CloneChildren: [() => structuredClone(document.childNodes), "BV3007", "the list of what is in document.childNodes"],
  MakesElement: [() => document.createElement("p"), "BV3007", "document.createElement"],
  LooksForAll: [() => document.all, "BV3007", "document.all"],
  NumberText: [() => (1234.5).toLocaleString("fr"), "BV3007", 'Number.toLocaleString() for "fr"'],
  ListText: [() => [1, 2].toLocaleString("fr"), "BV3007", 'Number.toLocaleString() for "fr"'],
  BytesText: [() => new Uint8Array(1).toLocaleString("fr"), "BV3007", 'Number.toLocaleString() for "fr"'],
  BigIntText: [() => 1234n.toLocaleString("en-GB"), "BV3007", 'BigInt.toLocaleString() for "en-GB"'],
  DateText: [() => new Date(0).toLocaleDateString("en-GB"), "BV3007", 'Date.toLocaleDateString() for "en-GB"'],
  DateZone: [() => new Date(0).toLocaleTimeString("en-US", { timeZone: "Asia/Tokyo" }), "BV3007", "timeZone of Date.toLocaleTimeString()"],
  DateWord: [() => new Date("2020-02-30"), "BV3007", 'the date "2020-02-30"'],
  Compare: [() => "a".localeCompare("b", "sv"), "BV3007", 'String.localeCompare() for "sv"'],
  CompareAccent: [() => "a".localeCompare("ä", "en"), "BV3007", "String.localeCompare() of a text with other characters than those of ASCII"],
  IntlOrder: [() => new Intl.Collator("en", { caseFirst: "upper" }), "BV3007", "caseFirst of Intl.Collator()"],
  Upper: [() => "i".toLocaleUpperCase(), "BV3007", "String.toLocaleUpperCase()"],
};

test("a package that only looks at document learns what it would learn in a browser", () => {
  takeNoted();
  assert.deepEqual([document.compatMode, typeof document.childNodes], ["CSS1Compat", "object"]);
  assert.deepEqual(takeNoted(), []);
});

/** Fails in frame 0, in a timer. */
const inTimer = (run: () => void) => () => {
  const f = useCurrentFrame();
  const [handle] = useState(() => delayRender("held"));
  useEffect(() => {
    if (f === 0) {
      setTimeout(run, 10);
      setInterval(() => {}, 5);
    } else continueRender(handle);
  }, [f, handle]);
  return h("p", null, f);
};
const failing: Record<string, [run: () => void, code: string, message: RegExp]> = {
  TimerThrows: [() => { throw new TypeError("boom"); }, "BV3001", /TypeError: boom/],
  TimerCancels: [() => cancelRender("no data"), "BV3002", /no data/],
  TimerRandom: [() => void Math.random(), "BV3008", /differs between runs/],
};

class Boundary extends Component<{ children?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render = () => (this.state.failed ? h("b", null, "caught") : this.props.children);
}
const Sometimes = () => {
  const f = useCurrentFrame();
  if (f % 4 === 1) throw new Error("a mistake of the project");
  return h("p", null, f);
};
/** Its clean-up runs after its frame is over. */
const Leaves = () => {
  useEffect(() => () => void Math.random(), []);
  return null;
};
const Caught = () => h(Fragment, null, h(Boundary, null, h(Sometimes)), h("i", null, useCurrentFrame()), h(Leaves));

// A new lazy component for each frame and start, so that nothing is ready from an earlier test.
const lazies = new Map<string, ComponentType>();
const lazyFor = (key: string): ComponentType => {
  const known = lazies.get(key) ?? lazy(() => new Promise<{ default: ComponentType }>((resolve) => void setTimeout(() => resolve({ default: () => h("p", null, "loaded") }), 40)));
  lazies.set(key, known);
  return known;
};
const Lazy = ({ start }: { start: number }) => {
  const f = useCurrentFrame();
  return h("div", null, h("i", null, f), h(Suspense, { fallback: f % 2 === 0 ? null : "wait" }, h("b", null, "beside"), f > 2 && h(lazyFor(`${start} ${Math.floor(f / 3)}`))));
};
const never = lazy(() => new Promise<never>(() => {}));
const Never = () => h(Suspense, { fallback: null }, h(never));

const size = { width: 6, height: 4, fps: 30, durationInFrames: 9 };
const scenes: Record<string, ComponentType<never>> = {
  ...Object.fromEntries(Object.entries(refused).map(([id, [run]]) => [id, using(run)])),
  ...Object.fromEntries(Object.entries(failing).map(([id, [run]]) => [id, inTimer(run)])),
  Caught, Lazy, Never,
  Empty: () => h("", null, "oops"),
  Plain: () => h("p", null, "plain"),
};
registerRoot(() => Object.entries(scenes).map(([id, component]) => h(Composition, { key: id, id, component: component as ComponentType, ...size })));

const replayer = new Replayer();
const show = (id: string, at: number, props = {}) => ask(host, { kind: "frame", composition: id, props: JSON.stringify(props), frame: at });
async function tree(id: string, at: number, props = {}) {
  const { bytes, diagnostics } = await frame(host, id, at, props);
  assert.deepEqual(diagnostics, []);
  return JSON.stringify(replayer.apply(bytes).tree());
}

for (const [id, [, code, feature]] of Object.entries(refused)) {
  test(`${feature} is refused: ${id}`, async () => {
    const result = await show(id, 0);
    assert.equal(result.status, "failed");
    assert.deepEqual(result.diagnostics.map((found) => [found.code, found.severity, found.feature]), [[code, "error", feature]]);
    assert.notEqual(result.diagnostics[0]!.fix, "");
  });
}

for (const [id, [, code, message]] of Object.entries(failing)) {
  test(`${id}: a frame that fails in a timer leaves nothing behind`, async () => {
    for (const next of [id, "Plain"]) {
      const result = await show(id, 0, { next });
      assert.equal(result.status, "failed");
      assert.deepEqual(result.diagnostics.map((found) => found.code), [code]);
      assert.match(result.diagnostics[0]!.message, message);
      assert.match(await tree(next, 1, { next }), next === id ? /"text":"1"/ : /plain/);
    }
  });
}

test("after a caught error the next frame starts afresh", async () => {
  const all = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const fresh = new Map<number, string>();
  for (const f of all) fresh.set(f, await tree("Caught", f, { start: f }));
  assert.match(fresh.get(1)!, /caught/);
  assert.match(fresh.get(2)!, /"text":"2".*"text":"2"/);
  for (const [start, order] of [all, all.toReversed(), shuffled([...all, ...all])].entries()) for (const f of order) assert.equal(await tree("Caught", f, { order: start }), fresh.get(f), `frame ${f}`);
});

test("a frame waits for what a <Suspense> hides, in every order", async () => {
  const all = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  for (const [start, order] of [all, all.toReversed(), shuffled([...all, ...all])].entries()) {
    for (const f of order) {
      const text = await tree("Lazy", f, { start });
      assert.equal(text.includes("loaded"), f > 2, `frame ${f}`);
      assert.ok(text.includes("beside") && !text.includes("wait") && !text.includes("display"), text);
    }
  }
});

test("a <Suspense> that waits for ever is an error", async () => {
  const result = await show("Never", 0);
  assert.deepEqual([result.status, result.diagnostics.map(({ code, feature }) => [code, feature])], ["failed", [["BV3009", "a component that is loading"]]]);
});

test("an element without a name is an error", async () => {
  const result = await show("Empty", 0);
  assert.deepEqual([result.status, result.diagnostics.map(({ code, feature }) => [code, feature])], ["failed", [["BV3004", "an element without a name"]]]);
});
