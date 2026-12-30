// Whole projects with React in a reference page: what they see in each frame, and what stops the capture.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { clockPages } from "../lib/clock-page.mjs";
import { decode } from "../lib/compare.mjs";
import { REPO } from "../lib/files.mjs";
import { launchDriven } from "../lib/driven-page.mjs";
import { serve } from "../lib/page-server.mjs";

let browser;
const servers = [];
const temporary = mkdtempSync(join(tmpdir(), "clock-page-"));
before(async () => (browser = await launchDriven()));
after(async () => {
  await browser?.close();
  for (const pages of servers) await pages.close();
  rmSync(temporary, { recursive: true, force: true });
});

let projects = 0;
/** Opens the composition "Main" of a project. `component` is the source of its component Main. */
async function open(component, { root = '() => <Composition id="Main" component={Main} width={320} height={60} fps={30} durationInFrames={90} defaultProps={{ word: "props" }} />', files = {} } = {}) {
  const dir = join(temporary, `${++projects}`);
  const source = `import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, Composition, Img, Sequence, continueRender, delayRender, interpolate, registerRoot, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
${component}
registerRoot(${root});`;
  for (const [name, content] of Object.entries({ "src/index.tsx": source, ...files })) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  const pages = await clockPages({ entry: join(dir, "src/index.tsx"), publicFolder: join(dir, "public") });
  servers.push(pages); // Also closed if the test fails.
  const { Main } = await pages.list(browser);
  return pages.open(browser, "Main", Main);
}
/** The text of the page in the first frames. */
async function texts(frames, ...project) {
  const page = await open(...project);
  try {
    const found = [];
    for (let n = 0; n < frames; n++) {
      await page.next({ keep: false });
      found.push(await page.evaluate("document.body.innerText.trim()"));
    }
    return found;
  } finally {
    await page.close();
  }
}

test("a component gets the frame, the video and its props", async () => {
  const found = await texts(3, `const Main = ({ word }) => { const { width, fps, id } = useVideoConfig(); return <AbsoluteFill>{[useCurrentFrame(), width, fps, id, word].join(" ")}</AbsoluteFill>; };`);
  assert.deepEqual(found, ["0 320 30 Main props", "1 320 30 Main props", "2 320 30 Main props"]);
});

test("a Sequence starts at its frame, and counts from there", async () => {
  const found = await texts(5, `const Label = () => <b>{useCurrentFrame()}</b>; const Main = () => <Sequence from={2} durationInFrames={2}><Label /></Sequence>;`);
  assert.deepEqual(found, ["", "", "0", "1", ""]);
});

test("state from an interval, and the time that components and timers see", async () => {
  const found = await texts(5, `const Main = () => {
    const [seen, set] = useState("none");
    useEffect(() => { const id = setInterval(() => set(String(performance.now())), 50); return () => clearInterval(id); }, []);
    return <p>{useCurrentFrame()} {Math.round(Date.now() - 1767225600000)} {seen}</p>;
  };`);
  assert.deepEqual(found, ["0 0 none", "1 33 none", "2 66 50", "3 100 100", "4 133 100"]);
});

test("a component that does not read the frame is rendered only when its state changes", async () => {
  const found = await texts(5, `const Main = () => {
    const [seen, set] = useState("none");
    useEffect(() => { const id = setInterval(() => set(String(performance.now())), 50); return () => clearInterval(id); }, []);
    return <p>{Math.round(Date.now() - 1767225600000)} {seen}</p>;
  };`);
  assert.deepEqual(found, ["0 none", "0 none", "50 50", "100 100", "100 100"]);
});

test("random numbers are the same series in every page", async () => {
  const main = `const Main = () => { const [one] = useState(() => Math.random()); return <p>{one}</p>; };`;
  const [first] = await texts(1, main);
  assert.equal(first, String((1664525 + 1013904223) / 4294967296));
  assert.deepEqual(await texts(1, main), [first]);
});

