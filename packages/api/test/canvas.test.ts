// The 2D context of a <canvas>, if the time follows the video. What Chrome shows for the same programs is in observed-canvas.json, see
// fixtures/canvas/record.mjs. The list of shapes is turned into pixels here, for rectangles at whole pixels.
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, type Drawn, Replayer, type ReplayedNode } from "./engine-host.ts";
import { namesIn, readFont } from "../src/canvas-font.ts";
import { CASES, NO_COLORS } from "./fixtures/canvas/cases.mjs";
import { REFUSED, TAKEN } from "./fixtures/canvas/fonts.mjs";
import { colorOf } from "../src/canvas.ts";

const NAMES = Object.keys(CASES);
const observed = JSON.parse(readFileSync(new URL("observed-canvas.json", import.meta.url), "utf8")) as Record<string, { pixels: string[]; value: unknown }>;

const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
let script: string;
try {
  writeFileSync(join(folder, "package.json"), "{}");
  copyFileSync(join(import.meta.dirname, "fixtures/canvas/cases.mjs"), join(folder, "cases.mjs"));
  writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
    import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from "react";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    import { CASES } from "./cases.mjs";
    globalThis.told = {};
    const Program = ({ name }) => {
      const ref = useRef(null);
      useLayoutEffect(() => { const value = CASES[name](ref.current, ref.current.getContext("2d")); told[name] = value === undefined ? null : value; }, []);
      return h("canvas", { ref, width: 8, height: 6 });
    };
    /** Another program in each frame, with a canvas of its own. */
    const One = () => { const name = Object.keys(CASES)[useCurrentFrame()]; return h(Program, { key: name, name }); };
    /** Runs a text of code with the canvas and its context in each frame. */
    const Code = ({ code, size }) => {
      const frame = useCurrentFrame();
      const ref = useRef(null);
      const kept = useRef(null);
      useLayoutEffect(() => { kept.current ??= ref.current.getContext("2d"); CODES[code](ref.current, kept.current, frame); });
      return h("div", null, h("canvas", { ref, width: 8 + (size ? frame : 0), height: 6 }));
    };
    const circle = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill(); };
    const CODES = {
      circles: (_, c) => { c.fillStyle = "rgba(1, 2, 3, 0.5)"; circle(c, 1.5, 2.25, 3); c.translate(1, 2); c.scale(2, 2); c.fillStyle = "#fff"; circle(c, 1, 1, 0.5); circle(c, 1, 1, 0); c.beginPath(); c.arc(0, 0, 1, 1, 9, false); c.fill(); c.fill(); c.beginPath(); c.arc(0, 0, NaN, 0, 7); c.fill(); },
      ellipses: (_, c) => { const one = (...all) => { c.beginPath(); c.ellipse(...all); c.closePath(); c.fill(); }; one(1.5, 2.25, 3, 1, 0.5, 0, 2 * Math.PI); c.translate(1, 2); c.scale(2, 2); c.fillStyle = "#fff"; one(1, 1, 0.5, 2, -7, 9, 1, true); },
      corners: (_, c) => { c.scale(1, 3); c.moveTo(0.5, 1); c.lineTo(5, 0); c.lineTo(4, 1); c.lineTo(-2, 1.5); c.closePath(); c.fill(); },
      three: (_, c) => { c.moveTo(0, 0); c.lineTo(5, 0); c.lineTo(4, 1); c.fill(); },
      five: (_, c) => { for (const x of [0, 1, 2, 3, 4]) c.lineTo(x, x * x); c.fill(); },
      twoOfFour: (_, c) => { for (const at of [0, 4]) { c.moveTo(at, 0); c.lineTo(at + 1, 0); c.lineTo(at, 1); c.lineTo(at + 1, 1); } c.fill(); },
      fromCircle: (_, c) => { c.arc(1, 1, 1, 0, 7); c.lineTo(5, 5); },
      afterClosing: (_, c) => { c.moveTo(0, 0); c.lineTo(1, 1); c.closePath(); c.lineTo(5, 5); },
      toCircle: (_, c) => { c.moveTo(0, 0); c.arc(1, 1, 1, 0, 7); },
      toEllipse: (_, c) => { c.lineTo(0, 0); c.ellipse(1, 1, 1, 2, 0, 0, 7); },
      halfEllipse: (_, c) => c.ellipse(1, 1, 1, 2, 0, 0, 3),
      belowEllipse: (_, c) => c.ellipse(1, 1, 1, -2, 0, 0, 7),
      stretched: (_, c) => { c.scale(1, 2); c.ellipse(1, 1, 1, 2, 0, 0, 7); },
      mirrored: (_, c) => { c.scale(-1, -1); c.ellipse(1, 1, 1, 2, 0, 0, 7); },
      grows: (_, c, frame) => c.fillRect(frame, 0, 1, 1),
      again: (_, c, frame) => { c.clearRect(0, 0, 8, 6); c.fillRect(frame, 0, 1, 1); },
      once: (_, c, frame) => { if (frame === 0) c.fillRect(0, 0, 1, 1); },
      many: (_, c) => { for (let i = 0; i <= 100000; i++) c.fillRect(0, 0, 1, 1); },
      webgl: (canvas) => canvas.getContext("webgl"),
      bitmap: (canvas) => canvas.getContext("2d", { alpha: false }),
      large: (canvas) => { canvas.width = 20000; canvas.getContext("2d"); },
      text: (_, c) => c.strokeText("a", 0, 0),
      measure: (_, c) => c.measureText("a"),
      spacing: (_, c) => { c.letterSpacing = "1px"; },
      narrow: (_, c) => c.fillText("a", 0, 0, 5),
      wide: (_, c) => { c.scale(2, 1); c.fillText("a", 0, 0); },
      upsideDown: (_, c) => { c.scale(-1, -1); c.fillText("a", 0, 0); },
      font: (_, c) => { c.font = "12px/2 a"; },
      align: (_, c) => { c.textAlign = "justify"; },
      baseline: (_, c) => { c.textBaseline = "bottom"; },
      readFont: (_, c) => c.font,
      write: (_, c) => {
        c.fillText("a", 1.5, 2);
        c.font = "italic bold 20px Poppins, 'PT Serif'"; c.textAlign = "center"; c.textBaseline = "top"; c.fillStyle = "#fff";
        c.translate(1, 2); c.scale(2, 2);
        c.fillText(" a\\t\\nb  c ", 1, -3);
        c.textAlign = "end"; c.textBaseline = "middle";
        c.fillText(5, 0, 0);
        // Nothing of these is there in a browser either.
        c.fillText("", 0, 0); c.fillText(" \\n ", 0, 0); c.fillText("a", NaN, 0);
        c.font = "0px a"; c.fillText("a", 0, 0);
      },
      textAfterReset: (canvas, c) => { c.font = "italic 900 20px a"; c.textAlign = "right"; c.textBaseline = "top"; c.fillText("b", 0, 0); canvas.width = 9; c.fillText("a", 3, 4); },
      invisible: (_, c) => { c.fillStyle = "transparent"; c.fillText("a", 1, 2); c.scale(0, 0); c.fillStyle = "#000"; c.fillText("a", 1, 2); },
      grown: (canvas, c) => { c.fillRect(0, 0, 1, 1); canvas.width = 20000; },
      grownAttribute: (canvas, c) => { canvas.setAttribute("height", "16385"); c.fillRect(0, 0, 1, 1); },
      largest: (canvas, c) => { canvas.width = 20000; canvas.width = 16384; c.fillRect(0, 0, 1, 1); },
      clearedTooFar: (_, c) => { c.fillRect(0, 0, 8, 6); c.scale(1e300, 1e300); c.scale(1e300, 1e300); c.clearRect(0, 0, 8, 6); },
      clearedTooLarge: (_, c) => { c.fillRect(0, 0, 8, 6); c.translate(-1e308, 0); c.translate(-1e308, 0); c.clearRect(0, 0, 8, 6); },
      filledTooFar: (_, c) => { c.scale(1e300, 1); c.scale(1e300, 1); c.fillRect(0, 0, 8, 6); },
      circleTooFar: (_, c) => { c.scale(1e300, 1e300); c.scale(1e300, 1e300); c.beginPath(); c.arc(0, 0, 0, 0, 7); c.fill(); },
      stroke: (_, c) => { c.strokeStyle = "red"; },
      alpha: (_, c) => { c.globalAlpha = 0.5; },
      lighter: (_, c) => { c.globalCompositeOperation = "lighter"; },
      read: (_, c) => c.fillStyle,
      list: (_, c) => ({ ...c }),
      image: (_, c) => c.drawImage(c.canvas, 0, 0),
      color: (_, c) => { c.fillStyle = "oklch(0.5 0.1 20)"; },
      noColor: (_, c) => { c.fillStyle = "nonsense"; },
      gradient: (_, c) => { c.fillStyle = {}; },
      part: (_, c) => { c.fillRect(0, 0, 8, 6); c.clearRect(0, 0, 4, 6); },
      tooFar: (_, c) => { c.scale(1e200, 1); c.fillRect(1e200, 0, 1, 1); },
      half: (_, c) => c.arc(0, 0, 1, 0, Math.PI),
      backwards: (_, c) => c.arc(0, 0, 1, 0, 2 * Math.PI, true),
      below: (_, c) => c.arc(0, 0, -1, 0, 7),
      two: (_, c) => { c.beginPath(); c.arc(1, 1, 1, 0, 7); c.arc(3, 3, 1, 0, 7); c.fill(); },
      ellipse: (_, c) => { c.scale(1, 2); c.arc(0, 0, 1, 0, 7); },
      turned: (_, c) => c.setTransform(0, 1, 1, 0, 0, 0),
      matrix: (_, c) => c.setTransform({ a: 2 }),
      rule: (_, c) => c.fill("evenodd"),
      pixels: (_, c) => c.getImageData(0, 0, 2, 2),
      pixel: (_, c) => { c.fillStyle = "rgba(0, 0, 0, 0.5)"; c.fillRect(0, 0, 8, 6); c.getImageData(0, 0, 1, 1); },
      url: (canvas) => canvas.toDataURL(),
    };
    /** A listener for resize that draws. It is called more than once in a frame. */
    const Listens = ({ clears }) => {
      const ref = useRef(null);
      useEffect(() => {
        const draw = () => { const c = ref.current.getContext("2d"); if (clears) c.clearRect(0, 0, 8, 6); c.fillRect(0, 0, 1, 1); };
        window.addEventListener("resize", draw);
        return () => window.removeEventListener("resize", draw);
      }, [clears]);
      return h("canvas", { ref, width: 8, height: 6 });
    };
    const Lettered = ({ at, family = "Poppins" }) => {
      const ref = useRef(null);
      const [isLoaded, setLoaded] = useState(false);
      useLayoutEffect(() => {
        const face = new FontFace("Poppins", "url(/p.ttf)");
        document.fonts.add(face);
        void face.loaded.then(() => setLoaded(true));
        return () => void document.fonts.delete(face);
      }, []);
      useLayoutEffect(() => {
        const c = ref.current.getContext("2d");
        if (at === "both") c.clearRect(0, 0, 8, 6);
        if (at === "first" ? isLoaded : at === "loaded" && !isLoaded) return;
        c.font = "20px " + family + ", serif";
        c.fillText("a", 1, 2);
      }, [isLoaded]);
      return h("canvas", { ref, width: 8, height: 6 });
    };
    const scenes = { One, Code, Listens, Lettered };
    registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 9, height: 7, fps: 30, durationInFrames: 100 })));
  `);
  script = await bundled(join(folder, "index.ts"));
} finally {
  rmSync(folder, { recursive: true, force: true });
}

type Realm = ReturnType<typeof bareRealm>;
const open = async (realm: Realm = bareRealm(), before = "") => {
  const host = await load(realm, `globalThis.bloodVideo = { time: "video" };\n${before}${script}`);
  const replayer = new Replayer();
  return async (composition: string, props: object, frame = 0) => {
    const result = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame });
    const errors = result.diagnostics.filter(({ severity }) => severity === "error");
    const tree = result.status === "frame" ? replayer.apply(result.bytes).tree() : [];
    const find = (nodes: readonly ReplayedNode[]): ReplayedNode | undefined => nodes.find(({ tag }) => tag === "canvas") ?? nodes.map(({ children }) => find(children ?? [])).find((found) => found !== undefined);
    return { drawn: find(tree)?.drawn, ops: replayer.ops, errors: errors.map(({ code, feature }) => `${code} ${feature}`), messages: errors.map(({ message }) => message) };
  };
};
/** With the later one on top. Only for rectangles that are opaque or alone in their place. */
function pixelsOf({ width, height, shapes }: Drawn): string[] {
  const pixels = Array.from({ length: height }, () => Array.from({ length: width }, () => "00000000"));
  for (const [at, { kind, color, numbers }] of shapes.entries()) {
    let [x, y, w, h] = numbers as [number, number, number, number];
    if (kind === 5) continue; // The rest of the one before.
    if (kind === 4) {
      // The corners of a rectangle, in any order.
      const [columns, rows] = [0, 1].map((side) => [...numbers, ...shapes[at + 1]!.numbers].filter((_, i) => i % 2 === side)) as [number[], number[]];
      assert.deepEqual([new Set(columns).size, new Set(rows).size, shapes[at + 1]!.kind], [2, 2, 5]);
      [x, y] = [Math.min(...columns), Math.min(...rows)];
      [w, h] = [Math.max(...columns) - x, Math.max(...rows) - y];
    } else assert.equal(kind, 0);
    for (let row = Math.max(0, y); row < Math.min(height, y + h); row++) for (let column = Math.max(0, x); column < Math.min(width, x + w); column++) pixels[row]![column] = color;
  }
  return pixels.map((row) => row.join(" "));
}
/** Chrome gives the colour of a translucent pixel back with an error of its own, so there only alpha counts. */
const comparable = (rows: readonly string[]) => rows.map((row) => row.split(" ").map((pixel) => (pixel.endsWith("ff") ? pixel : pixel.slice(6))).join(" "));

async function compare(realm: Realm) {
  const show = await open(realm);
  const wrong: unknown[] = [];
  for (const [frame, name] of NAMES.entries()) {
    const { drawn, errors } = await show("One", {}, frame);
    const got = { errors, pixels: drawn && comparable(pixelsOf(drawn)), value: JSON.parse(realm.run(`JSON.stringify(told[${JSON.stringify(name)}])`)) as unknown };
    const wanted = { errors: [], pixels: comparable(observed[name]!.pixels), value: observed[name]!.value };
    if (JSON.stringify(got) !== JSON.stringify(wanted)) wrong.push({ name, got, wanted });
  }
  assert.deepEqual(wrong, []);
}
test("every program shows what Chrome shows, in V8 and in QuickJS", async (t) => {
  assert.deepEqual(Object.keys(observed), NAMES);
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  await compare(bareRealm());
  await compare(quickjs);
});

test("circles are a middle and a radius in the pixels of the canvas", async () => {
  const { drawn, errors } = await (await open())("Code", { code: "circles" });
  assert.deepEqual(errors, []);
  const ring = { kind: 1, color: "ffffffff" };
  assert.deepEqual(drawn, { width: 8, height: 6, shapes: [
    { kind: 1, color: "01020380", numbers: [1.5, 2.25, 3, 0] },
    { ...ring, numbers: [3, 4, 1, 0] },
    { ...ring, numbers: [1, 2, 2, 0] },
    { ...ring, numbers: [1, 2, 2, 0] },
  ] });
});
test("an ellipse and a shape with four corners are two entries each", async () => {
  const show = await open();
  const black = { color: "000000ff" };
  const { drawn, errors } = await show("Code", { code: "ellipses" });
  assert.deepEqual(errors, []);
  assert.deepEqual(drawn!.shapes, [
    { ...black, kind: 2, numbers: [1.5, 2.25, 3, 1] }, { ...black, kind: 3, numbers: [0.5, 0, 0, 0] },
    { color: "ffffffff", kind: 2, numbers: [3, 4, 1, 4] }, { color: "ffffffff", kind: 3, numbers: [-7, 0, 0, 0] },
  ]);
  assert.deepEqual((await (await open())("Code", { code: "corners" })).drawn!.shapes, [{ ...black, kind: 4, numbers: [0.5, 3, 5, 0] }, { ...black, kind: 5, numbers: [4, 3, -2, 4.5] }]);
});
test("what is on it stays until it is cleared, and is sent only if it has changed", async () => {
  const counts = async (code: string, size = false) => {
    const show = await open();
    const out = [];
    for (let frame = 0; frame < 3; frame++) {
      const { drawn, ops } = await show("Code", { code, size }, frame);
      out.push([drawn!.shapes.length, ops.includes("SetDrawing")]);
    }
    return out;
  };
  assert.deepEqual(await counts("grows"), [[1, true], [2, true], [3, true]]);
  assert.deepEqual(await counts("again"), [[1, true], [1, true], [1, true]]);
  assert.deepEqual(await counts("once"), [[1, true], [1, false], [1, false]]);
  // React writes another width, which clears it.
  assert.deepEqual(await counts("once", true), [[1, true], [0, true], [0, true]]);
});
test("a listener for resize has to draw the same each time", async () => {
  assert.deepEqual((await (await open())("Listens", { clears: true })).errors, []);
  assert.deepEqual((await (await open())("Listens", { clears: false })).errors, ["BV3008 a listener for \"resize\""]);
});
test("everything else is an error with its name", async () => {
  const said = async (code: string) => {
    const { errors } = await (await open())("Code", { code });
    assert.equal(errors.length, 1, `${code}: ${errors.join()}`);
    return errors[0]!.replace("BV3006 canvas: ", "");
  };
  const wanted = {
    webgl: 'getContext("webgl")', bitmap: 'getContext("2d", { alpha })', large: 'getContext("2d")', text: "strokeText", measure: "measureText", spacing: "letterSpacing", narrow: "fillText()", wide: "fillText()", upsideDown: "fillText()", font: 'font = "12px/2 a"', align: 'textAlign = "justify"', baseline: 'textBaseline = "bottom"', readFont: "font", stroke: "strokeStyle", alpha: "globalAlpha", read: "fillStyle", lighter: 'globalCompositeOperation = "lighter"',
    list: "the list of what is in its context", image: "drawImage", color: 'fillStyle = "oklch(0.5 0.1 20)"', noColor: 'fillStyle = "nonsense"', gradient: "fillStyle", part: "clearRect()",
    tooFar: "fill", half: "arc()", backwards: "arc()", below: "arc()", two: "fill()", three: "fill()", five: "fill()", twoOfFour: "fill()", fromCircle: "lineTo()", afterClosing: "lineTo()", toCircle: "arc()", toEllipse: "ellipse()", halfEllipse: "ellipse()", belowEllipse: "ellipse()", stretched: "ellipse()", mirrored: "ellipse()", ellipse: "arc()", turned: "setTransform()", matrix: "setTransform()", rule: "fill()", pixels: "getImageData()",
    clearedTooFar: "clearRect()", clearedTooLarge: "clearRect()", filledTooFar: "fill", circleTooFar: "fill", grown: "BV3006 canvas", grownAttribute: "BV3006 canvas",
    pixel: "getImageData()", many: "fill", url: "BV3006 canvas ref: toDataURL",
  };
  for (const [code, feature] of Object.entries(wanted)) assert.equal(await said(code), feature, code);
});
test("a text is two entries, with its place and its font", async () => {
  const drawn = async (code: string) => {
    const { drawn, errors } = await (await open())("Code", { code });
    assert.deepEqual(errors, [], code);
    return drawn!.shapes.map(({ kind, color, numbers, texts }) => [kind, color, ...(texts === undefined ? numbers : [...texts, ...numbers.slice(2)])]);
  };
  const family = "Poppins, 'PT Serif'";
  assert.deepEqual(await drawn("write"), [
    [6, "000000ff", 1.5, 2, 1, 10], [7, "000000ff", "a", "sans-serif", 400, 0],
    [6, "ffffffff", 3, -4, 2, 20], [7, "ffffffff", " a  b  c ", family, 700, 1 + 2 + 6],
    [6, "ffffffff", 1, 2, 2, 20], [7, "ffffffff", "5", family, 700, 1 + 4 + 12],
  ]);
  assert.deepEqual(await drawn("textAfterReset"), [[6, "000000ff", 3, 4, 1, 10], [7, "000000ff", "a", "sans-serif", 400, 0]]);
  assert.deepEqual(await drawn("invisible"), []);
});
test("a text keeps the fonts that were there when it was drawn", async () => {
  const errors = async (props: object) => (await (await open())("Lettered", props)).errors;
  assert.deepEqual(await errors({ at: "first" }), ["BV3006 canvas: fillText()"]);
  assert.deepEqual(await errors({ at: "first", family: "'poppins'" }), ["BV3006 canvas: fillText()"]);
  for (const props of [{ at: "loaded" }, { at: "both" }, { at: "first", family: "Other" }]) assert.deepEqual(await errors(props), [], JSON.stringify(props));
});
test("the font of a canvas is read as in a browser, or it is an error", () => {
  const observedFonts = JSON.parse(readFileSync(new URL("observed-canvas-fonts.json", import.meta.url), "utf8")) as { taken: Record<string, string | null>; refused: object };
  assert.deepEqual([Object.keys(observedFonts.taken), Object.keys(observedFonts.refused)], [TAKEN, REFUSED]);
  // What a browser gives back is in a form that we read too.
  const read = (text: string | null) => {
    const font = text === null ? null : readFont(text);
    return font && { ...font, family: namesIn(font.family) };
  };
  for (const [text, given] of Object.entries(observedFonts.taken)) {
    assert.notEqual(read(text), null, text);
    assert.deepEqual(read(text), read(given), text);
  }
  for (const text of REFUSED) assert.equal(readFont(text), null, text);
});
test("what is no colour in a browser is none here", () => {
  for (const text of NO_COLORS) assert.equal(colorOf(text), null, JSON.stringify(text));
});
test("a canvas may be too large for a moment", async () => assert.deepEqual((await (await open())("Code", { code: "largest" })).errors, []));
test("a renderer that cannot draw it says so", async () => {
  const old = "bloodVideo.SceneWriter = class { create() {} insert() {} setAttribute() {} finish() { return new Uint8Array(); } };";
  const host = await load(bareRealm(), `globalThis.bloodVideo = { time: "video" };\n${old}${script}`);
  const result = await ask(host, { kind: "frame", composition: "Code", props: '{"code":"once"}', frame: 0 });
  assert.deepEqual(result.diagnostics.map(({ code, feature }) => `${code} ${feature}`), ["BV3006 canvas"]);
});
