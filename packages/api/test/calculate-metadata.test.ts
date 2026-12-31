// calculateMetadata of a composition: https://www.remotion.dev/docs/calculate-metadata
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, shuffled } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/metadata/src/index.jsx"));
const offer = (given: object) => `globalThis.bloodVideo = ${JSON.stringify(given)};`;
const open = (given: object = {}, realm = bareRealm()) => load(realm, `${offer(given)} ${script}`);
type Options = { props?: object; overrides?: object; time?: string };

/** The answer for the list, with what calculateMetadata() of this composition gave. */
async function list(composition: string, { props = {}, overrides, time }: Options = {}, realm = bareRealm()) {
  return ask(await open(time === undefined ? {} : { time }, realm), { kind: "list", composition, props: JSON.stringify(props), ...(overrides && { overrides: JSON.stringify(overrides) }) });
}
async function resolved(composition: string, options: Options = {}, realm = bareRealm()) {
  const result = await list(composition, options, realm);
  assert.ok(result.status === "compositions", JSON.stringify(result));
  return result.compositions.find(({ id }) => id === composition)!;
}
/** Opens a worker as the renderer does: with the finished values, and before anything of the project runs. */
async function worker(composition: string, options: Options = {}, realms = bareRealm) {
  const { metadata, diagnostics } = await resolved(composition, options, realms());
  assert.deepEqual(diagnostics.filter(({ severity }) => severity === "error"), []);
  assert.equal(typeof metadata, "string");
  const host = await open({ metadata, ...(options.time !== undefined && { time: options.time }) }, realms());
  const replayer = new Replayer();
  return async (frame: number) => {
    const result = await ask(host, { kind: "frame", composition, frame, props: JSON.stringify(options.props ?? {}) });
    assert.ok(result.status === "frame", JSON.stringify(result));
    assert.deepEqual(result.diagnostics.filter(({ severity }) => severity === "error"), []);
    return JSON.parse(replayer.apply(result.bytes).tree()[0]!.text!) as { frame: number; props: any; whole: any; defaultProps: any; input: any; config: any; calls: number };
  };
}
const size = { width: 64, height: 36, fps: 30, durationInFrames: 30 };
const none = { defaultCodec: null, defaultOutName: null, defaultVideoImageFormat: null, defaultPixelFormat: null, defaultProResProfile: null, defaultSampleRate: null };
const defaultProps = { title: "default", seconds: 2, deep: { list: [1] } };
const errors = async (composition: string, options?: Options) => {
  const result = await list(composition, options);
  const entry = result.status === "compositions" ? result.compositions.find(({ id }) => id === composition) : undefined;
  assert.equal(entry?.metadata, undefined);
  return [...result.diagnostics, ...(entry?.diagnostics ?? [])].filter(({ severity }) => severity === "error").map(({ code, feature, message }) => `${code} ${feature}: ${message}`);
};

test("a list without a composition says which ones calculate, and runs nothing", async () => {
  const result = await ask(await open(), { kind: "list" });
  assert.ok(result.status === "compositions");
  const byId = new Map(result.compositions.map((one) => [one.id, one]));
  assert.deepEqual(byId.get("Throws"), { id: "Throws", ...size, defaultProps, calculates: true, diagnostics: [] });
  assert.deepEqual(byId.get("Plain"), { id: "Plain", ...size, defaultProps, diagnostics: [] });
  assert.deepEqual([byId.get("Bare")!.calculates, byId.get("Bare")!.diagnostics], [true, []], "its numbers come from the function");
  assert.ok(result.compositions.every(({ metadata }) => metadata === undefined));
});

