// getInputProps(). Docs, get-input-props: the props of the command line, for the root component too.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, Replayer, shuffled } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/input-props/src/index.jsx"));
const offer = (props: unknown) => `globalThis.asksEarly = true; globalThis.bloodVideo = { inputProps: ${JSON.stringify(JSON.stringify(props))} };`;
/** `early` are the props that the host gives before the bundle loads. */
async function viewer(realm = bareRealm(), early?: object) {
  const host = await load(realm, early === undefined ? script : `${offer(early)} ${script}`);
  const replayer = new Replayer();
  const show = async (composition: string, at: number, props: object) => JSON.parse(replayer.apply((await frame(host, composition, at, props)).bytes).tree()[0]!.text!) as unknown;
  const lengths = async (props?: object) => {
    const result = await ask(host, props === undefined ? { kind: "list" } : { kind: "list", props: JSON.stringify(props) });
    assert.ok(result.status === "compositions");
    return result.compositions.map(({ durationInFrames }) => durationInFrames);
  };
  return { show, lengths };
}

test("components and the root component get the props of the request", async () => {
  const quickjs = await quickJsRealm();
  try {
    for (const { show, lengths } of [await viewer(), await viewer(quickjs)]) {
      assert.deepEqual(await lengths(), [30, 30, 30, 30]);
      assert.deepEqual(await lengths({ seconds: 2 }), [60, 60, 60, 60], "other props, another list");
      assert.deepEqual(await lengths({}), [30, 30, 30, 30]);
      // Without the default props of the composition, which only the component gets.
      assert.deepEqual(await show("Values", 45, { seconds: 2, title: "given" }), [45, 60, "given", { seconds: 2, title: "given" }]);
      assert.deepEqual(await show("Values", 5, {}), [5, 30, "default", {}]);
      assert.deepEqual(await show("Remembers", 5, { title: "a" }), { title: "a" });
      assert.deepEqual(await show("Remembers", 5, { title: "b" }), { title: "b" });
    }
  } finally {
    quickjs.dispose();
  }
});

test("at the top of a module it is an error that says where to call it", () => {
  assert.throws(() => bareRealm().run(`globalThis.asksEarly = true; ${script}`), /BV3003: getInputProps\(\) while the project loads: .*not known yet.*inside a component/);
});

