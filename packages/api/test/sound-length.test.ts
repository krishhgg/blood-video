// A volume function in a sound that repeats gets the frame of the round. This host knows how long the files are.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentType, ReactNode } from "react";

let asked: string[] = [];
const files: Record<string, [number, number] | string> = {
  "/public/31.25.wav": [50_000, 48_000],
  "/public/second.wav": [44_100, 44_100],
  "/public/empty.wav": [0, 48_000],
  "/public/damaged.wav": JSON.stringify({ code: "BV7004", feature: "<Audio src>", message: "it ends before its last sample", fix: "Write the file again." }),
  "/public/odd.wav": '{"code":4}',
  "/public/late.wav": "nobody answers now",
};
const soundLength = (asset: string): [number, number] => {
  asked.push(asset);
  const file = files[asset];
  if (typeof file !== "object") throw new Error(file ?? `no ${asset}`);
  return file;
};
Object.assign(globalThis, { bloodVideo: { soundLength } });

// Not before, because the writing API takes what a host offers when it loads.
const { runJobs } = await import("./plain-engine.ts");
const { createElement: h, Fragment } = await import("react");
const { frame, Replayer } = await import("./engine-host.ts");
const { Composition, Html5Audio, registerRoot, Sequence, useCurrentFrame } = await import("../src/index.ts");
const { Audio: MediaAudio } = await import("../src/remotion-media.ts");
const { engine } = await import("../src/engine.ts");

let shown: () => ReactNode = () => null;
let round = 0;
const Film = () => {
  useCurrentFrame();
  return h(Fragment, { key: round }, shown());
};
registerRoot(() => [30, 29.97].map((fps) => h(Composition, { key: fps, id: `at-${String(fps).replace(".", "-")}`, component: Film, width: 64, height: 48, fps, durationInFrames: 2_000_000 })));

const replayer = new Replayer();
/** The frame that the volume function gets, the volume in the record, what is reported and which files were asked for. */
async function volumeAt(Audio: unknown, props: object, at: number, { fps = "30", around = {} } = {}) {
  const got: number[] = [];
  const volume = (n: number) => {
    got.push(n);
    return 0.5;
  };
  round++;
  asked = [];
  shown = () => h(Sequence, around, h(Audio as ComponentType<object>, { src: "/public/31.25.wav", loop: true, volume, ...props } as object));
  const { bytes, diagnostics } = await frame({ engine, runJobs }, `at-${fps}`, at, { round });
  return { got: [...new Set(got)], volumes: replayer.apply(bytes).sounds.map((sound) => sound.volume), diagnostics, asked: [...new Set(asked)] };
}

