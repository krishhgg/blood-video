// ResizeObserver and IntersectionObserver if the time follows the video. The scenes in fixtures/observers run in Chrome too, see record.mjs there. The layout here is
// small and made up, with enough for these scenes: only when a size is looked at, and who hears of it, is tested. The real one is pkg/scene.
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask } from "./engine-host.ts";
import { INTERSECTION } from "./fixtures/observers/intersection.mjs";
import { RESIZE } from "./fixtures/observers/resize.mjs";

/** Runs with the bundle, as the layout in pkg/js does, so it needs a reader of its own for the messages. It reads only letters of ASCII. */
const LAYOUT = `
  globalThis.said = [];
  globalThis.asked = 0;
  globalThis.nodes = new Map([[0, { children: [], style: {} }]]);
  globalThis.apply = (bytes) => {
    let at = 16;
    const u8 = () => bytes[at++], u16 = () => u8() + u8() * 256, u32 = () => u16() + u16() * 65536;
    const str = () => { let text = ""; for (let size = u32(); size > 0; size--) text += String.fromCharCode(u8()); return text; };
    const source = () => { if (u8() !== 0) str(), u32(), u32(); };
    const leave = (node) => { if (node.parent) node.parent.children = node.parent.children.filter((one) => one !== node); };
    for (let count = u32(); count > 0; count--) {
      const op = u16(), id = u32(), node = nodes.get(id);
      if (op === 1) str(), source(), nodes.set(id, { children: [], style: {} });
      else if (op === 2) { const text = str(); nodes.set(id, { children: [], style: {}, text }); }
      else if (op === 3) { leave(node); node.parent = nodes.get(u32()); u32(); node.parent.children.push(node); }
      else if (op === 4) leave(node);
      else if (op === 32) node.text = str();
      else if (op === 33 || op === 37) str();
      else if (op === 34) { const name = str(); node.style[name] = str(); }
      else if (op === 35) delete node.style[str()];
      else if (op === 36) str(), str();
      else if (op === 38) source();
      else throw new Error("operation " + op);
    }
  };
  const px = (text) => { if (!/^[\\d.]+px$/.test(text)) throw new Error("a length " + text); return parseFloat(text); };
  const isHidden = (node) => node !== undefined && (node.style.display === "none" || isHidden(node.parent));
  const widthOf = (node) => ("width" in node.style ? px(node.style.width) : node.parent ? widthOf(node.parent) : 800);
  // Where a box is on the page, and its scale. What is not absolute is at the corner of what is around it.
  const placeOf = (node) => {
    if (!node.parent) return [0, 0, 1];
    const [x, y, scale] = placeOf(node.parent), { left = "0px", top = "0px", transform = "none" } = node.style;
    const sign = (text) => (text.startsWith("-") ? -px(text.slice(1)) : px(text));
    const [, name, value] = /^(translateX|scale)\\((.*)\\)$/.exec(transform) ?? [];
    if (transform !== "none" && name === undefined) throw new Error("a transform " + transform);
    if (name === "scale" && node.style["transform-origin"] !== "0 0") throw new Error("a scale from the middle");
    const moved = name === "translateX" ? sign(value) : 0;
    return [x + scale * (sign(left) + moved), y + scale * sign(top), name === "scale" ? scale * Number(value) : scale];
  };
  const rectOf = (node) => {
    const [x, y, scale] = placeOf(node);
    return [x, y, scale * widthOf(node), scale * px(node.style.height ?? "0px")];
  };
  const visiblePart = (changes, id) => {
    asked++;
    if (changes) apply(changes);
    const node = nodes.get(id);
    if (isHidden(node)) return [0, 0, -1, -1];
    let [x, y, w, h] = rectOf(node);
    let [right, bottom] = [x + w, y + h];
    for (let up = node.parent; up !== undefined; up = up.parent) {
      if (up.style.overflow !== "hidden") continue;
      const [ux, uy, uw, uh] = rectOf(up);
      [x, y, right, bottom] = [Math.max(x, ux), Math.max(y, uy), Math.min(right, ux + uw), Math.min(bottom, uy + uh)];
    }
    return right < x || bottom < y ? [0, 0, -1, -1] : [x, y, right - x, bottom - y];
  };
  const sizes = (changes, id) => {
    asked++;
    if (changes) apply(changes);
    const node = nodes.get(id);
    if (isHidden(node)) return Array(19).fill(0);
    if ("padding" in node.style && node.style["box-sizing"] !== "content-box") throw new Error("a padding without content-box");
    const padding = px(node.style.padding ?? "0px"), width = widthOf(node), height = px(node.style.height ?? "0px");
    const [w, h] = [width + 2 * padding, height + 2 * padding];
    const [x, y, scale] = placeOf(node);
    return [x, y, scale * w, scale * h, 0, 0, w, h, -1, 0, 0, w, h, padding, padding, width, height, w, h];
  };
  globalThis.bloodVideo = { time: "video", styles: "", sizes, visiblePart };
`;
const SCENES = [...Object.entries(RESIZE), ...Object.entries(INTERSECTION)];
const OWN = `{
  // A call for each frame of the video, also those that nobody asked for. The sum is in the picture.
  Counts: () => {
    const frame = useCurrentFrame(), ref = useRef(null), [sum, setSum] = useState("");
    useEffect(() => {
      const observer = new ResizeObserver(([{ contentRect }]) => setSum((sum) => sum + contentRect.width + " "));
      observer.observe(ref.current);
      return () => observer.disconnect();
    }, []);
    return h("div", null, h("p", { ref, style: { width: 10 + (frame % 3) + "px" } }), sum);
  },
  Views: () => {
    const frame = useCurrentFrame(), ref = useRef(null), [sum, setSum] = useState("");
    useEffect(() => {
      const observer = new IntersectionObserver(([{ intersectionRatio, time }]) => setSum((sum) => sum + intersectionRatio + "/" + Math.round(time) + " "), { threshold: [0, 0.5, 1] });
      observer.observe(ref.current);
      return () => observer.disconnect();
    }, []);
    return h("div", null, h("p", { ref, style: { position: "absolute", left: 40 * (frame % 7) - 100 + "px", width: "100px", height: "10px" } }), sum);
  },
  // The size comes first, and what is in view is looked at with it.
  Both: () => {
    const ref = useRef(null), [left, setLeft] = useState(900);
    useEffect(() => {
      new IntersectionObserver(([{ isIntersecting }]) => said.push("in view " + isIntersecting)).observe(ref.current);
      new ResizeObserver(() => (said.push("size"), setLeft(0))).observe(ref.current);
    }, []);
    return h("p", { ref, style: { position: "absolute", left: left + "px", width: "10px", height: "10px" } });
  },
  Flickers: () => {
    const ref = useRef(null), [isIn, setIn] = useState(false);
    useEffect(() => new IntersectionObserver(([{ isIntersecting }]) => setIn(isIntersecting)).observe(ref.current), []);
    return h("p", { ref, style: { position: "absolute", left: isIn ? "900px" : "0px", width: "10px", height: "10px" } });
  },
  Rooted: () => { const ref = useRef(null); useEffect(() => { try { new IntersectionObserver(() => {}, { root: ref.current }); } catch {} }, []); return h("p", { ref }); },
  // Each call changes the next element inside, so each one needs a layout, all in one round.
  Chain: () => {
    const frame = useCurrentFrame(), all = useRef([]);
    useEffect(() => {
      const observer = new ResizeObserver((entries) => {
        for (const { target, contentRect } of entries) {
          const next = all.current[all.current.indexOf(target) + 1];
          if (next) next.style.width = contentRect.width + "px";
        }
        if (entries.length === 1 && entries[0].target === all.current[119]) said.push("last " + entries[0].contentRect.width);
      });
      for (const element of all.current) observer.observe(element);
    }, []);
    let inner = null;
    for (let i = 119; i >= 0; i--) inner = h("div", { ref: (element) => void (all.current[i] = element), style: { width: i === 0 ? 10 + frame + "px" : "10px" } }, inner);
    return inner;
  },
  Asks: () => {
    const a = useRef(null), b = useRef(null);
    useEffect(() => new ResizeObserver(() => { for (let i = 0; i < 101; i++) { b.current.style.width = i + 1 + "px"; b.current.offsetWidth; } }).observe(a.current), []);
    return h("div", null, h("p", { ref: a, style: { width: "10px" } }), h("p", { ref: b }));
  },
  // A size that was there only between two frames of the video.
  Between: () => {
    const ref = useRef(null);
    useEffect(() => {
      new ResizeObserver(([{ contentRect }]) => said.push(contentRect.width)).observe(ref.current);
      setTimeout(() => (ref.current.style.width = "20px"), 40);
      setTimeout(() => (ref.current.style.width = "10px"), 50);
    }, []);
    return h("p", { ref, style: { width: "10px" } });
  },
  Endless: () => {
    const ref = useRef(null);
    useEffect(() => new ResizeObserver(([{ contentRect }]) => (ref.current.style.width = contentRect.width + 1 + "px")).observe(ref.current), []);
    return h("p", { ref, style: { width: "10px" } });
  },
  EndlessState: () => {
    const ref = useRef(null), [width, setWidth] = useState(10);
    useEffect(() => new ResizeObserver(([{ contentRect }]) => setWidth(contentRect.width + 1)).observe(ref.current), []);
    return h("p", { ref, style: { width: width + "px" } });
  },
  Holds: () => {
    const ref = useRef(null), [width, setWidth] = useState(0), [handle] = useState(() => delayRender("the size"));
    useEffect(() => new ResizeObserver(([{ contentRect }]) => { setWidth(contentRect.width); continueRender(handle); }).observe(ref.current), []);
    return h("div", null, h("p", { ref, style: { width: "10px" } }), "width " + width);
  },
  Throws: () => {
    const a = useRef(null), b = useRef(null);
    useEffect(() => {
      new ResizeObserver(() => { throw new Error("mine"); }).observe(a.current);
      new ResizeObserver(() => said.push("second")).observe(b.current);
    }, []);
    return h("div", null, h("p", { ref: a, style: { width: "10px" } }), h("p", { ref: b, style: { width: "10px" } }));
  },
  Nobody: () => { useEffect(() => void new ResizeObserver(() => {}), []); return h("p"); },
  Entry: () => {
    const ref = useRef(null);
    useEffect(() => new ResizeObserver(function ([entry]) {
      const fails = (run) => { try { run(); return false; } catch (error) { return error.name; } };
      said.push([entry.target === ref.current, this instanceof ResizeObserver, entry.contentRect === entry.contentRect, fails(() => (entry.contentRect.x = 5)), fails(() => (entry.target = 5)), Object.isFrozen(entry.contentBoxSize), JSON.stringify(entry.contentRect)]);
    }).observe(ref.current), []);
    return h("p", { ref, style: { width: "10px", height: "5px" } });
  },
  Page: () => { useEffect(() => { try { new ResizeObserver(() => {}).observe(document.body); } catch {} }, []); return h("p"); },
  Pixels: () => { const ref = useRef(null); useEffect(() => new ResizeObserver(() => {}).observe(ref.current, { box: "device-pixel-content-box" }), []); return h("p", { ref }); },
  Circle: () => { const ref = useRef(null); useEffect(() => new ResizeObserver(() => {}).observe(ref.current), []); return h("svg", null, h("circle", { ref })); },
}`;

