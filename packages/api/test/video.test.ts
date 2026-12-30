// Which time of its file a clip shows. The rules are those of docs/contracts/video.md.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ComponentType, createElement as h, Fragment, type ReactNode } from "react";
import type { ReplayedNode } from "./engine-host.ts";

const { frame, Replayer } = await import("./engine-host.ts");
const { Composition, Html5Video, OffthreadVideo, registerRoot, Sequence, useCurrentFrame, Video } = await import("../src/index.ts");
const { Video: MediaVideo } = await import("../src/remotion-media.ts");
const { engine } = await import("../src/engine.ts");
const { jsxDEV } = await import("../src/jsx-dev-runtime.ts");

type Show = (frame: number) => ReactNode;
let shown: Show = () => null;
let round = 0;
/** With each new `shown`, everything starts again. */
const Film = () => h(Fragment, { key: round }, shown(useCurrentFrame()));
const film = (fps: number) => h(Composition, { key: fps, id: `Film-${String(fps).replace(".", "-")}`, component: Film, width: 64, height: 48, fps, durationInFrames: 100_000_000 });
registerRoot(() => h(Fragment, null, film(30), film(29.97)));

const replayer = new Replayer();
const host = { engine, runJobs };
async function made(show: Show, at = 0, fps = "30") {
  if (shown !== show) round++;
  shown = show;
  const { bytes, diagnostics } = await frame(host, `Film-${fps}`, at, { round });
  replayer.apply(bytes);
  return { tree: replayer.tree(), ops: replayer.ops, sounds: replayer.sounds, diagnostics };
}
const clip = (component: unknown) => (props: object = {}) => h(component as ComponentType<object>, { src: "/public/a.mp4", muted: true, ...props } as object);
const [M, O, H] = [clip(MediaVideo), clip(OffthreadVideo), clip(Html5Video)];
const all = [["Video of @remotion/media", M, "canvas"], ["OffthreadVideo", O, "img"], ["Html5Video", H, "video"]] as const;

/** The fields of SetVideo, or null if there is no clip. */
async function moment(show: Show, at = 0, fps?: string): Promise<number[] | null> {
  const { tree, diagnostics } = await made(show, at, fps);
  assert.deepEqual(diagnostics, []);
  return tree[0]?.video ?? null;
}
const time = async (show: Show, at = 0) => (await moment(show, at))?.[0] ?? null;
/** The props that are reported, all of them as BV3004. */
async function stops(show: Show, at = 0): Promise<string[]> {
  const { tree, diagnostics } = await made(show, at);
  if (diagnostics.length > 0) assert.deepEqual(tree, [], "a clip that is reported is not shown");
  return diagnostics.map(({ code, severity, feature }) => {
    assert.deepEqual([code, severity], ["BV3004", "error"]);
    return /^<\w+ (\w+)>$/.exec(feature)![1]!;
  });
}

test("each component has its element, its rule and what that needs", async () => {
  assert.equal(Video, Html5Video);
  const props = { className: "c", style: { width: 20 }, id: "a", volume: 0.5, onError: () => {}, name: "n", pauseWhenBuffering: true };
  const element = (tag: string, video: number[]): ReplayedNode => ({ tag, className: "c", style: [["width", "20px"]], attributes: [["id", "a"], ["src", "/public/a.mp4"]], source: null, video, children: [] });
  assert.deepEqual((await made(() => M(props), 3)).tree, [element("canvas", [0.1, 1, 0, 0, 0, 1, 0])]);
  assert.deepEqual((await made(() => O(props), 3)).tree, [element("img", [0.1, 2, 0, 0, 0, 0, 0])]);
  assert.deepEqual((await made(() => H(props), 3)).tree, [element("video", [0.1, 3, 0, 0, 0, 0, 30])]);
  // The number that the project wrote, and not 30000/1001.
  assert.deepEqual(await moment(() => H(), 1_000_000, "29-97"), [1_000_000 / 29.97, 3, 0, 0, 0, 0, 29.97]);
});

