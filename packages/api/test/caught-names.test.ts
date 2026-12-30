// Code that asks for a part of the browser and catches the error. pkg/js notes the names, see "Names that nobody defined" in its README.
// The host here is a stand-in written from that page: ask() in the fixture tells it the name. The real engine finds the name itself.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer } from "./engine-host.ts";
import type { Diagnostic } from "../src/problem.ts";

const entry = (name: string) => bundled(join(import.meta.dirname, "fixtures/caught-names/src", name));
const [script, loading, listing] = await Promise.all([entry("index.jsx"), entry("loading.jsx"), entry("listing.jsx")]);

const HOST = `{
  const names = new Set();
  let taken = false;
  globalThis.__ask = (name, use) => (names.add(name), use());
  globalThis.__newFrame = () => { if (taken) names.clear(); };
  const own = globalThis.bloodVideo = { takeUndefinedNames() { if (this !== own) throw new Error("not the host"); taken = true; const all = [...names].slice(0, 256); all.more = names.size > 256; names.clear(); return all; } };
}; ""`;

/** One runtime, as a worker has it. */
async function runtime(code = script, host = HOST) {
  const realm = bareRealm();
  realm.run(host);
  const engine = await load(realm, code);
  const replayer = new Replayer();
  const show = async (composition: string, frame = 0): Promise<{ text: string | null; found: Diagnostic[] }> => {
    realm.run('globalThis.__newFrame?.(); ""');
    const result = await ask(engine, { kind: "frame", composition, props: "{}", frame });
    const texts = (nodes: { text?: string; children?: never[] }[]): string => nodes.map((node) => node.text ?? texts(node.children!)).join(" ");
    return { text: result.status === "frame" ? texts(replayer.apply(result.bytes).tree() as never) : null, found: result.diagnostics };
  };
  return Object.assign(show, { list: () => ask(engine, { kind: "list" }) });
}
const short = (found: Diagnostic[]) => found.map(({ code, severity, feature }) => `${severity} ${code} ${feature}`);

test("a part that was asked for and caught gets one warning, which names it", async () => {
  const cases: Record<string, [text: string, ...names: string[]]> = {
    Storage: ["caught", "localStorage"],
    Twice: ["caught caught caught", "localStorage", "navigator"],
    Window: ["caught", "window"],
    InBoundary: ["fallback", "navigator"],
    Rejected: ["rejected", "fetch"],
    Misspelled: ["caught"],
    Typeof: ["undefinedfalseundefined"],
  };
  for (const [composition, [text, ...names]] of Object.entries(cases)) {
    const shown = await (await runtime())(composition);
    assert.deepEqual([shown.text, short(shown.found)], [text, names.map((name) => `warning BV3018 ${name}`)], composition);
  }
});

test("the warning says what may differ, and for window also what was meant", async () => {
  const said = async (composition: string) => (await (await runtime())(composition)).found[0]!;
  const { message, source, fix } = await said("Storage");
  assert.match(message, /^the code asked for this part of the browser, and went on after the error, because it does not exist here\. So .* the picture may differ$/);
  assert.equal(source, null);
  assert.match(fix, /remove the code that asks, or pass the value in as a prop.*npm package/);
  assert.match((await said("Window")).message, /this part of the browser, or for something in it such as window\.localStorage, and went on/);
});

test("an error that nobody caught is not said twice, and other names are still said", async () => {
  assert.deepEqual(short((await (await runtime())("Uncaught")).found), ["error BV3007 navigator"]);
  assert.deepEqual(short((await (await runtime())("Both")).found).sort(), ["error BV3007 navigator", "warning BV3018 localStorage"]);
});

test("names from loading are said, also those of a timer", async () => {
  const show = await runtime(loading);
  for (const frame of [3, 4]) assert.deepEqual(short((await show("Typeof", frame)).found).sort(), ["warning BV3018 devicePixelRatio", "warning BV3018 navigator", "warning BV3018 screen"]);
  // Also if the first frame has an error with the same name. Otherwise the report would depend on which frame comes first.
  assert.ok(short((await (await runtime(loading))("Uncaught")).found).includes("warning BV3018 navigator"));
});

