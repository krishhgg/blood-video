// npm packages that ask for the time or for random numbers in a frame, in the versions of package.json. fixtures/packages has one composition for each case,
// and a small animation library of our own.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm, withoutPackageLines } from "./bundle-host.ts";
import { ask, Replayer, shuffled } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/packages/src/index.tsx"));
const plain = withoutPackageLines(script);
const MOVES = "If the package animates by itself, this picture is wrong";

interface Seen {
  /** The text of the only element, or null if there is no picture. */
  text: string | null;
  /** What is reported about the frame, without what only happened while loading, and without the timer of our own animation library. */
  said: string[];
  tree: unknown;
  ops: string[];
  messages: string[];
}
/** One runtime. */
async function viewer(code = script, realm = bareRealm()): Promise<(composition: string, at: number) => Promise<Seen>> {
  const host = await load(realm, code);
  const replayer = new Replayer();
  return async (composition, at) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame: at });
    const found = result.diagnostics.filter(({ feature, message }) => feature !== "setTimeout() in test-tween" && !message.startsWith("while the project loads"));
    const tree = result.status === "frame" ? replayer.apply(result.bytes).tree() : null;
    return { text: tree?.[0]?.children?.[0]?.text ?? null, said: found.map(({ severity, code, feature }) => `${severity} ${code} ${feature}`), tree, ops: tree ? replayer.ops : [], messages: found.map(({ message, fix }) => `${message}. ${fix}`) };
  };
}
const inBoth = async (run: (show: Awaited<ReturnType<typeof viewer>>) => Promise<void>, code = script) => {
  await run(await viewer(code));
  const quickjs = await quickJsRealm();
  try {
    await run(await viewer(code, quickjs));
  } finally {
    quickjs.dispose();
  }
};
const TIME = (name: string) => `warning BV3008 the time in ${name}`;
const RANDOM = (name: string) => `warning BV3008 random numbers in ${name}`;

test("an animation library is right with seek() in every order of the frames, and has the warning", () =>
  inBoth(async (show) => {
    for (const at of [30, 0, 59, 15, 15, 45]) {
      const { text, said, messages } = await show("TweenSeek", at);
      assert.deepEqual([text, said], [String(Math.round((at * 100) / 60)), [TIME("test-tween")]], `frame ${at}`);
      assert.ok(messages[0]!.includes(MOVES) && messages[0]!.includes("counted from 1970-01-01") && messages[0]!.includes("seek()"));
    }
  }));

test("an animation that runs by itself has the warning in every frame, also after another composition", () =>
  inBoth(async (show) => {
    for (const [scene, at] of [["TweenAlone", 5], ["TweenAlone", 40], ["TweenSeek", 3], ["TweenAlone", 41]] as const) assert.deepEqual((await show(scene, at)).said, [TIME("test-tween")], `${scene} ${at}`);
  }));
test("the warning about it stays if the library's clock was started by another composition", () =>
  inBoth(async (show) => {
    await show("TweenSeek", 3);
    assert.deepEqual((await show("TweenAlone", 0)).said, [TIME("test-tween")]);
  }));

test("a package gets the time of the frame, and the time of its timers passes", () =>
  inBoth(async (show) => {
    assert.deepEqual(await show("Dayjs", 45).then(({ text, said }) => [text, said]), ["1970-01-01T00:00:01.500Z", [TIME("dayjs")]]);
    const seen: (string | null)[] = [];
    for (const [scene, at] of [["Now", 30], ["Now", 0], ["Now", 60], ["Debounce", 30], ["Debounce", 0]] as const) seen.push((await show(scene, at)).text);
    assert.deepEqual(seen, ["1000", "0", "2000", "1050", "50"]);
  }));

test("Date.now() is a whole number, as in a browser, and performance.now() is not cut", () =>
  inBoth(async (show) => {
    const clocks = async (scene: string, at: number) => (await show(scene, at)).text!.split(",").map(Number);
    assert.deepEqual(await clocks("Clocks", 1), [33, 33, 1000 / 30]);
    assert.deepEqual(await clocks("Clocks", 2), [66, 66, 2000 / 30]); // Not rounded to 67.
    assert.deepEqual(await clocks("Clocks24", 1), [41, 41, 1000 / 24]);
    assert.equal((await show("Whole", 1)).text, "true,33"); // BigInt() throws for anything that is not whole.
  }));