test("React does not use up the clock or the random numbers of the project", async () => {
  const page = await open(`const Main = () => <p>{useCurrentFrame()}</p>;`);
  await page.next({ keep: false });
  assert.deepEqual(await page.asked(), []);
  await page.close();
});

test("the project does not run inside an event of ours, and an event has the time of the video", async () => {
  const main = `const Main = () => {
    const [text, set] = useState("");
    useEffect(() => { setTimeout(() => { const outer = String(window.event); addEventListener("own", (e) => set(outer + " " + e.timeStamp)); dispatchEvent(new Event("own")); }, 20); }, []);
    return <p>{text}</p>;
  };`;
  assert.deepEqual(await texts(2, main), ["", "undefined 20"]);
});

test("a frame waits for delayRender(), and registerRoot() may come late", async () => {
  const main = `const Main = () => {
    const [handle] = useState(() => delayRender("data"));
    const [text, set] = useState("empty");
    useEffect(() => { setTimeout(() => { set("full"); continueRender(handle); }, 500); }, [handle]);
    return <p>{text}</p>;
  };`;
  assert.deepEqual(await texts(1, main), ["full"]);
});

test("styles, pictures and files of the public folder", async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#0f0"/></svg>';
  const page = await open(`import "./look.css"; import inside from "./inside.svg"; const Main = () => <AbsoluteFill className="look"><Img src={staticFile("a b.svg")} style={{ width: 20 }} /><img src={inside} style={{ position: "absolute", left: 40 }} /></AbsoluteFill>;`, {
    files: { "src/look.css": ".look { background: #00f }", "public/a b.svg": svg, "src/inside.svg": svg },
  });
  const { data, width } = decode(await page.next());
  const at = (x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
  assert.deepEqual([at(300, 50), at(50, 10)], [[0, 0, 255, 255], [0, 255, 0, 255]]);
  assert.deepEqual(at(10, 10), [0, 255, 0, 255]);
  await page.close();
});

test("where nothing is drawn, the picture is transparent", async () => {
  const page = await open(`const Main = () => null;`);
  assert.ok(decode(await page.next()).data.every((value) => value === 0));
  await page.close();
});

test("react-dom/server is the one for browsers", async () => {
  const found = await texts(1, `import { renderToString } from "react-dom/server"; const Main = () => <p>{renderToString(<b>drawn</b>)}</p>;`);
  assert.deepEqual(found, ["<b>drawn</b>"]);
});

// What Chrome does by its own clock, 80 pages per line: a fade played in some or most of them, or in none.
const FADES = {
  "useEffect() sets a state": ["useEffect(() => set(true), []);", { render: true, flushSync: true }],
  "useEffect() changes the element itself": ["useEffect(direct, []);", { render: true, flushSync: false }],
  "useLayoutEffect() sets a state": ["useLayoutEffect(() => set(true), []);", { render: false, flushSync: false }],
  "useLayoutEffect() sets another state, then useEffect() sets one": ["useLayoutEffect(() => other(1), []); useEffect(() => set(true), []);", { render: false, flushSync: false }],
  "useLayoutEffect() sets another state, then useEffect() changes the element itself": ["useLayoutEffect(() => other(1), []); useEffect(direct, []);", { render: false, flushSync: false }],
  "a timer of 0 ms from useLayoutEffect()": ["useLayoutEffect(() => { setTimeout(() => set(true), 0); }, []);", { render: true, flushSync: true }],
};
for (const [what, [hooks, plays]] of Object.entries(FADES)) {
  test(`a fade of a new element: ${what}`, async () => {
    const box = `const Box = () => { const [on, set] = useState(false), [, other] = useState(0), ref = useRef(null); const direct = () => { ref.current.style.opacity = 1; }; ${hooks}
      return <p id="box" ref={ref} style={{ transition: "opacity 100ms linear", opacity: on ? 1 : 0 }}>x</p>; };`;
    const later = (add) => `import { flushSync } from "react-dom"; ${box} const Main = () => { const [there, set] = useState(false); useEffect(() => { setTimeout(() => ${add}, 60); }, []); return there ? <Box /> : null; };`;
    const fade = async (project, from) => {
      const page = await open(project);
      const seen = [];
      for (let n = 0; n < from + 5; n++) {
        await page.next({ keep: false });
        seen.push(await page.evaluate('(() => { const box = document.getElementById("box"); return box && Math.round(getComputedStyle(box).opacity * 100) / 100; })()'));
      }
      await page.close();
      return seen.slice(from);
    };
    const expected = (yes) => (yes ? [0, 0.33, 0.67, 1, 1] : [1, 1, 1, 1, 1]);
    assert.deepEqual(await fade(`${box} const Main = Box;`, 0), expected(plays.render), "in frame 0");
    assert.deepEqual(await fade(later("set(true)"), 2), expected(plays.render), "in frame 2");
    assert.deepEqual(await fade(later("flushSync(() => set(true))"), 2), expected(plays.flushSync), "in frame 2, with flushSync()");
  });
}