test("what a component asks for when it goes away is not said, because no picture has it", async () => {
  const show = await runtime();
  assert.deepEqual((await show("Leaves")).found, []);
  assert.deepEqual((await show("Typeof")).found, []);
  assert.deepEqual(short((await show("LeavesAtOnce")).found), ["warning BV3018 navigator"]);
});

test("too many names give one warning that the list is not complete", async () => {
  const incomplete = (found: Diagnostic[]) => short(found).filter((said) => said.includes("BV3032"));
  const show = await runtime();
  assert.deepEqual(incomplete((await show("Names256")).found), []);
  assert.match((await show("Names257")).found[0]!.message, /which ones can depend on the order of the frames/);
  for (const scene of ["Names257", "Names257", "Storage"]) assert.deepEqual(incomplete((await show(scene)).found), ["warning BV3032 parts of the browser"], `${scene}: it stays, as the other names do`);
  // Not for what a component asks for when it goes away.
  const other = await runtime();
  await other("LeavesMany");
  assert.deepEqual((await other("Typeof")).found, []);
});

test("with too many names, either the name or the warning that the list is not complete is there, in every order", async () => {
  // Frame 5 asks for 256 other names first. The module asks for matchMedia only once, in whichever frame comes first.
  const report = async (...order: number[]) => {
    const show = await runtime();
    const found = new Set<string>();
    for (const frame of order) for (const said of short((await show("ManyAndOnce", frame)).found)) found.add(said);
    return [...found];
  };
  assert.deepEqual(await report(5, 0), ["warning BV3032 parts of the browser"]);
  assert.deepEqual(await report(0, 5), ["warning BV3018 matchMedia"]);
});

test("known limit: what a component asks for when the next frame removes it depends on the order of the frames", async () => {
  const report = async (...order: number[]) => {
    const show = await runtime();
    const found: string[] = [];
    for (const frame of order) found.push(...short((await show("LeavesLater", frame)).found).map((said) => `${frame}: ${said}`));
    return found;
  };
  assert.deepEqual(await report(5, 0), ["0: warning BV3018 indexedDB"]);
  assert.deepEqual(await report(0, 5), []);
});

test("a name from listing the compositions is said with the frames of the same runtime", async () => {
  const show = await runtime(listing);
  await show.list();
  assert.deepEqual(short((await show("Listed")).found), ["warning BV3018 history"]);
});

test("a host that does not know the names changes nothing", async () => {
  const shown = await (await runtime(script, '""'))("Storage");
  assert.deepEqual([shown.text, shown.found], ["caught", []]);
});

test("without such components and with few names, the report of a video is the same with any number of workers and any order of frames", async () => {
  let seed = 20270701;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const shuffled = (frames: number[]) => frames.map((frame) => [random(), frame] as const).sort(([a], [b]) => a - b).map(([, frame]) => frame);
  const all = Array.from({ length: 24 }, (_, frame) => frame);
  for (const workers of [1, 4, 8]) {
    for (const order of [all, shuffled(all), shuffled(all)]) {
      const shows = await Promise.all(Array.from({ length: workers }, () => runtime()));
      // As the render command does it: one for each code and feature.
      const report = new Map<string, string>();
      for (const [at, frame] of order.entries()) {
        for (const { code, feature, ...rest } of (await shows[at % workers]!("Mixed", frame)).found) {
          const text = JSON.stringify(rest);
          assert.equal(report.get(`${code} ${feature}`) ?? text, text);
          report.set(`${code} ${feature}`, text);
        }
      }
      assert.deepEqual([...report.keys()].sort(), ["BV3018 localStorage", "BV3018 matchMedia", "BV3018 sessionStorage"], `${workers} workers, frames ${order.join()}`);
    }
  }
});
