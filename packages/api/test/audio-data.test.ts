// getAudioData() and useAudioData(), with a host that answers from sounds of its own. It stands for the renderer, which does not answer yet.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { visualizeAudio } from "../src/media-utils.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, type Host, type ReplayedNode, Replayer } from "./engine-host.ts";

/** Sample `i` of a channel. Only + - * / and %, so that every engine has the same. The second channel is half as loud, or twice if the name has "right". */
const SAMPLE = "(asset, channel, i) => ((i * 7 % 61) / 30 - 1) * (asset.includes('loud') ? 1.2 : 0.5) / (asset.includes('right') ? 2 - channel : channel + 1)";
const HOST = `
  globalThis.asked = [];
  const sample = ${SAMPLE};
  // Samples in the file, samples a second in the file, channels.
  const files = { "/public/a.wav": [16000, 48000, 2], "/public/short.wav": [16000, 48000, 1], "/public/loud.wav": [16000, 48000, 1], "/public/loud44.wav": [14701, 44100, 1], "/public/loudright44.wav": [14701, 44100, 2], "/public/calm44.wav": [14701, 44100, 1], "/public/most.wav": [16000000, 48000, 1], "/public/more.wav": [16000001, 48000, 1], "/public/pieces.wav": [2500000, 48000, 1] };
  const lengthOf = (asset) => { if (!files[asset]) throw new Error("WAV format 6 is not supported"); return files[asset]; };
  globalThis.bloodVideo = {
    soundLength: (asset) => { asked.push("length " + asset); return lengthOf(asset); },
    soundRange: (asset, channel) => { asked.push("range " + channel); const all = Array.from({ length: 61 }, (_, i) => Math.fround(sample(asset, channel, i))); return [Math.min(...all), Math.max(...all)]; },
    soundSamples: (asset, channel, start, count) => {
      asked.push("samples " + channel + " " + start + " " + count);
      const [length, rate] = lengthOf(asset);
      if (count < 1 || count > 2 ** 20 || start < 0 || start + count > Math.floor(length * 48000 / rate)) throw new Error("outside the sound");
      if (asset.includes("short")) count--;
      return (asset.includes("mo") ? new Float32Array(count) : Float32Array.from({ length: count }, (_, i) => sample(asset, channel, start + i))).buffer;
    },
  };`;
const sample = new Function(`return ${SAMPLE}`)() as (asset: string, channel: number, i: number) => number;
const barsOf = (asset: string, length: number, frame: number, change = (samples: Float32Array) => samples) =>
  visualizeAudio({ audioData: { channelWaveforms: [change(Float32Array.from({ length }, (_, i) => sample(asset, 0, i)))], sampleRate: 48000, durationInSeconds: 1, numberOfChannels: 1, resultId: "", isRemote: false }, frame, fps: 30, numberOfSamples: 16 });

const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
interface Shown { value: any; diagnostics: { code: string; severity: string; feature: string; message: string }[]; asked: string[] }
/** Bundles a component that shows JSON, and draws frames of it in V8 and in QuickJS. */
async function inBoth(t: TestContext, component: string, use: (show: (frame: number) => Promise<Shown>, engine: string) => Promise<void>, host = HOST): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "blood-video-audio-data-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(
    join(root, "index.ts"),
    `// @ts-nocheck
    import { getAudioData, useAudioData, visualizeAudio } from "@remotion/media-utils";
    import { createElement } from "react";
    import { Composition, registerRoot, staticFile, useCurrentFrame } from "remotion";
    const bars = (audioData, frame, more) => visualizeAudio({ audioData, frame, fps: 30, numberOfSamples: 16, ...more });
    const show = ${component};
    const Shows = () => { const frame = useCurrentFrame(); return JSON.stringify(show(frame) ?? null); };
    registerRoot(() => createElement(Composition, { id: "Shows", component: Shows, width: 6, height: 4, fps: 30, durationInFrames: 30 }));`,
  );
  const text = await bundled(join(root, "index.ts"));
  const quick = await quickJsRealm();
  t.after(() => quick.dispose());
  for (const [realm, engine] of [[bareRealm(), "V8"], [quick, "QuickJS"]] as const) {
    realm.run(host);
    const loaded: Host = await load(realm, text);
    // Each frame only says what has changed since the one before.
    const drawn = new Replayer();
    await use(async (frame) => {
      const answer = await ask(loaded, { kind: "frame", composition: "Shows", props: "{}", frame });
      const shown = answer.status === "frame" ? textOf(drawn.apply(answer.bytes).tree()) : "null";
      const asked = JSON.parse(realm.run("JSON.stringify(globalThis.asked?.splice(0) ?? [])"));
      return { value: JSON.parse(shown), diagnostics: answer.diagnostics, asked };
    }, engine);
  }
}
const said = ({ diagnostics }: Shown) => diagnostics.map(({ code, severity, feature }) => `${severity} ${code} ${feature}`);