test("motion moves with the frames", async () => {
  const main = `import { motion } from ${JSON.stringify(join(REPO, "node_modules/motion/dist/es/react.mjs"))};
    const Main = () => <motion.div id="box" style={{ width: 10, height: 10 }} initial={{ opacity: 0, x: 0 }} animate={{ opacity: 1, x: 100 }} transition={{ duration: 0.4, ease: "linear" }} />;`;
  const page = await open(main);
  const found = [];
  for (let n = 0; n < 15; n++) {
    await page.next({ keep: false });
    found.push(await page.evaluate("(() => { const s = getComputedStyle(box); return [Number(s.opacity), new DOMMatrix(s.transform).e / 100]; })()"));
  }
  // It may begin a frame or two after its element is there, and from then on must take the time that it was given.
  const begin = found.findLastIndex(([opacity]) => opacity < 0.002);
  assert.ok(begin <= 2, JSON.stringify(found));
  for (const [n, pair] of found.entries()) for (const one of pair) assert.ok(Math.abs(one - Math.min(Math.max(n - begin, 0) / 12, 1)) < 0.05, JSON.stringify(found));
});

test("a picture from another server is shown, and there is no worker", async () => {
  const other = await serve(() => '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#0f0"/></svg>');
  try {
    const page = await open(`const Main = () => <><img src="${other.url}/a.svg" style={{ display: "block" }} /><p>{typeof Worker}</p></>;`);
    const { data } = decode(await page.next());
    assert.deepEqual([...data.subarray(0, 4)], [0, 255, 0, 255]);
    assert.equal(await page.evaluate("document.body.innerText.trim()"), "undefined");
  } finally {
    await other.close();
  }
});

const stops = (name, component, message, options) =>
  test(`the capture stops: ${name}`, async () => {
    await assert.rejects(texts(2, component, options), message);
  });
stops("a prop that our components do not support", `const Main = () => <Sequence loop><p>Text</p></Sequence>;`, /loop/);
stops("a component that throws", `const Main = () => { if (useCurrentFrame() === 1) throw new Error("no such day"); return null; };`, /no such day/);
stops("a file that is missing", `const Main = () => <Img src={staticFile("missing.png")} />;`, /404/);
stops("a composition with a part that is not supported", `const Main = () => null;`, /calculateMetadata/, { root: `() => <Composition id="Main" component={Main} width={10} height={10} fps={30} durationInFrames={3} calculateMetadata={() => ({})} />` });
stops("a name that our API does not have", `import { Series } from "remotion"; const Main = () => <Series />;`, /Series/);
stops("a delay that nothing ends", `const Main = () => { useState(() => delayRender("for ever")); return null; };`, /for ever/);
