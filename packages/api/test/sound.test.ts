// The audio records of a frame. What is written here as recorded was heard in Remotion 4.0.550: see docs/contracts/audio-timeline.md.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Activity, type ComponentType, createElement as h, Fragment, type ReactNode } from "react";
import type { ReplayedSound } from "./engine-host.ts";

const { frame, Replayer } = await import("./engine-host.ts");
const { AbsoluteFill, Audio, Composition, Html5Audio, interpolate, registerRoot, Sequence, useCurrentFrame } = await import("../src/index.ts");
const { linearTiming, TransitionSeries } = await import("../src/transitions.ts");
const { slide } = await import("../src/transitions-slide.ts");
const { Audio: MediaAudio } = await import("../src/remotion-media.ts");
const { engine } = await import("../src/engine.ts");

type Show = (frame: number) => ReactNode;
let shown: Show = () => null;
let round = 0;
/** With each new `shown`, everything starts again. */
const Film = () => h(Fragment, { key: round }, shown(useCurrentFrame()));
registerRoot(() => h(Composition, { id: "Film", component: Film, width: 64, height: 48, fps: 30, durationInFrames: 100 }));

const replayer = new Replayer();
const host = { engine, runJobs };
/** The sounds of a frame, and what is reported: the setting without `<Audio >`. */
async function heard(show: Show, at = 0): Promise<{ sounds: ReplayedSound[]; stops: string[] }> {
  if (shown !== show) round++;
  shown = show;
  const { bytes, diagnostics } = await frame(host, "Film", at, { round });
  const stops = diagnostics.map(({ code, severity, feature }) => {
    assert.deepEqual([code, severity], ["BV7003", "error"]);
    return /^<Audio (\w+)>$/.exec(feature)![1]!;
  });
  return { sounds: replayer.apply(bytes).sounds, stops };
}
const H = (props: object = {}) => h(Html5Audio as ComponentType<object>, { src: "/public/a.wav", ...props } as object);
const M = (props: object = {}) => h(MediaAudio as ComponentType<object>, { src: "/public/a.wav", ...props } as object);
const act = (mode: "hidden" | "visible", children: ReactNode) => h(Activity, { mode, children });
const both = [["Html5Audio", H], ["@remotion/media", M]] as const;
const plain = { source: null, asset: "/public/a.wav", localFrame: 0, volume: 1, monoVolume: 1, playbackRate: 1, looped: false, trimStart: 0, trimEnd: null };

test("both components, with the volume of a file with one channel", async () => {
  assert.equal(Audio, Html5Audio);
  assert.deepEqual(await heard(() => H()), { sounds: [{ ...plain, monoVolume: 0.7071 }], stops: [] });
  assert.deepEqual(await heard(() => M()), { sounds: [plain], stops: [] });
  assert.deepEqual(await heard(() => M({ volume: 0.25, playbackRate: 2, loop: true, trimBefore: 1.5, trimAfter: 9 }), 7), {
    sounds: [{ ...plain, localFrame: 7, volume: 0.25, playbackRate: 2, looped: true, trimStart: 1.5, trimEnd: 9 }],
    stops: [],
  });
});