test("the bars of a file are those of its samples, and only a few samples are asked for", async (t) => {
  await inBoth(t, `(frame) => { const { channelWaveforms, ...facts } = useAudioData(staticFile("a.wav")); return { facts, channels: channelWaveforms.length, bars: bars({ ...facts, channelWaveforms }, frame) }; }`, async (show, engine) => {
    const first = await show(3);
    assert.deepEqual(first.diagnostics, [], engine);
    const { resultId, ...facts } = first.value.facts;
    assert.deepEqual(facts, { sampleRate: 48000, durationInSeconds: 16000 / 48000, numberOfChannels: 2, isRemote: false });
    assert.equal(typeof resultId, "string");
    assert.equal(first.value.channels, 2);
    assert.deepEqual(first.value.bars, barsOf("a", 16000, 3));
    assert.deepEqual(first.asked, ["length /public/a.wav", "range 0", "samples 0 3184 32", "samples 0 4784 32", "samples 0 6384 32"]);
    // At the ends, nothing outside the file is asked for. The facts are not asked for again.
    const start = await show(0);
    assert.deepEqual(start.value.bars, barsOf("a", 16000, 0));
    assert.deepEqual(start.asked, ["samples 0 0 16", "samples 0 1584 32"]);
    const end = await show(10);
    assert.deepEqual(end.value.bars, barsOf("a", 16000, 10));
    assert.deepEqual(end.asked, ["samples 0 14384 32", "samples 0 15984 16"]);
  });
});

test("a channel that the project reads is loaded once, in pieces, and then its own list counts", async (t) => {
  const component = `(frame) => {
    const data = useAudioData(staticFile("pieces.wav"));
    if (frame === 1) { const samples = data.channelWaveforms[0]; samples[4800] = 3; }
    return { length: data.channelWaveforms[0].length, some: [...data.channelWaveforms[0].slice(1048574, 1048579)], bars: bars(data, 3), second: data.channelWaveforms[1]?.[100] };
  }`;
  await inBoth(t, component, async (show, engine) => {
    const first = await show(0);
    assert.deepEqual(first.diagnostics, [], engine);
    assert.deepEqual(first.asked, ["length /public/pieces.wav", "samples 0 0 1048576", "samples 0 1048576 1048576", "samples 0 2097152 402848"]);
    assert.equal(first.value.length, 2500000);
    assert.deepEqual(first.value.some, [1048574, 1048575, 1048576, 1048577, 1048578].map((i) => Math.fround(sample("", 0, i))));
    assert.deepEqual(first.value.bars, barsOf("", 16000, 3));
    assert.deepEqual((await show(0)).asked, []);
  });
  await inBoth(t, component.replace("pieces", "a"), async (show) => {
    // The loudest sample is searched when the bars are drawn for the first time, and this is after the change.
    const { value } = await show(1);
    assert.equal(value.second, Math.fround(sample("a", 1, 100)));
    assert.deepEqual(value.bars, barsOf("a", 16000, 3, (samples) => (samples.set([3], 4800), samples)));
  });
});

test("a script can hold 16,000,000 samples and not one more", async (t) => {
  await inBoth(t, `(frame) => useAudioData(staticFile("most.wav")).channelWaveforms[0].length + (frame === 0 ? 0 : useAudioData(staticFile("a.wav")).channelWaveforms[1].length)`, async (show, engine) => {
    const most = await show(0);
    assert.deepEqual([most.value, most.diagnostics], [16000000, []], engine);
    assert.deepEqual(said(await show(1)), ["error BV7001 channelWaveforms of @remotion/media-utils"], engine);
  });
  await inBoth(t, `(frame) => { const data = useAudioData(staticFile("more.wav")); return frame === 0 ? bars(data, 3) : data.channelWaveforms[0].length; }`, async (show, engine) => {
    // The bars of a sound that is too long still work.
    assert.deepEqual((await show(0)).value, new Array(16).fill(0), engine);
    const more = await show(1);
    assert.deepEqual(said(more), ["error BV7001 channelWaveforms of @remotion/media-utils"], engine);
    assert.match(more.diagnostics[0]!.message, /channel 0 of \/public\/more\.wav would load 16000001 samples/);
    assert.ok(!more.asked.some((question) => question.startsWith("samples")));
  });
});