test("the element counts as written where the project wrote the component", async () => {
  for (const component of [MediaVideo, OffthreadVideo, Html5Video]) {
    const { tree } = await made(() => jsxDEV(component as never, { src: "a.mp4", muted: true } as never, undefined, false, { fileName: "src/A.tsx", lineNumber: 4, columnNumber: 7 }));
    assert.equal(tree[0]!.source, "src/A.tsx:4:7");
  }
});

for (const [name, V, tag] of all) {
  test(`${name}: trim and speed`, async () => {
    assert.deepEqual([await time(() => V()), await time(() => V(), 45)], [0, 1.5]);
    assert.equal(await time(() => V({ trimBefore: 15 }), 15), 1);
    assert.equal(await time(() => V({ trimBefore: 7, playbackRate: 1.5 }), 5), (7 + 7.5) / 30);
    assert.equal(await time(() => h(Sequence, { from: 10, layout: "none" }, V({ playbackRate: 0.5 })), 13), 1.5 / 30);
  });

  test(`${name}: how long it is there`, async () => {
    const last = async (show: Show, end: number) => {
      assert.notEqual(await time(show, end), null);
      assert.equal(await time(show, end + 1), null);
    };
    await last(() => V({ durationInFrames: 5 }), 4);
    // Recorded: the end is not rounded.
    await last(() => V({ durationInFrames: 20, playbackRate: 1.5 }), 13);
    await last(() => V({ durationInFrames: 25, playbackRate: 1.5 }), 16);
    await last(() => V({ trimBefore: 10, trimAfter: 14 }), 3);
    await last(() => V({ trimBefore: 10, trimAfter: 14, durationInFrames: 2 }), 1);
    await last(() => V({ trimBefore: 10, trimAfter: 14, durationInFrames: 20 }), 3);
    await last(() => h(Sequence, { durationInFrames: 3, layout: "none" }, V()), 2);
    assert.notEqual(await time(() => V({ durationInFrames: null, trimAfter: Infinity }), 5000), null);
  });

  test(`${name}: the same element goes on, with only its new time in the message`, async () => {
    const show = () => V({ style: { width: 5 } });
    assert.deepEqual((await made(show, 4)).ops.slice(-5), ["Create", "SetStyle", "SetAttribute", "SetVideo", "Insert"]);
    assert.deepEqual((await made(show, 5)).ops, ["SetVideo"]);
    assert.deepEqual((await made(show, 5)).ops, []);
    // The way to a frame does not matter.
    const { tree } = await made(show, 4);
    assert.deepEqual([tree[0]!.tag, tree[0]!.video![0]], [tag, 4 / 30]);
    // Nor may the sound or another time make a new element: a ref would change, and animations would start again.
    const changes: [string, (n: number) => object, string[]][] = [
      ["muted", (n) => ({ muted: n < 5 }), ["SetVideo"]],
      ["sound", (n) => ({ muted: n >= 5 }), ["SetVideo"]],
      ["durationInFrames", (n) => (n < 5 ? {} : { durationInFrames: 50 }), ["SetVideo"]],
      ["playbackRate", (n) => (n < 5 ? {} : { playbackRate: 1 }), ["SetVideo"]],
      ...(V === M ? ([["freeze", (n) => (n < 5 ? {} : { freeze: 4 }), []]] as [string, (n: number) => object, string[]][]) : []),
    ];
    for (const [what, props, ops] of changes) {
      const other = (n: number) => V(props(n));
      await made(other, 4);
      const { ops: sent, diagnostics } = await made(other, 5);
      assert.deepEqual([sent, diagnostics], [ops, []], what);
    }
    assert.deepEqual((await made((n) => h("p", null, V({ trimBefore: n % 2, playbackRate: 1 })), 3)).tree[0]!.children![0]!.video![0], 4 / 30);
  });

  test(`${name}: values that make no sense, and props that would change the picture`, async () => {
    for (const wrong of [-1, NaN, Infinity, "3"]) assert.deepEqual(await stops(() => V({ trimBefore: wrong })), ["trimBefore"]);
    for (const wrong of [0, -2, NaN, Infinity, "1", () => 1]) assert.deepEqual(await stops(() => V({ playbackRate: wrong })), ["playbackRate"]);
    for (const wrong of [0, -2, NaN, "1"]) assert.deepEqual(await stops(() => V({ durationInFrames: wrong })), ["durationInFrames"]);
    for (const wrong of [5, 4, NaN, "9"]) assert.deepEqual(await stops(() => V({ trimBefore: 5, trimAfter: wrong })), ["trimAfter"]);
    assert.deepEqual(await stops(() => V({ effects: [{}], onVideoFrame: () => {}, transparent: true, toneMapped: false, cropLeft: 0.5 })), ["effects", "onVideoFrame", "transparent", "toneMapped", "cropLeft"]);
    assert.deepEqual(await stops(() => V({ effects: [], onVideoFrame: undefined, transparent: false, toneMapped: true, cropLeft: 0 })), []);
    for (const src of [undefined, "", 5]) assert.deepEqual(await stops(() => V({ src })), ["src"]);
  });

  test(`${name}: in a Sequence that is frozen`, async () => {
    const frozen = (freeze: number, props = {}) => () => h(Sequence, { from: 10, freeze, layout: "none" }, V(props));
    assert.deepEqual([await time(frozen(2), 12), await time(frozen(0), 12)], [2 / 30, 0]);
    const { tree, diagnostics } = await made(frozen(-3), 12);
    assert.deepEqual([tree, diagnostics.map(({ code, message }) => [code, /frozen at frame -3,/.test(message)])], [[], [["BV3004", true]]]);
  });

  test(`${name}: a speed that changes from frame to frame`, async () => {
    const show = (n: number) => V({ playbackRate: n < 10 ? 1 : 2 });
    assert.deepEqual([await stops(show, 3), await stops(show, 9), await stops(show, 10)], [[], [], ["playbackRate"]]);
    assert.deepEqual([await stops((n) => show(n), 12), await stops((n) => V({ playbackRate: n < 0 ? 1 : 2 }), 12)], [[], []], "one frame alone cannot tell");
  });

  test(`${name}: more than 500,000 seconds`, async () => {
    assert.equal(await time(() => V(), 15_000_000), 500_000);
    const { tree, diagnostics } = await made(() => V(), 15_000_001);
    assert.deepEqual([tree, diagnostics.map(({ code }) => code)], [[], ["BV3004"]]);
  });

  test(`${name}: a clip that is not muted lists its sound`, async () => {
    const { sounds, tree } = await made(() => V({ muted: false, volume: 0.5, trimBefore: 6 }), 3);
    assert.deepEqual(sounds.map(({ asset, localFrame, volume, trimStart }) => [asset, localFrame, volume, trimStart]), [["/public/a.mp4", 3, 0.5, 6]]);
    assert.equal(tree[0]!.video![0], 0.3);
    assert.deepEqual((await made(() => V(), 3)).sounds, []);
    const { diagnostics } = await made(() => V({ muted: false, toneFrequency: 2 }));
    assert.deepEqual(diagnostics.map(({ code, feature }) => [code, feature]), [["BV7003", `<${/^\w+/.exec(tag === "canvas" ? "Video" : name)![0]} toneFrequency>`]]);
  });
}