for (const [name, A] of both) {
  test(`${name}: which frame of the sound it is`, async () => {
    const at = async (props: object, n: number, sound = {}) => (await heard(() => h(Sequence, props, A(sound)), n)).sounds.map(({ localFrame }) => localFrame);
    assert.deepEqual([await at({ from: 10 }, 9), await at({ from: 10 }, 10), await at({ from: 10 }, 14)], [[], [0], [4]]);
    assert.deepEqual(await at({ from: -5 }, 0), [5], "it began before the film");
    assert.deepEqual(await at({ from: 10, trimBefore: 5 }, 10), [5]);
    assert.deepEqual([await at({ durationInFrames: 3 }, 2), await at({ durationInFrames: 3 }, 3)], [[2], []]);
    const nested = await heard(() => h(Sequence, { from: 2 }, h(Sequence, { from: 3 }, A())), 6);
    assert.equal(nested.sounds[0]!.localFrame, 1);
  });

  test(`${name}: muted sounds and sounds past their end are not listed`, async () => {
    const none = { sounds: [], stops: [] };
    assert.deepEqual(await heard(() => A({ muted: true, toneFrequency: 2 })), none);
    assert.equal((await heard(() => A({ muted: false }))).sounds.length, 1);
    // Frames 10 to 15 of the file, and at twice the speed half as long.
    const trimmed = { trimBefore: 10, trimAfter: 15, preservePitch: false };
    assert.equal((await heard(() => A(trimmed), 4)).sounds.length, 1);
    assert.deepEqual(await heard(() => A(trimmed), 5), none);
    assert.equal((await heard(() => A({ ...trimmed, playbackRate: 2 }), 2)).sounds.length, 1);
    assert.deepEqual(await heard(() => A({ ...trimmed, playbackRate: 2 }), 3), none);
    assert.equal((await heard(() => A({ ...trimmed, loop: true }), 50)).sounds.length, 1);
  });

  test(`${name}: trims`, async () => {
    const trims = async (props: object) => {
      const { sounds, stops } = await heard(() => A(props));
      return [sounds[0]!.trimStart, sounds[0]!.trimEnd, ...stops];
    };
    assert.deepEqual(await trims({ trimBefore: 0.5 }), [0.5, null]);
    assert.deepEqual(await trims({ trimAfter: Infinity }), [0, null]);
    assert.deepEqual(await trims({ trimBefore: 10, durationInFrames: 5 }), [10, 15]);
    assert.deepEqual(await trims({ trimBefore: 10, durationInFrames: 5, trimAfter: 12 }), [10, 12]);
    assert.deepEqual(await trims({ trimBefore: 10, durationInFrames: 5, trimAfter: 90 }), [10, 15]);
    assert.deepEqual(await trims({ trimBefore: -1 }), [0, null, "trimBefore"]);
    assert.deepEqual(await trims({ trimBefore: NaN }), [0, null, "trimBefore"]);
    assert.deepEqual(await trims({ trimBefore: 5, trimAfter: 5 }), [5, null, "trimAfter"]);
    assert.deepEqual(await trims({ durationInFrames: 0 }), [0, null, "durationInFrames"]);
  });

  test(`${name}: the volume`, async () => {
    const volume = async (props: object, at = 0) => {
      const { sounds, stops } = await heard(() => A(props), at);
      return [sounds[0]!.volume, ...stops];
    };
    const ramp = (frame: number) => frame / 10;
    assert.deepEqual([await volume({ volume: ramp }), await volume({ volume: ramp }, 3), await volume({ volume: 2.5 })], [[0], [0.3], [2.5]]);
    assert.deepEqual(await volume({ volume: ramp, trimBefore: 30 }, 3), [0.3], "a trim does not move it");
    for (const wrong of [-0.1, NaN, Infinity, "1", () => -1, () => undefined]) assert.deepEqual(await volume({ volume: wrong }), [1, "volume"]);
    // The function gets the frame of the round, and only the file says how long that is.
    assert.deepEqual(await volume({ volume: ramp, loop: true }, 3), [1, "volume"]);
    assert.deepEqual(await volume({ volume: ramp, loop: true, loopVolumeCurveBehavior: "repeat" }, 3), [1, "volume"]);
    assert.deepEqual(await volume({ volume: ramp, loop: true, loopVolumeCurveBehavior: "extend" }, 3), [0.3]);
    assert.deepEqual(await volume({ volume: 0.5, loop: true }, 3), [0.5]);
    assert.deepEqual(await volume({ loop: true, loopVolumeCurveBehavior: "other" }), [1, "loopBehavior"]);
  });

  test(`${name}: a fade that goes on below 0 is one problem for all of its frames`, async () => {
    const Fade = () => A({ volume: interpolate(useCurrentFrame(), [0, 10, 20, 30], [0, 1, 1, 0]) });
    const problems = async (at: number) => {
      shown = () => h(Fade);
      return (await frame(host, "Film", at, { round: ++round })).diagnostics;
    };
    assert.deepEqual(await problems(30), []);
    const first = await problems(31);
    assert.deepEqual(first.map(({ message, fix }) => [message, fix]), [["it must be a number from 0, but it is below 0", 'If interpolate() makes it, give that extrapolateLeft: "clamp" and extrapolateRight: "clamp".']]);
    // The command joins the problems of all frames that say the same.
    const texts = (all: typeof first) => all.map(({ code, feature, message, fix }) => [code, feature, message, fix]);
    assert.deepEqual(texts(await problems(59)), texts(first));
  });

  test(`${name}: a volume function counts from the first frame that is heard`, async () => {
    /** The frame that the function gets, useCurrentFrame() beside it, and the frame of the sound. */
    const at = async (n: number, props: object, ...inner: object[]) => {
      const got: number[] = [];
      const Both = () => [h("i", { key: 0 }, got.push(useCurrentFrame()) && null), h(Fragment, { key: 1 }, A({ volume: (frame: number) => (got.push(frame), 1) }))];
      const { sounds, stops } = await heard(() => [props, ...inner].reduceRight<ReactNode>((child, around) => h(Sequence, around, child), h(Both)), n);
      assert.deepEqual([stops, sounds.length], [[], 1]);
      return [got.at(-1), got.at(-2), sounds[0]!.localFrame];
    };
    // Recorded, all of them.
    assert.deepEqual([await at(10, { from: 10, trimBefore: 5 }), await at(12, { from: 10, trimBefore: 5 })], [[0, 5, 5], [2, 7, 7]]);
    assert.deepEqual([await at(0, { from: -5 }), await at(3, { from: -5 })], [[0, 5, 5], [3, 8, 8]]);
    assert.deepEqual(await at(10, { from: 10 }, { from: -5 }), [0, 5, 5]);
    assert.deepEqual(await at(10, { from: 10, trimBefore: 5 }, { from: 0 }), [0, 5, 5]);
    assert.deepEqual(await at(13, { from: 10, trimBefore: 5 }, { from: 8 }), [0, 0, 0]);
  });

  test(`${name}: a sound in a hidden <Activity> is silent`, async () => {
    // Recorded: from the start, and from the first hidden frame on.
    const within = (isHidden: (n: number) => boolean, child: ReactNode): Show => (n) => act(isHidden(n) ? "hidden" : "visible", child);
    const none = { sounds: [], stops: [] };
    for (const child of [A(), h("div", null, h("p", null, A()))]) {
      const always = within(() => true, child);
      for (const n of [0, 1, 20]) assert.deepEqual(await heard(always, n), none);
      // In any order, because a worker takes the frames that are left.
      const later = within((n) => n >= 15, child);
      for (const n of [14, 15, 16, 3, 40, 0]) assert.equal((await heard(later, n)).sounds.length, n < 15 ? 1 : 0, `frame ${n}`);
    }
    const beside = await heard(() => h(Fragment, null, act("hidden", A()), A({ src: "/public/b.wav" })));
    assert.deepEqual(beside.sounds.map(({ asset }) => asset), ["/public/b.wav"]);
    // Of two equal sounds one is heard, and that is not the hidden one.
    const pair = await heard(() => h(Fragment, null, A({ volume: 0.1 }), act("hidden", A({ volume: 0.2 })), act("visible", A({ volume: 0.3 })), act("hidden", A({ volume: 0.4 }))));
    assert.deepEqual(pair.sounds.map(({ volume }) => volume), [A === H ? 0.1 : 0.3]);
  });

  // The sound itself stays listed, so that the render command can also say that its file is missing.
  const stops = async (props: object) => {
    const { sounds, stops } = await heard(() => A(props));
    assert.equal(sounds.length, 1);
    return stops;
  };

  test(`${name}: another speed with the same pitch is a stop`, async () => {
    assert.deepEqual(await stops({ playbackRate: 1.5, preservePitch: true }), ["preservePitch"]);
    assert.deepEqual(await stops({ playbackRate: 1.5, preservePitch: false }), []);
    assert.deepEqual(await stops({ playbackRate: 1, preservePitch: true }), []);
    // The docs give the two components another default.
    assert.deepEqual(await stops({ playbackRate: 1.5 }), A === H ? ["preservePitch"] : []);
  });

  test(`${name}: toneFrequency is a stop`, async () => {
    assert.deepEqual([await stops({ toneFrequency: 1.2 }), await stops({ toneFrequency: 1 })], [["toneFrequency"], []]);
  });

  test(`${name}: a speed that changes is a stop`, async () => {
    assert.deepEqual(await stops({ playbackRate: () => 1 }), ["playbackRate"]);
    for (const wrong of [0, -1, NaN, Infinity, "2"]) assert.deepEqual(await stops({ playbackRate: wrong }), ["playbackRate"]);
    // One worker may never see both speeds, so the records say it, and the render command compares them.
    const faster: Show = (n) => A({ playbackRate: n < 5 ? 1 : 2, preservePitch: false });
    for (const n of [4, 5, 0]) assert.deepEqual([(await heard(faster, n)).sounds[0]!.playbackRate, (await heard(faster, n)).stops], [n < 5 ? 1 : 2, []]);
  });

  test(`${name}: another sound of the file is a stop`, async () => {
    assert.deepEqual([await stops({ audioStreamIndex: 1 }), await stops({ audioStreamIndex: 0 })], [["audioStreamIndex"], []]);
  });

  test(`${name}: a sound in a frozen Sequence is silent, also further out`, async () => {
    // Recorded.
    const none = { sounds: [], stops: [] };
    assert.deepEqual(await heard(() => h(Sequence, { freeze: 3 }, A()), 9), none);
    assert.deepEqual(await heard(() => h(Sequence, { freeze: 3 }, h(Sequence, null, A({ toneFrequency: 2 }))), 9), none);
  });

  test(`${name}: a sound that begins between two frames`, async () => {
    // Recorded: the first sample at 48,000 Hz and 30 fps.
    for (const [from, sample] of [[10.5, 800], [10.2, 1280], [10.7, 480]] as const) {
      const show: Show = () => h(Sequence, { from }, A());
      assert.deepEqual((await heard(show, 10)).sounds, []);
      const all = [];
      for (const n of [11, 12, 60]) all.push((await heard(show, n)).sounds[0]!);
      assert.deepEqual(all.map(({ localFrame }) => localFrame), [0, 1, 49]);
      assert.equal(Math.round(all[0]!.trimStart * 1600 * 1e6) / 1e6, sample);
      assert.deepEqual(new Set(all.map(({ trimStart }) => trimStart)).size, 1);
    }
    // Recorded: the volume of the first frame is that of frame 0.5.
    assert.equal((await heard(() => h(Sequence, { from: 10.5 }, A({ volume: (n: number) => (n + 1) / 20 })), 11)).sounds[0]!.volume, 0.075);
    const fast = await heard(() => h(Sequence, { from: 10.5 }, A({ playbackRate: 2, preservePitch: false, trimBefore: 3 })), 12);
    assert.deepEqual([fast.sounds[0]!.localFrame, fast.sounds[0]!.trimStart], [1, 4]);
    assert.deepEqual((await heard(() => h(Sequence, { from: 10.5 }, A({ loop: true })), 12)).stops, ["loop"]);
    // 9.41 + 13.72 and such are on a frame.
    assert.equal((await heard(() => h(Sequence, { from: 0.1 }, h(Sequence, { from: 0.2 }, h(Sequence, { from: 0.7 }, A({ loop: true })))), 5)).sounds[0]!.trimStart, 0);
  });

  test(`${name}: a Sequence that ends between two frames`, async () => {
    // Recorded: frames 11 to 15, with 8,000 samples of Html5Audio and 7,200 of the other one.
    const show = (props: object = {}): Show => () => h(Sequence, { from: 10.5, durationInFrames: 5 }, A(props));
    const { trimStart, trimEnd, localFrame } = (await heard(show(), 15)).sounds[0]!;
    assert.deepEqual([localFrame, trimStart, trimEnd], [4, 0.5, A === H ? null : 5]);
    assert.deepEqual((await heard(show(), 16)).sounds, []);
    assert.equal((await heard(() => h(Sequence, { durationInFrames: 5 }, A()), 4)).sounds[0]!.trimEnd, null, "a whole frame needs no trim");
    assert.equal((await heard(() => h(Sequence, { durationInFrames: 2.5 }, h(Sequence, null, A())), 1)).sounds[0]!.trimEnd, A === H ? null : 2.5, "further out");
  });
}