test("loud files with another rate give one warning, if their bars are drawn", async (t) => {
  const warnings = async (file: string, code: string) => {
    const all: string[] = [];
    await inBoth(t, `(frame) => { const data = useAudioData(staticFile("${file}")); return ${code}; }`, async (show) => {
      const [one, two] = [await show(1), await show(2)];
      assert.deepEqual(one.diagnostics, two.diagnostics);
      all.push(...one.diagnostics.map(({ severity, code, message }) => `${severity} ${code} ${message.split(" ")[0]}`));
    });
    return all;
  };
  const both = ["warning BV7001 /public/loud44.wav", "warning BV7001 /public/loud44.wav"];
  assert.deepEqual(await warnings("loud44.wav", "bars(data, frame)"), both);
  assert.deepEqual(await warnings("loud44.wav", "data.channelWaveforms[0].length && bars(data, frame)"), both);
  assert.deepEqual(await warnings("loud44.wav", "data.durationInSeconds"), []);
  // The project can draw from a list of its own. The channel that it draws decides.
  const right = both.map((text) => text.replace("loud44", "loudright44"));
  assert.deepEqual(await warnings("loud44.wav", "bars({ ...data, channelWaveforms: data.channelWaveforms.slice() }, frame)"), both);
  assert.deepEqual(await warnings("loudright44.wav", "bars({ ...data, channelWaveforms: [data.channelWaveforms[1]] }, frame)"), right);
  assert.deepEqual(await warnings("loudright44.wav", "bars({ ...data, channelWaveforms: [data.channelWaveforms[0]] }, frame)"), []);
  assert.deepEqual(await warnings("loudright44.wav", "bars(data, frame)"), []);
  // Samples of the project itself, in the place of those of the file.
  assert.deepEqual(await warnings("loud44.wav", "(data.channelWaveforms = [new Float32Array(16000)], bars(data, frame))"), []);
  assert.deepEqual(await warnings("loud44.wav", "(data.channelWaveforms[0] = new Float32Array(16000), bars(data, frame))"), []);
  assert.deepEqual(await warnings("loud.wav", "bars(data, frame)"), []);
  assert.deepEqual(await warnings("calm44.wav", "bars(data, frame)"), []);
});

test("getAudioData() gives the same, and the length is rounded down", async (t) => {
  await inBoth(t, `(() => { let found = null; getAudioData(staticFile("loud44.wav"), { sampleRate: 48000 }).then((data) => { found = { ...data, channelWaveforms: null, length: data.channelWaveforms[0].length }; }); return () => found; })()`, async (show, engine) => {
    await show(0);
    const { value } = await show(1);
    // 14701 * 48000 / 44100 is 16001.09.
    assert.deepEqual([value.length, value.durationInSeconds], [16001, 16001 / 48000], engine);
  });
});

test("an answer with too few samples is an error", async (t) => {
  await inBoth(t, `(frame) => { const data = useAudioData(staticFile("short.wav")); return frame === 0 ? bars(data, 3) : data.channelWaveforms[0].length; }`, async (show, engine) => {
    for (const [frame, wrong] of [[0, "31 samples instead of 32"], [1, "15999 samples instead of 16000"]] as const) {
      const shown = await show(frame);
      assert.deepEqual(said(shown), ["error BV7001 /public/short.wav"], engine);
      assert.ok(shown.diagnostics[0]!.message.includes(wrong));
    }
  });
});

test("what cannot be loaded is an error by name, also if it is caught", async (t) => {
  const cases: [string, string, RegExp][] = [
    [`"https://example.com/a.mp3"`, "BV3003 useAudioData() of @remotion/media-utils", /no file of the project/],
    [`"//example.com/a.mp3"`, "BV3003 useAudioData() of @remotion/media-utils", /no file of the project/],
    [`"data:audio/wav;base64,AAAA"`, "BV3003 useAudioData() of @remotion/media-utils", /no file of the project/],
    [`staticFile("a.wav"), { sampleRate: 44100 }`, "BV3003 useAudioData() of @remotion/media-utils", /sampleRate is 44100/],
    [`staticFile("film.mp4")`, "BV7001 /public/film.mp4", /WAV format 6 is not supported/],
  ];
  await inBoth(t, `(frame) => { try { [${cases.map(([src]) => `() => useAudioData(${src})`).join(", ")}][frame](); return "no error"; } catch { return "caught"; } }`, async (show, engine) => {
    for (const [i, [, code, message]] of cases.entries()) {
      const shown = await show(i);
      assert.deepEqual(said(shown), [`error ${code}`], engine);
      assert.match(shown.diagnostics[0]!.message, message);
    }
  });
  await inBoth(t, `() => { try { useAudioData(staticFile("a.wav")); } catch {} }`, async (show) => assert.deepEqual(said(await show(0)), ["error BV3003 useAudioData() of @remotion/media-utils"]), '"";');
});