test("1, 4 and 8 workers give the same frames in any order, also if a component changes the object", async () => {
  const props = { list: [1, 2], title: "given" };
  const jobs = Array.from({ length: 24 }, (_, index) => index);
  for (const [count, order] of [[1, jobs], [1, shuffled(jobs)], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    for (const [index, job] of order.entries()) {
      const { show } = workers[index % count]!;
      if (job % 2 === 0) assert.deepEqual(await show("Changes", job, props), [{ list: [1, 2, 3], title: "changed" }, props], `${count} workers`);
      else assert.deepEqual(await show("Values", job, props), [job, 30, "given", props], `${count} workers`);
    }
  }
});

test("a host that gives the props before the bundle loads makes them known at the top of a module", async () => {
  const quickjs = await quickJsRealm();
  try {
    const given = { seconds: 2, list: [1, 2] };
    for (const { show, lengths } of [await viewer(bareRealm(), given), await viewer(quickjs, given)]) {
      assert.deepEqual(await lengths(), [60, 60, 60, 60], "a list without props has them too");
      assert.deepEqual(await show("Early", 3, given), [given, given]);
      assert.deepEqual(await show("Changes", 3, given), [{ seconds: 2, list: [1, 2, 3], title: "changed" }, given]);
      assert.deepEqual(await show("Early", 4, given), [given, given]);
    }
    assert.deepEqual(await (await viewer(bareRealm(), {})).show("Early", 0, {}), [{}, {}], "none were given");
  } finally {
    quickjs.dispose();
  }
});

test("then a request with other props is refused, and the next one goes on", async () => {
  const { show, lengths } = await viewer(bareRealm(), { a: 1, b: 2 });
  const refused = /other props than bloodVideo\.inputProps/;
  await assert.rejects(show("Early", 0, { a: 2, b: 2 }), refused);
  await assert.rejects(show("Early", 0, {}), refused);
  await assert.rejects(lengths({ b: 2, a: 1 }), refused, "a project can see the order of the names");
  assert.deepEqual(await show("Early", 0, { a: 1, b: 2 }), [{ a: 1, b: 2 }, { a: 1, b: 2 }]);
});

test("the text may be written in any way, and must be an object", async () => {
  const host = await load(bareRealm(), `globalThis.bloodVideo = { inputProps: '{ "a" : 1.0 }' }; ${script}`);
  assert.equal((await ask(host, { kind: "list", props: '{"a":1}' })).status, "compositions");
  assert.equal((await ask(host, { kind: "list", props: '{ "a": 1 }' })).status, "compositions");
  for (const bad of ["{ a: 1 }", "'[1]'", "'null'", "'1'", "null"]) {
    assert.throws(() => bareRealm().run(`globalThis.bloodVideo = { inputProps: ${bad} }; ${script}`), /must be the JSON text of an object/, bad);
  }
});

test("props of a request that are no object are refused, and the next request goes on", async () => {
  const host = await load(bareRealm(), script);
  for (const props of ["null", "[1]", "1", '"a"', "{", ""]) {
    await assert.rejects(ask(host, { kind: "list", props }), /The props of a request must be the JSON text of an object/, props);
    await assert.rejects(ask(host, { kind: "frame", composition: "Values", frame: 0, props }), /must be the JSON text of an object/, props);
  }
  assert.equal((await ask(host, { kind: "list", props: "{}" })).status, "compositions");
});

test("props that are no text are refused, also null, and a frame needs them", async () => {
  for (const code of [script, `globalThis.bloodVideo = { inputProps: "{}" }; ${script}`]) {
    const host = await load(bareRealm(), code);
    const values = { kind: "frame", composition: "Values", frame: 0 };
    for (const props of [null, 1, {}, undefined]) {
      if (props !== undefined) await assert.rejects(ask(host, { kind: "list", props } as never), /The props of a request must be the JSON text of an object/, String(props));
      await assert.rejects(ask(host, { ...values, props } as never), /The props of a request must be the JSON text of an object/, String(props));
    }
    // Nothing has changed: the frame that was there goes on.
    assert.equal((await ask(host, { ...values, props: "{}" } as never)).status, "frame");
    await assert.rejects(ask(host, values as never), /must be the JSON text of an object/);
    assert.equal((await ask(host, { ...values, frame: 1, props: "{}" } as never)).status, "frame");
    assert.equal((await ask(host, { kind: "list" })).status, "compositions");
  }
});

test("every field of a request is read once, so what was checked is what is drawn", async () => {
  // Started in the realm itself, because the helper sends a request as text, and that has no getters.
  const changing = (fields: Record<string, [unknown, unknown]>) =>
    `bloodVideo.start({ ${Object.entries(fields).map(([name, [first, later]]) => `get ${name}() { reads.push("${name}"); return reads.filter((one) => one === "${name}").length === 1 ? ${JSON.stringify(first)} : ${JSON.stringify(later)}; }`).join()} })`;
  const first = '{"title":"first"}';
  const early = `globalThis.asksEarly = true; globalThis.bloodVideo = { inputProps: ${JSON.stringify(first)} };`;
  for (const before of ["", early]) {
    const realm = bareRealm();
    const host = await load(realm, `globalThis.reads = []; ${before} ${script}`);
    const replayer = new Replayer();
    const finish = () => ask({ ...host, engine: { ...host.engine, start: () => {} } }, { kind: "list" });
    // The second one begins late, because the tree of the first has to go before.
    for (const [composition, at] of [["Values", 3], ["Remembers", 4], ["Values", 5]] as const) {
      realm.run(`reads = []; ${changing({ kind: ["frame", "list"], composition: [composition, "Changes"], props: [first, '{"title":"second"}'], frame: [at, 9] })}; ""`);
      const result = await finish();
      assert.ok(result.status === "frame");
      assert.deepEqual(JSON.parse(replayer.apply(result.bytes).tree()[0]!.text!), composition === "Values" ? [at, 30, "first", { title: "first" }] : { title: "first" });
      assert.equal(realm.run("reads.sort().join()"), "composition,frame,kind,props");
    }
    realm.run(`reads = []; ${changing({ kind: ["list", "frame"], props: [first, "[]"] })}; ""`);
    assert.equal((await finish()).status, "compositions");
    assert.equal(realm.run("reads.sort().join()"), "kind,props");
  }
});

test("bloodVideo.inputProps is read once", async () => {
  const realm = bareRealm();
  const host = await load(realm, `globalThis.reads = 0; globalThis.bloodVideo = { get inputProps() { return ++globalThis.reads === 1 ? '{"a":1}' : '{"a":2}'; } }; ${script}`);
  assert.equal(realm.run("reads"), "1");
  assert.equal((await ask(host, { kind: "list", props: '{"a":1}' })).status, "compositions");
});

test("the text of early props is written anew, so -0 is 0 and a number that is too large is null", async () => {
  const host = await load(bareRealm(), `globalThis.asksEarly = true; globalThis.bloodVideo = { inputProps: '{"a":-0,"b":1e999}' }; ${script}`);
  const result = await frame(host, "Early", 0, { a: 0, b: null });
  assert.deepEqual(JSON.parse(new Replayer().apply(result.bytes).tree()[0]!.text!), [{ a: 0, b: null }, { a: 0, b: null }]);
});

test("1, 4 and 8 workers give the same frames in any order when a module has read the props", async () => {
  const props = { list: [1, 2], title: "given" };
  const jobs = Array.from({ length: 24 }, (_, index) => index);
  for (const [count, order] of [[1, jobs], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer(bareRealm(), props)));
    for (const [index, job] of order.entries()) {
      const { show } = workers[index % count]!;
      if (job % 2 === 0) assert.deepEqual(await show("Changes", job, props), [{ list: [1, 2, 3], title: "changed" }, props], `${count} workers`);
      else assert.deepEqual(await show("Early", job, props), [props, props], `${count} workers`);
    }
  }
});

test("through connect(), a call with other props rejects, and the next one goes on", async () => {
  const realm = bareRealm();
  const offered = `globalThis.asksEarly = true; globalThis.setTimeout = (run) => void Promise.resolve().then(run); let project; const said = [];
    globalThis.bloodVideo = { inputProps: '{"a":1}', connect: (given) => void (project = given) };`;
  realm.run(`${offered} ${script}`);
  await realm.runJobs();
  realm.run(`(async () => {
    for (const props of [{ a: 2 }, { a: 1 }]) {
      await project.compositions({ props }).then((list) => said.push(list.length), (error) => said.push(error.message));
      await project.evaluate({ composition: "Early", frame: 0, props }).then(({ diagnostics }) => said.push(diagnostics.length), (error) => said.push(error.message));
    }
  })()`);
  for (let i = 0; i < 20 && realm.run("said.length") !== "4"; i++) await realm.runJobs();
  const other = "This request has other props than bloodVideo.inputProps. Load the bundle again for them.";
  assert.deepEqual(JSON.parse(realm.run("JSON.stringify(said)")), [other, other, 4, 0]);
});