test("the old names of the trims, which only Html5Audio has", async () => {
  const old = await heard(() => H({ startFrom: 10, endAt: 20 }));
  assert.deepEqual([old.sounds[0]!.trimStart, old.sounds[0]!.trimEnd, old.stops], [10, 20, []]);
  assert.deepEqual((await heard(() => H({ startFrom: 10, trimAfter: 20 }))).stops, ["startFrom"]);
  assert.deepEqual((await heard(() => M({ startFrom: 10 }))).stops, ["startFrom"]);
});

test("Audio of @remotion/media has times of its own, and Html5Audio has not", async () => {
  assert.deepEqual((await heard(() => M({ from: 4 }), 3)).sounds, []);
  assert.equal((await heard(() => M({ from: 4 }), 6)).sounds[0]!.localFrame, 2);
  assert.deepEqual((await heard(() => M({ hidden: true }))).sounds, []);
  assert.deepEqual((await heard(() => M({ freeze: 1 }))).sounds, []);
  assert.equal((await heard(() => H({ from: 4 }), 3)).sounds[0]!.localFrame, 3);
});

test("sounds come in the order of the tree, also when an earlier one is added later", async () => {
  const show: Show = (n) => h("div", null, h("p", null, n >= 2 && H({ src: "/first.wav" })), h(Fragment, null, h("b", null, M({ src: "/second.wav" }))), H({ src: "/third.wav" }));
  const names = async (n: number) => (await heard(show, n)).sounds.map(({ asset }) => asset);
  for (const n of [0, 2, 1, 3]) assert.deepEqual(await names(n), [...(n >= 2 ? ["/first.wav"] : []), "/second.wav", "/third.wav"], `frame ${n}`);
  assert.deepEqual(replayer.tree()[0]!.children!.map(({ tag }) => tag), ["p", "b"], "they are not in the tree");
});