test("random numbers are the same in every frame, and one warning is enough", () =>
  inBoth(async (show) => {
    const first = await show("Random", 7);
    const [a, b] = first.text!.split(",").map(Number) as [number, number];
    assert.ok(a !== b && a > 0 && a < 1 && b > 0 && b < 1);
    for (const at of [0, 7, 8]) assert.deepEqual((await show("Random", at)).text, first.text);
    assert.deepEqual([first.said, (await show("Random", 3)).said], [[RANDOM("lodash")], [RANDOM("lodash")]]);
    assert.deepEqual((await show("Rough", 3)).said, [RANDOM("lodash"), RANDOM("roughjs")]);
  }));

test("the project's own calls stay an error, also inside a function that a package calls", () =>
  inBoth(async (show) => {
    const calls = { Own: "Math.random()", OwnTime: "Date.now()", OwnInLodash: "Math.random()", OwnInArray: "Math.random()", OwnInTimer: "new Date()", OwnInEval: "Math.random()", OwnFunction: "Math.random()", OwnCaught: "performance.now()" };
    for (const [scene, feature] of Object.entries(calls)) for (const at of [0, 4]) assert.deepEqual((await show(scene, at)).said, [`error BV3008 ${feature}`], scene);
  }));

test("code from eval() and new Function() is the project's, also when lodash or React calls it", () =>
  inBoth(async (show) => {
    const scenes = ["EvalArrow", "EvalDirect", "EvalFunction", "EvalGetter", "EvalField", "EvalState"];
    for (const scene of scenes) for (const [at, feature] of [[0, "Math.random()"], [1, "Date.now()"]] as const) assert.deepEqual((await show(scene, at)).said, [`error BV3008 ${feature}`], scene);
  }));

test("a function that React calls for the project is a call of the project", () =>
  inBoth(async (show) => {
    const calls = { OwnState: "Math.random()", OwnMemo: "Date.now()", OwnReducer: "Math.random()", OwnReducerTime: "Date.now()", OwnEffect: "Math.random()" };
    for (const [scene, feature] of Object.entries(calls)) for (const at of [0, 4]) assert.deepEqual((await show(scene, at)).said, [`error BV3008 ${feature}`], scene);
  }));

test("random() with a seed gives one warning, with the first call", () =>
  inBoth(async (show) => {
    assert.deepEqual((await show("Now", 0)).said, [TIME("lodash")], "nothing before the first call");
    const [first, again] = [await show("Seeded", 3), await show("Seeded", 40)];
    assert.equal(first.text!.replace(/3$/, ""), again.text!.replace(/40$/, ""));
    for (const { said, messages } of [first, again, await show("SeededInLodash", 0)]) {
      assert.deepEqual(said, [TIME("lodash"), "warning BV3017 random()"]);
      assert.match(messages[1]!, /not the ones that Remotion gives, so the picture may differ\. Look at .* The first call was with the seed "a"\./);
    }
  }));
test("random() called by a package names it, and random(null) is like Math.random()", () =>
  inBoth(async (show) => {
    assert.match((await show("SeededInLodash", 0)).messages[0]!, /The first call was in the package lodash, with the seed 0\./);
    assert.deepEqual((await show("OwnNoSeed", 0)).said.at(-1), "error BV3008 random(null)");
    const { text, said } = await show("NoSeedHanded", 0);
    assert.ok(said.includes(RANDOM("lodash")) && new Set(text!.split(",")).size === 2, said.join());
  }));

test("Math.random itself, handed to a package, is a call of the package", () =>
  // _.times(3, Math.random): lodash calls it, and no code of the project is between the two. The numbers are repeatable all the same.
  inBoth(async (show) => assert.deepEqual((await show("Handed", 0)).said, [RANDOM("lodash")])));