test("what it returns wins, and what it leaves out stays", async () => {
  const quickjs = await quickJsRealm();
  const other = await quickJsRealm();
  try {
    const realms = [quickjs, other];
    for (const make of [bareRealm, () => realms.shift()!]) {
      const { frame, props, config } = await (await worker("Numbers", { props: { seconds: 3 } }, make))(29);
      assert.deepEqual([frame, config, props], [29, { id: "Numbers", width: 200, height: 100, fps: 10, durationInFrames: 30, ...none }, { ...defaultProps, seconds: 3 }]);
    }
  } finally {
    quickjs.dispose();
    other.dispose();
  }
  for (const [id, changed] of [["Some", { durationInFrames: 7 }], ["Nothing", {}], ["Waits", { durationInFrames: 9 }], ["Continues", { durationInFrames: 4 }], ["Holds", { durationInFrames: 5 }], ["NoClass", { durationInFrames: 5 }], ["Null", {}], ["Undefined", {}], ["NullProps", { width: 70 }], ["Bare", { width: 65 }]] as const) {
    const { id: _, defaultProps: __, diagnostics, metadata, ...numbers } = await resolved(id);
    assert.deepEqual([numbers, diagnostics, typeof metadata], [{ ...size, ...changed }, [], "string"], id);
    const { config, props } = await (await worker(id))(3);
    assert.deepEqual([config, props], [{ id, ...size, ...changed, ...none }, id === "Bare" ? {} : defaultProps]);
  }
});

test("a frame after the calculated end is an error", async () => {
  const { metadata } = await resolved("Some");
  const host = await open({ metadata });
  const at = (frame: number) => ask(host, { kind: "frame", composition: "Some", frame, props: "{}" });
  assert.equal((await at(6)).status, "frame");
  assert.match((await at(7)).diagnostics[0]!.message, /it has no frame 7/);
});

test("the props that it returns take the place of all others", async () => {
  const given = { props: { title: "given" } };
  const { props, whole, defaultProps: defaults, input } = await (await worker("Props", given))(0);
  assert.deepEqual([props, whole, defaults, input], [{ title: "given!", deep: { list: [1] } }, { title: "given!", deep: { list: [1] } }, defaultProps, { title: "given" }]);
  assert.deepEqual((await (await worker("Fewer", given))(0)).props, { only: 1 });
  assert.deepEqual((await (await worker("Some", given))(0)).props, { ...defaultProps, title: "given" });
});

test("dates arrive as they were, and everything else as after JSON, with a warning for what is lost", async () => {
  for (const options of [{}, { time: "video" }]) assert.deepEqual((await (await worker("Kinds", options))(0)).props, JSON.parse('{"date":"date 5","list":["date",5,null,null,[],"date 6"],"nested":{"__proto__":1,"list":[["list"]],"date":"date 7"},"map":{},"set":{},"film":{"seconds":3},"far":[null,null,null]}'));
  const { diagnostics } = await resolved("Kinds");
  assert.deepEqual(diagnostics.map(({ code, severity, feature, message }) => `${severity} ${code} ${feature}: ${message.split(": ")[1]}`), ['warning BV3004 calculateMetadata() of <Composition id="Kinds">: props: props.map (Map), props.set (Set), props.film (Film), props.far[0] (NaN), props.far[1] (Infinity), props.far[2] (function), props.run (function)']);
});

test("what it changes in its props arrives, and what it changes in the default props does not", async () => {
  const { props, defaultProps: defaults } = await (await worker("Changes"))(0);
  assert.deepEqual([props, defaults], [{ ...defaultProps, title: "changed", deep: { list: [1, 9] } }, defaultProps]);
});

test("it gets the props, the default props, the id, a signal that never comes, and that this is a render", async () => {
  const given = { title: "given", more: 1 };
  const { props, calls } = await (await worker("Given", { props: given }))(0);
  assert.deepEqual(props, { given: { defaultProps, props: { ...defaultProps, ...given }, abortSignal: [false, "function"], compositionId: "Given", isRendering: true }, input: given, calls: 1 });
  assert.equal(calls, 0, "it does not run again for the frames");
});

test("a still can calculate its size and props, and also its length and rate", async () => {
  const { config, props } = await (await worker("Still"))(0);
  assert.deepEqual([config, props], [{ id: "Still", width: 20, height: 10, fps: 1, durationInFrames: 1, ...none }, { a: 1 }]);
  const long = await (await worker("LongStill"))(1);
  assert.deepEqual([long.frame, long.config], [1, { id: "LongStill", width: 10, height: 10, fps: 25, durationInFrames: 2, ...none }]);
});