test("of two equal sounds one is heard", async () => {
  const volumes = async (...all: ReactNode[]) => (await heard(() => h(Fragment, null, ...all), 9)).sounds.map(({ volume }) => volume);
  const pair = async (A: typeof H, other: object) => volumes(A({ volume: 0.1 }), A({ volume: 0.2, ...other }));
  // Recorded: the first of Html5Audio, and the last of @remotion/media.
  assert.deepEqual([await pair(H, {}), await pair(M, {})], [[0.1], [0.2]]);
  for (const A of [H, M]) {
    const two = [0.1, 0.2];
    assert.deepEqual(await pair(A, { src: "/public/b.wav" }), two);
    assert.deepEqual(await pair(A, { trimBefore: 1 }), two);
    assert.deepEqual(await pair(A, { trimAfter: 60 }), two);
    assert.deepEqual(await volumes(A({ volume: 0.1 }), h(Sequence, { from: 1 }, A({ volume: 0.2 }))), two, "a frame later");
    assert.deepEqual(await volumes(A({ volume: 0.1 }), h(Sequence, { durationInFrames: 50 }, A({ volume: 0.2 }))), two, "ends earlier");
  }
  assert.deepEqual(await volumes(H({ volume: 0.1 }), M({ volume: 0.2 })), [0.1, 0.2], "one of each");
});