test("motion's own clock is an error that names the frame instead", () =>
  inBoth(async (show) => {
    for (const scene of ["UseSpring", "UseTime", "SetValue", "Animate"]) for (const at of [0, 20]) {
      const { said, messages } = await show(scene, at);
      assert.deepEqual(said, ["error BV3008 the time in motion-dom"], `${scene} ${at}`);
      assert.match(messages[0]!, /Use useCurrentFrame\(\) with interpolate\(\) or spring\(\)\./);
    }
  }));

test("a package of one line is found, and the lines around it are not", async () => {
  const line = plain.split("\n").findIndex((text) => /^\s*Own: gives\(/.test(text)) + 1;
  assert.ok(line > 0);
  for (const [at, said] of [[line - 1, "error BV3008 Math.random()"], [line, RANDOM("tiny")], [line + 1, "error BV3008 Math.random()"]] as const) {
    assert.deepEqual((await (await viewer(`${script}\n__bloodVideoLines.unshift([${at}, ${at}, "tiny"]);`))("Own", 0)).said, [said]);
  }
});

test("outside of a composition the time is 0, whatever was drawn before", () =>
  inBoth(async (show) => {
    for (const at of [30, 0, 60]) assert.equal((await show("Given", at)).text, "0");
  }, `${script}\nglobalThis.rootAsks = true;`));

test("without a table everything counts as the project", async () => {
  const show = await viewer(plain);
  for (const [scene, feature] of [["Random", "Math.random()"], ["Now", "Date.now()"], ["TweenSeek", "Date.now()"]] as const) assert.deepEqual((await show(scene, 0)).said, [`error BV3008 ${feature}`]);
});

test("a project that changes how stacks are written changes nothing, and gets its settings back", () =>
  inBoth(async (show) => {
    assert.deepEqual((await show("Random", 0)).said, [RANDOM("lodash")]);
    assert.deepEqual((await show("Own", 0)).said, [RANDOM("lodash"), "error BV3008 Math.random()"]);
    assert.equal((await show("Settings", 0)).text, "0,mine");
  }, `${script}\nError.stackTraceLimit = 0; Error.prepareStackTrace = () => "mine";`));

test("Error is left as it was found", async () => {
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const state = () => realm.run('JSON.stringify(["stackTraceLimit", "prepareStackTrace"].map((name) => [name, Object.getOwnPropertyDescriptor(Error, name) ?? "none", String(Error[name])]))');
      const before = state();
      const show = await viewer(script, realm);
      assert.deepEqual((await show("Random", 0)).said, [RANDOM("lodash")]);
      assert.equal(state(), before);
    }
  } finally {
    quickjs.dispose();
  }
});

test("the project never sees the table, also not while it loads, and cannot put another one there", async () => {
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const show = await viewer(script, realm);
      assert.equal(realm.run('String("__bloodVideoLines" in globalThis)'), "false");
      assert.equal((await show("Saw", 0)).text, "loose script: false,script: false,loose job: false,job: false,loose timer: false,timer: false");
      assert.deepEqual((await show("OwnCaught", 0)).said, ["error BV3008 performance.now()"]);
    }
  } finally {
    quickjs.dispose();
  }
  for (const later of ["Promise.resolve().then(own)", "setTimeout(own, 0)"]) {
    await inBoth(async (show) => {
      assert.deepEqual((await show("OwnTime", 0)).said, ["error BV3008 Date.now()"]);
      assert.deepEqual((await show("Random", 0)).said, [RANDOM("lodash")]);
    }, `${script}\nconst own = () => { globalThis.__bloodVideoLines = [[1, 1e9, "mine"]]; }; ${later};`);
  }
});

test("a frame that begins before any promise job has run also knows the packages", async () => {
  const quickjs = await quickJsRealm();
  try {
    quickjs.run(`${script}\nbloodVideo.start({ kind: "frame", composition: "Random", props: "{}", frame: 0 }); ""`);
    await quickjs.runJobs();
    const said = JSON.parse(quickjs.run("JSON.stringify(bloodVideo.poll().diagnostics.map(({ severity, feature }) => `${severity} ${feature}`))")) as string[];
    assert.ok(said.includes("warning random numbers in lodash"), said.join());
  } finally {
    quickjs.dispose();
  }
});