test("formats reach useVideoConfig(), and a field that has no effect is a warning", async () => {
  const brief = async (id: string) => (await resolved(id)).diagnostics.map(({ code, severity, feature }) => `${severity} ${code} ${feature}`);
  const name = (id: string) => `warning BV3004 calculateMetadata() of <Composition id="${id}">`;
  assert.deepEqual(await brief("Formats"), ["defaultCodec", "defaultOutName", "defaultSampleRate"].map((field) => `${name("Formats")}: ${field}`));
  assert.deepEqual((await (await worker("Formats"))(0)).config, { id: "Formats", ...size, ...none, defaultCodec: "vp9", defaultOutName: "film", defaultSampleRate: 44100 });
  assert.deepEqual(await brief("Unknown"), [`${name("Unknown")}: colour`]);
});

test("whatever goes wrong in it is an error with its name", async () => {
  const all: Record<string, string | RegExp> = {
    Throws: "it threw an error: TypeError: no such film",
    Rejects: "it threw an error: Error: not found",
    Never: "the frame waits for this, and nothing is left that could finish it within 30 seconds or 2000 timers",
    List: "it must return an object, but returned a list",
    Getters: "it must return a plain object, but returned one with a class or prototype of its own (Meta)",
    Bases: "it must return a plain object, but returned one with a class or prototype of its own (Object)",
    Boxes: "these values cannot be passed to a render: props.number (Number), props.text (String), props.list[0] (Boolean), props.big (BigInt)",
    Zero: "durationInFrames must be a whole number above 0, but is 0",
    Half: "width must be a whole number above 0, but is 10.5",
    Text: "height must be a whole number above 0, but is a text",
    NoRate: "fps must be a number above 0, but is NaN",
    Missing: "durationInFrames must be a whole number above 0, but is undefined",
    Lost: "these values cannot be passed to a render: props.round.again.round (it contains itself), props.big[0] (bigint), props.date (a date that is not valid), props.own (Film)",
    BadCodec: "its defaultCodec is not valid: 1",
  };
  for (const [id, message] of Object.entries(all)) assert.deepEqual(await errors(id), [`${id === "Never" ? "BV3009" : "BV3010"} calculateMetadata() of <Composition id="${id}">: ${message}`], id);
  assert.deepEqual(await errors("NoFunction"), ['BV3010 <Composition id="NoFunction">: calculateMetadata must be a function, but is object']);
  assert.deepEqual(await errors("LostDefaults"), ['BV3010 <Composition id="LostDefaults">: these values cannot be passed to a render: defaultProps.f (function)']);
  const thrown = await list("Throws");
  assert.ok(thrown.status === "failed");
  assert.match(thrown.stack!, /no such film/);
});

test("a value that is wrong is only shown if it is a number, because a text can be a secret", async () => {
  const wrong = (kind: string, ...names: string[]) => names.map((name) => `${name} must be a whole number above 0, but is ${kind}`);
  const found = async (id: string) => (await resolved(id)).diagnostics.map(({ message, fix }) => [message, fix]);
  const secrets = await found("Secrets");
  assert.deepEqual(secrets.map(([message]) => message), ["its defaultSampleRate is not valid: a text", ...wrong("a text", "width", "height", "durationInFrames"), "fps must be a number above 0, but is a text"]);
  for (const [, fix] of secrets) assert.match(fix!, /^Pass a number for \w+, for example with Number\(\)\.$/);
  assert.deepEqual((await found("NoText")).map(([message]) => message), ["its defaultCodec is not valid: a value of the type object", ...wrong("a value of the type object", "width"), ...wrong("a list", "height")]);
});

test("an error in one composition does not stop another, and the next request goes on", async () => {
  const host = await open();
  const asked = (composition: string) => ask(host, { kind: "list", composition, props: "{}" });
  assert.equal((await asked("Throws")).status, "failed");
  for (const id of ["Some", "Waits", "Holds", "Some"]) {
    const result = await asked(id);
    assert.ok(result.status === "compositions");
    assert.deepEqual(result.compositions.flatMap(({ id, metadata }) => (metadata === undefined ? [] : [id])), [id]);
    assert.deepEqual(result.diagnostics, []);
  }
});

test("an id that is not there, or is there twice, runs nothing", async () => {
  for (const id of ["Nobody", "Twice"]) {
    const result = await ask(await load(bareRealm(), `globalThis.twice = true; ${script}`), { kind: "list", composition: id });
    assert.ok(result.status === "compositions");
    assert.ok(result.diagnostics.some(({ feature }) => feature === 'composition "Twice"'));
    assert.ok(result.compositions.every(({ metadata }) => metadata === undefined));
  }
});