for (const [name, V] of [all[0], all[2]]) {
  test(`${name}: rounds of whole frames`, async () => {
    const show = () => V({ loop: true, trimBefore: 3, durationInFrames: 6 });
    const seen = [];
    for (const n of [0, 5, 6, 11, 12, 600]) seen.push((await moment(show, n))!.slice(0, 5));
    const rule = V === M ? 1 : 3;
    assert.deepEqual(seen, [3, 8, 3, 8, 3, 3].map((position) => [position / 30, rule, 1, 3 / 30, 6 / 30]));
    // Recorded: what is left of a frame goes on into the next round.
    assert.equal(await time(() => V({ loop: true, durationInFrames: 20, playbackRate: 1.5 }), 14), 1 / 30);
    // Ten times 0.1 is less than 1 if it is added up, and 3 * 0.1 is more than 0.3. Neither may show the end of a round.
    for (const [rate, length] of [[0.1, 0.3], [0.7, 2.1], [1.1, 3.3], [5.99, 6]] as const) {
      for (let n = 0; n < 60; n++) {
        const [t, , , from, long] = (await moment(() => V({ loop: true, durationInFrames: length, playbackRate: rate }), n))!;
        assert.ok(from! <= t! && t! < from! + long! - 5e-10, `${rate} ${length} ${n}`);
        const exact = (Math.round(rate * 100) * n) % Math.round(length * 100);
        assert.ok(Math.abs(t! * 30 - exact / 100) < 1e-9, `${rate} ${length} ${n}: ${t! * 30}`);
      }
    }
    assert.deepEqual(await stops(() => V({ loop: true, durationInFrames: 1e-12 })), ["durationInFrames"]);
    assert.deepEqual(await stops(() => V({ loop: true, trimAfter: 9 })), ["trimAfter"]);
  });

  test(`${name}: rounds of the whole file are left to the layout`, async () => {
    const rule = V === M ? 1 : 3;
    assert.deepEqual((await moment(() => V({ loop: true, trimBefore: 15 }), 600))!.slice(0, 5), [20.5, rule, 2, 0.5, 0]);
    assert.deepEqual((await moment(() => V({ loop: true }), 600))!.slice(0, 5), [20, rule, 2, 0, 0]);
  });
}