let folder = "", script = "";
before(async () => {
  folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  writeFileSync(join(folder, "package.json"), "{}");
  for (const name of ["resize.mjs", "intersection.mjs"]) copyFileSync(join(import.meta.dirname, "fixtures/observers", name), join(folder, name));
  writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
    import { createElement as h, useEffect, useRef, useState } from "react";
    import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
    import { INTERSECTION } from "./intersection.mjs";
    import { RESIZE } from "./resize.mjs";
    const say = (text) => void said.push(text);
    const recorded = [...Object.values(RESIZE), ...Object.values(INTERSECTION)].map(({ scene }) => () => h(scene, { frame: useCurrentFrame(), say }));
    const scenes = { ...Object.fromEntries(recorded.map((scene, at) => ["R" + at, scene])), ...${OWN} };
    registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 800, height: 600, fps: 30, durationInFrames: 100 })));
  `);
  script = await bundled(join(folder, "index.ts"));
});
after(() => rmSync(folder, { recursive: true, force: true }));

async function open(composition: string, realm: ReturnType<typeof bareRealm> = bareRealm(), layout = LAYOUT) {
  const host = await load(realm, `${layout}\n${script}`);
  return async (frame: number) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    if (result.status === "frame") realm.run(`apply(${JSON.stringify([...result.bytes])})`);
    const [said, asked, tree] = JSON.parse(realm.run(`JSON.stringify([said.splice(0), asked, [...nodes].map(([, { style, children, text }]) => [style, children.length, text])])`)) as [unknown[], number, unknown];
    return { status: result.status, said, asked, tree, errors: result.diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature }) => `${code} ${feature}`) };
  };
}
const last = <T>(all: readonly T[]): T => all[all.length - 1]!;

test("the scenes of the recording, in V8 and in QuickJS", async (t) => {
  for (const [at, [name, { expected }]] of SCENES.entries()) {
    for (const engine of ["V8", "QuickJS"]) {
      await t.test(`${name}, ${engine}`, async (t) => {
        const quickjs = engine === "QuickJS" ? await quickJsRealm() : null;
        t.after(() => quickjs?.dispose());
        const show = await open(`R${at}`, quickjs ?? bareRealm());
        const all = [];
        for (const frame of expected.keys()) {
          const { said, errors } = await show(frame);
          assert.deepEqual(errors, []);
          all.push(said);
        }
        assert.deepEqual(all, expected);
        const alone = await (await open(`R${at}`))(expected.length - 1);
        assert.deepEqual(alone.said, expected.flat(), "the same calls if only the last frame is asked for");
      });
    }
  }
});

test("a frame is the same with 1, 4 and 8 workers, each of which makes only some of the frames", async () => {
  const FRAMES = 24;
  for (const scene of ["Counts", "Views"]) {
    const made = async (workers: number) => {
      const frames = [];
      for (let first = 0; first < workers; first++) {
        const show = await open(scene);
        for (let frame = first; frame < FRAMES; frame += workers) frames[frame] = (await show(frame)).tree;
      }
      return frames;
    };
    const one = await made(1);
    assert.equal(new Set(one.map((tree) => JSON.stringify(tree))).size > 1, true);
    assert.deepEqual(await made(4), one);
    assert.deepEqual(await made(8), one);
  }
});

test("what comes and goes between two frames of the video is not told", async () => {
  assert.deepEqual((await (await open("Between"))(5)).said, [10]);
});

test("calls that change the size without end are an error with a name", async () => {
  for (const scene of ["Endless", "EndlessState"]) assert.deepEqual((await (await open(scene))(0)).errors, ["BV3013 ResizeObserver"], scene);
  assert.deepEqual((await (await open("Flickers"))(0)).errors, ["BV3013 IntersectionObserver"]);
});

test("what is in view is looked at when the sizes are at rest", async () => {
  assert.deepEqual((await (await open("Both"))(1)).said, ["size", "in view true"]);
});

test("the call can end what the frame waits for", async () => {
  const { status, errors } = await (await open("Holds"))(3);
  assert.deepEqual([status, errors], ["frame", []]);
});

test("an error in a call is reported, and the next observer is told", async () => {
  const { said, errors } = await (await open("Throws"))(0);
  assert.deepEqual([said, errors], [["second"], ["BV3001 reportError()"]]);
});

test("the layout is asked only if something is watched", async () => {
  assert.equal((await (await open("Nobody"))(9)).asked, 0);
  assert.equal((await (await open("Counts"))(9)).asked > 9, true);
});

test("the layouts of the observers do not count for the limit of 100 in a frame", async () => {
  const show = await open("Chain");
  const { asked } = await show(0);
  const next = await show(1);
  assert.deepEqual([next.said, next.errors], [["last 11"], []]);
  assert.equal(next.asked - asked > 1000, true);
});

test("what the project asks in a call of an observer does count", async () => {
  assert.deepEqual((await (await open("Asks"))(0)).errors, ["BV3036 p ref: offsetWidth"]);
});

test("the entry", async () => {
  const rect = '{"x":0,"y":0,"width":10,"height":5,"top":0,"right":10,"bottom":5,"left":0}';
  assert.deepEqual(last((await (await open("Entry"))(0)).said), [true, true, true, "TypeError", "TypeError", true, rect]);
});

test("what is not known is an error, also if the project catches it", async () => {
  assert.deepEqual((await (await open("Page"))(0)).errors, ["BV3007 ResizeObserver.observe()"]);
  assert.deepEqual((await (await open("Pixels"))(0)).errors, ["BV3007 ResizeObserver.observe() with this box"]);
  assert.deepEqual((await (await open("Circle"))(0)).errors, ["BV3007 ResizeObserver.observe()"]);
  assert.deepEqual((await (await open("Rooted"))(0)).errors, ["BV3007 new IntersectionObserver() with a root"]);
  // A host that knows sizes, but not what cuts an element off.
  assert.deepEqual((await (await open("Views", bareRealm(), LAYOUT.replace(", visiblePart }", " }")))(0)).errors, ["BV3036 p ref: IntersectionObserver"]);
  assert.deepEqual((await (await open("Counts", bareRealm(), LAYOUT.replace(", sizes, visiblePart }", " }")))(0)).errors, ["BV3036 p ref: ResizeObserver"]);
});