test("options of the command win, also in a composition without the function", async () => {
  const overrides = { width: 500, durationInFrames: 12 };
  assert.deepEqual((await (await worker("Numbers", { overrides }))(11)).config, { id: "Numbers", width: 500, height: 100, fps: 10, durationInFrames: 12, ...none });
  const plain = await (await worker("Plain", { overrides, props: { title: "given" } }))(11);
  assert.deepEqual([plain.config, plain.props], [{ id: "Plain", ...size, ...overrides, ...none }, { ...defaultProps, title: "given" }]);
  assert.deepEqual(await errors("Plain", { overrides: { width: 0 } }), ['BV3010 <Composition id="Plain">: width must be a whole number above 0, but is 0']);
  assert.equal((await (await worker("Missing", { overrides }))(11)).config.durationInFrames, 12, "a number that is missing everywhere else");
  await assert.rejects(list("Plain", { overrides: { colour: 1 } }), /colour cannot be overridden/);
});

test("a frame without the finished values is an error, and never uses other numbers", async () => {
  const { metadata } = await resolved("Some");
  for (const given of [{}, { metadata }]) {
    const { status, diagnostics } = await ask(await open(given), { kind: "frame", composition: "Numbers", frame: 0, props: "{}" });
    assert.deepEqual([status, ...diagnostics.map(({ code, feature }) => `${code} ${feature}`)], ["frame", "BV3004 <Composition calculateMetadata>"]);
  }
  await assert.rejects(open({ metadata: 1 }), /bloodVideo\.metadata must be a text/);
});

test("the time in it is an error, or that of the first frame if the time follows the video", async () => {
  assert.match((await errors("Clock")).join(), /^BV3008 Date\.now\(\): /);
  const frame = await worker("Clock", { time: "video" });
  assert.equal((await frame(0)).props.at, Date.UTC(2026, 0, 1));
  const { diagnostics } = await list("Clock", { time: "video" });
  assert.match(diagnostics.map(({ code, message }) => `${code} ${message}`).join(), /the date is that of the video/);
  for (const id of ["Waits", "Continues", "Rejects"]) assert.deepEqual((await list(id, { time: "video" })).status, (await list(id)).status, id);
  assert.deepEqual((await errors("Never", { time: "video" })).length, 1);
});

test("1, 4 and 8 workers give the same frames in any order", async () => {
  const jobs = Array.from({ length: 24 }, (_, index) => index);
  for (const [count, order] of [[1, jobs], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => worker("Kinds")));
    const first = (await workers[0]!(0)).props;
    for (const [index, job] of order.entries()) {
      const { frame, props } = await workers[index % count]!(job);
      assert.deepEqual([frame, props], [job, first], `${count} workers`);
    }
  }
});

test("through connect(), warnings that no frame would tell again come first in the list", async () => {
  const realm = bareRealm();
  realm.run(`globalThis.setTimeout = (run) => void Promise.resolve().then(run); let project; let said = null; globalThis.bloodVideo = { time: "video", connect: (given) => void (project = given) }; ${script}`);
  await realm.runJobs();
  const call = async (request: string) => {
    realm.run(`said = null; project.compositions(${request}).then((list) => (said = list), (error) => (said = String(error)));`);
    for (let i = 0; i < 20 && realm.run("said === null") === "true"; i++) await realm.runJobs();
    return JSON.parse(realm.run("JSON.stringify(said)")) as { id?: string; width?: number; metadata?: string; stack?: null; diagnostics: { code: string; severity: string }[] }[];
  };
  const clock = await call('{ props: {}, composition: "Clock" }');
  assert.ok(clock[0]!.diagnostics.some(({ code, severity }) => code === "BV3033" && severity === "warning"), JSON.stringify(clock[0]));
  const some = await call('{ props: {}, composition: "Some", overrides: { width: 9 } }');
  const { width, metadata } = some.find(({ id }) => id === "Some")!;
  assert.deepEqual([width, (JSON.parse(metadata!) as { width: number }).width], [9, 9]);
});