test("Html5Video does not give autoPlay and controls to its element", async () => {
  const { tree, diagnostics } = await made(() => H({ autoPlay: true, controls: true, title: "t" }));
  assert.deepEqual([tree[0]!.attributes, diagnostics], [[["src", "/public/a.mp4"], ["title", "t"]], []]);
});

test("only OffthreadVideo has no loop", async () => {
  assert.deepEqual(await stops(() => O({ loop: true })), ["loop"]);
  assert.deepEqual(await stops(() => O({ loop: false })), []);
});

test("Video of @remotion/media has a place in time and a fit of its own", async () => {
  assert.deepEqual([await time(() => M({ from: 10 }), 9), await time(() => M({ from: 10 }), 13), await time(() => M({ from: 10, durationInFrames: 4 }), 14)], [null, 0.1, null]);
  assert.deepEqual([await time(() => M({ freeze: 6 }), 50), await time(() => M({ hidden: true }), 50)], [0.2, null]);
  for (const other of [{ trimBefore: 1 }, { playbackRate: 2 }, { loop: true }]) assert.deepEqual(await stops(() => M({ freeze: 6, ...other })), ["freeze"]);
  for (const [index, objectFit] of [undefined, "cover", "fill", "none", "scale-down"].entries()) assert.equal((await moment(() => M({ objectFit })))![5], index + 1);
  assert.deepEqual(await stops(() => M({ objectFit: "Cover" })), ["objectFit"]);
  assert.deepEqual(await stops(() => M({ startFrom: 4 })), ["startFrom"]);
});

test("the older two have old names for the trims, and no `from`", async () => {
  for (const V of [O, H]) {
    const show = () => V({ startFrom: 15, endAt: 20 });
    assert.deepEqual([await time(show, 4), await time(show, 5)], [19 / 30, null]);
    assert.deepEqual(await stops(() => V({ startFrom: 15, trimAfter: 20 })), ["startFrom"]);
    assert.deepEqual(await stops(() => V({ from: 15 })), ["from"]);
  }
});