test("the sounds of a loop, and the name in what a loop reports", async () => {
  const looped = (sound: ReactNode) => h(Sequence, { loop: true, durationInFrames: 10 }, sound);
  for (const [, A] of both) {
    const at = async (n: number) => (await heard(() => looped(h(Sequence, { from: 4, durationInFrames: 3 }, A())), n)).sounds.map(({ localFrame }) => localFrame);
    assert.deepEqual([await at(3), await at(4), await at(6), await at(7), await at(14), await at(26)], [[], [0], [2], [], [0], [2]]);
  }
  assert.deepEqual((await heard(() => looped(M({ from: 4 })), 25)).sounds.map(({ localFrame }) => localFrame), [1]);
  // As a sum of fractions can give it. A function for its volume then gets a frame that is not whole.
  round++;
  shown = () => looped(M({ from: 0.9999999999999999 }));
  const { bytes, diagnostics } = await frame(host, "Film", 1, { round });
  replayer.apply(bytes);
  assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV3003", "warning", "<Audio> in a loop with a fraction"]]);
});

test("a sound in a scene that slides takes no place", async () => {
  const scene = (sound: ReactNode) => h(TransitionSeries.Sequence, { durationInFrames: 10 }, h(AbsoluteFill), sound);
  for (const [, A] of both) {
    round++;
    shown = () => h(TransitionSeries, null, scene(A()), h(TransitionSeries.Transition, { timing: linearTiming({ durationInFrames: 4 }), presentation: slide() }), scene(A({ src: "/public/b.wav" })));
    const { bytes, diagnostics } = await frame(host, "Film", 7, { round });
    assert.equal(replayer.apply(bytes).sounds.length, 2);
    // Only what is said about the scene that leaves.
    assert.deepEqual(diagnostics.map(({ feature }) => feature), ["slide()"]);
    assert.doesNotMatch(diagnostics[0]!.message, /in its middle/);
  }
});

test("an address that has the file in it is not in the message", async () => {
  const { sounds } = await heard(() => h(Fragment, null, H({ src: "data:audio/wav;base64,AAAA" }), H({ src: "DATA:audio/wav;base64,BBBB" })));
  assert.deepEqual(sounds.map(({ asset }) => asset), ["data:", "data:"]);
});