test("1, 4 and 8 workers give the same frames in any order, and together the same report", async () => {
  const scenes = ["TweenSeek", "Dayjs", "Rough", "Random", "Now", "Kept", "Debounce", "Sometimes", "Handed", "Silent", "Short", "ShortInFew", "Chain5", "TwoChains", "ShortThenWaits"];
  const jobs = scenes.flatMap((scene) => Array.from({ length: 10 }, (_, at) => [scene, at] as const));
  const alone = new Map<string, string>();
  for (const [scene, at] of jobs) alone.set(`${scene} ${at}`, JSON.stringify((await (await viewer())(scene, at)).tree));
  const reports: string[] = [];
  for (const [count, order] of [[1, jobs], [1, shuffled(jobs)], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    const said = new Set<string>();
    for (const [index, [scene, at]] of order.entries()) {
      const seen = await workers[index % count]!(scene, at);
      assert.equal(JSON.stringify(seen.tree), alone.get(`${scene} ${at}`), `${scene} ${at} with ${count} workers`);
      for (const one of seen.said) said.add(one);
    }
    reports.push([...said].sort().join());
  }
  assert.deepEqual(new Set(reports), new Set([[TIME("dayjs"), TIME("test-tween"), TIME("lodash"), RANDOM("lodash"), RANDOM("roughjs")].sort().join()]));
});

const LEFT = (name: string, severity = "error") => `${severity} BV3014 ${name}`;
test("a timer of 0 ms fires before the frame is complete, and any other that is left is stopped", () =>
  inBoth(async (show) => {
    const cases: Record<string, [text: string | null, said: string[]]> = {
      Short: ["3", []],
      ShortStops: ["1", []],
      Chain5: ["5", []],
      Chain6: ["5", [LEFT("setTimeout()")]],
      TwoChains: ["7", []],
      Short2000: [null, ["error BV3009 the last"]],
      Short2001: ["shown", [LEFT("setTimeout()")]],
      ShortByEffect: ["5", [LEFT("setTimeout()")]],
      ShortAndLong: ["1", [LEFT("setTimeout()")]],
      ShortThenWaits: ["third", []],
      ShortThrows: [null, ["error BV3001 component"]],
      Every: ["0", [LEFT("setInterval()")]],
      Limit: ["0", []],
      LeftByLodash: ["0", [LEFT("setTimeout() in lodash", "warning")]],
    };
    for (const [scene, [text, said]] of Object.entries(cases)) {
      for (const at of [4, 0]) {
        const seen = await show(scene, at);
        assert.deepEqual([seen.text?.split(",")[0] ?? null, seen.said.filter((one) => !one.startsWith("warning BV3008"))], [text, said], `${scene} ${at}`);
      }
    }
  }));

test("the messages show what to write instead", async () => {
  const show = await viewer();
  const cases: Record<string, RegExp> = {
    Own: /random\("a name"\) from remotion/,
    OwnNoSeed: /Give it a seed, such as random\("a name"\)/,
    OwnTime: /frame \/ fps is the time in seconds/,
    OwnInTimer: /frame \/ fps is the time in seconds/,
    Every: /frame >= 30 is true from second 1 on at 30 fps/,
    LeftByLodash: /Compare the picture\. .* option of the package/,
  };
  for (const [scene, message] of Object.entries(cases)) assert.match((await show(scene, 0)).messages.at(-1)!, message, scene);
});

test("a project that never asks keeps its tree", () =>
  inBoth(async (show) => {
    await show("Silent", 0);
    for (const at of [1, 2]) assert.deepEqual(await show("Silent", at).then(({ ops, said }) => [ops, said]), [["SetStyle"], []]);
    await show("Random", 0);
    assert.ok((await show("Random", 1)).ops.includes("Create")); // This one asks, so it starts from a fresh tree.
  }));