for (const [name, A] of [["Html5Audio", Html5Audio], ["@remotion/media", MediaAudio]] as const) {
  const framesOf = async (props: object, at: number[], more = {}) => {
    const all = [];
    for (const n of at) {
      const { got, diagnostics } = await volumeAt(A, props, n, more);
      assert.deepEqual([got.length, diagnostics], [1, []]);
      all.push(got[0]);
    }
    return all;
  };

  test(`${name}: the frame since the start of the round, with its fraction`, async () => {
    // Recorded with this file, in both components: the second round gets 0.75, 1.75 and so on.
    assert.deepEqual(await framesOf({}, [0, 31, 32, 33, 62, 63, 124, 125, 126]), [0, 31, 0.75, 1.75, 30.75, 0.5, 30.25, 0, 1]);
    assert.deepEqual(await framesOf({}, [42], { around: { from: 10 } }), [0.75]);
    assert.deepEqual(await framesOf({ src: "/public/second.wav" }, [29, 30, 899_999, 900_000]), [29, 0, 29, 0], "it does not drift");
  });

  test(`${name}: 29.97 stands for 30000 / 1001`, async () => {
    // 48,048 samples are 1.001 s, which is 30 frames. With 29.97 itself, frame 1,500,000 would be 1.5 frames off.
    files["/public/ntsc.wav"] = [48_048, 48_000];
    assert.deepEqual(await framesOf({ src: "/public/ntsc.wav" }, [29, 30, 3_000, 1_500_000], { fps: "29-97" }), [29, 0, 0, 0]);
  });

  test(`${name}: a file is asked for only if the function needs it`, async () => {
    for (const props of [{ loop: false }, { volume: 0.3 }, { volume: undefined }, { loopVolumeCurveBehavior: "extend" }, { muted: true }]) {
      assert.deepEqual((await volumeAt(A, { src: "/public/damaged.wav", ...props }, 3)).asked, [], JSON.stringify(props));
    }
    assert.deepEqual((await volumeAt(A, {}, 3)).asked, ["/public/31.25.wav"]);
  });

  test(`${name}: the report of the host comes as it is, and the function is not called`, async () => {
    const { got, volumes, diagnostics } = await volumeAt(A, { src: "/public/damaged.wav" }, 3);
    assert.deepEqual([got, volumes], [[], [1]]);
    assert.deepEqual(diagnostics, [{ code: "BV7004", severity: "error", feature: "<Audio src>", message: "it ends before its last sample", source: null, fix: "Write the file again." }]);
  });

  test(`${name}: every other case without a length is an error by name`, async () => {
    const reason = async (props: object) => {
      const { got, diagnostics } = await volumeAt(A, props, 3);
      assert.deepEqual([got.length, diagnostics.length, diagnostics[0]!.code, diagnostics[0]!.severity], [0, 1, "BV7003", "error"]);
      return `${diagnostics[0]!.feature} ${diagnostics[0]!.message}`;
    };
    assert.match(await reason({ src: "/public/late.wav" }), /^<Audio volume> .* not known: nobody answers now$/);
    assert.match(await reason({ src: "/public/odd.wav" }), /^<Audio volume> .* not known: \{"code":4\}$/);
    assert.match(await reason({ src: "data:audio/wav;base64,AAAA" }), /no data:$/);
    assert.equal(await reason({ src: "/public/empty.wav" }), "<Audio loop> a round of the loop is shorter than one sample");
    // Recorded: a round is as long as the trims say, but not where the second one begins.
    const behind = "<Audio trimAfter> a round of the loop ends behind the end of the sound file, which is not supported";
    for (const trim of [{ trimBefore: 11.25, trimAfter: 90 }, { trimAfter: 31.26 }, { trimBefore: 10, durationInFrames: 22 }]) assert.equal(await reason(trim), behind);
    assert.equal(await reason({ trimBefore: 40 }), "<Audio loop> a round of the loop is shorter than one sample");
    // Not recorded: another speed together with a trim, or with a first round that is not heard from its start.
    const fast = { playbackRate: 2, preservePitch: false };
    for (const trim of [{ trimBefore: 10 }, { trimAfter: 15 }, { durationInFrames: 5 }]) assert.match(await reason({ ...fast, ...trim }), /^<Audio volume> .* another speed is not supported yet if it has a trim /);
    assert.match((await volumeAt(A, fast, 3, { around: { from: -2 } })).diagnostics[0]!.message, / another speed is not supported yet if /);
  });

  test(`${name}: the rounds of a sound with trims`, async () => {
    // Recorded, each number.
    assert.deepEqual(await framesOf({ trimBefore: 10 }, [0, 21, 22, 42, 43, 64]), [0, 21, 0.75, 20.75, 0.5, 0.25]);
    assert.deepEqual(await framesOf({ trimBefore: 10, trimAfter: 15 }, [0, 4, 5, 7]), [0, 4, 0, 2]);
    assert.deepEqual(await framesOf({ trimBefore: 0.5, trimAfter: 3 }, [0, 2, 3, 5]), [0, 2, 0.5, 0]);
    assert.deepEqual(await framesOf({ trimAfter: 15 }, [14, 15, 31]), [14, 0, 1]);
    // The end of the file itself is no end behind it.
    assert.deepEqual(await framesOf({ trimAfter: 31.25 }, [31, 32]), [31, 0.75]);
  });

  test(`${name}: at another speed the frames of the film count`, async () => {
    // Recorded, each number.
    assert.deepEqual(await framesOf({ playbackRate: 2, preservePitch: false }, [15, 16, 31, 32, 47, 63]), [15, 0.375, 15.375, 0.75, 0.125, 0.5]);
  });

  test(`${name}: a first round that is heard from its middle on`, async () => {
    // Recorded, each number.
    assert.deepEqual(await framesOf({}, [10, 36, 37, 42, 89], { around: { from: 10, trimBefore: 5 } }), [0, 26, 0.75, 5.75, 21.5]);
    // Not recorded: what it gets in the rest of a later round. The round after that one is as always.
    const { got, diagnostics } = await volumeAt(A, {}, 0, { around: { from: -32 } });
    assert.deepEqual([got, diagnostics.map(({ code, message }) => `${code} ${message}`)], [[], ["BV7003 a function for the volume of a sound that is first heard in the middle of a later round is not supported yet"]]);
    assert.deepEqual(await framesOf({}, [31], { around: { from: -32 } }), [0.5]);
  });
}
