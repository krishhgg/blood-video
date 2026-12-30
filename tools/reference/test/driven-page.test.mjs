// The clock in the browser: what CSS, observers and loaded files do when the browser draws only at the times that we give.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { launch } from "../lib/browser.mjs";
import { decode } from "../lib/compare.mjs";
import { launchDriven } from "../lib/driven-page.mjs";
import { clockScript } from "../lib/page-clock.mjs";
import { serve } from "../lib/page-server.mjs";
import { hideUntilSettled, settle } from "../lib/settle.mjs";

const SIZE = { width: 640, height: 120 };
const FONT = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url));
const files = new Map([["/font.ttf", FONT]]);
let server;
let browser;
before(async () => {
  server = await serve((path) => files.get(path) ?? null);
  browser = await launchDriven();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/** A page with our clock. `head` has its styles, `script` is the project. */
async function open(body, script = "", { head = "", fps = 30, limit } = {}) {
  const path = `/${files.size}.html`;
  files.set(path, `<!DOCTYPE html><html><head><style>* { margin: 0 } .bar { height: 20px; background: #f00 } @keyframes grow { from { width: 0 } to { width: 600px } }${head}</style><script>${clockScript(fps)}</script></head><body>${body}<script>reference.handOver();</script><script>${script}</script></body></html>`);
  return browser.open(server.url + path, { ...SIZE, fps, limit });
}
/** How far the red bar goes in the row `y`. A pixel that it covers only partly counts as that part. */
function bar(png, y = 10) {
  const { data, width } = decode(png);
  let sum = 0;
  for (let x = 0; x < width; x++) if (data[(y * width + x) * 4] > 0) sum += data[(y * width + x) * 4 + 3] / 255;
  return Math.round(sum * 10) / 10;
}
/** What `read` gives in each of the first frames, without a picture. */
async function values(page, frames, read) {
  const found = [];
  for (let n = 0; n < frames; n++) {
    await page.next({ keep: false });
    found.push(await page.evaluate(read));
  }
  await page.close();
  return found;
}
/** The pictures of the first frames, each as the length of its bar. */
async function bars(page, frames, y) {
  const found = [];
  for (let n = 0; n < frames; n++) found.push(bar(await page.next(), y));
  await page.close();
  return found;
}
const near = (found, expected) => {
  assert.equal(found.length, expected.length);
  for (const [n, one] of found.entries()) assert.ok(Math.abs(one - expected[n]) <= 0.6, `frame ${n}: ${one} and not ${expected[n]}, all: ${found}`);
};

test("a page without a clock looks as in an ordinary screenshot", async () => {
  files.set("/still.html", `<!DOCTYPE html><style>@font-face { font-family: Own; src: url(font.ttf) } body { margin: 0; background: #fff; font: 20px Own }
    div { position: absolute; width: 90px; height: 60px; top: 20px; background: linear-gradient(30deg, #08c, #fc0) }</style>
    <div style="left: 20px; box-shadow: 0 4px 12px #0008; border-radius: 12px">Shadow</div><div style="left: 140px; filter: blur(3px)">Blur</div>
    <div style="left: 270px; transform: rotate(17deg)">Turned</div><div style="left: 400px; opacity: 0.4">Weak</div><div style="left: 520px; background: none">Kerning AV</div>`);
  const own = await browser.open(`${server.url}/still.html`, SIZE);
  const ours = decode(await own.still());
  await own.close();
  const ordinary = await launch();
  try {
    const page = await ordinary.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
    await page.goto(`${server.url}/still.html`);
    await page.evaluate(() => document.fonts.ready);
    const usual = decode(await page.screenshot());
    assert.deepEqual([ours.width, ours.height], [usual.width, usual.height]);
    assert.ok(ours.data.equals(usual.data));
  } finally {
    await ordinary.close();
  }
});

// Text, shadows, clips, pictures and turned boxes. covered.html is left out: it shows one picture in many sizes, and what the browser makes
// of the small ones depends on the order in which it draws them. See settle.mjs.
test("the layout pages look as in an ordinary screenshot", async () => {
  const fixtures = new URL("../../../fixtures/", import.meta.url);
  const pages = await serve((path) => (existsSync(new URL(`.${path}`, fixtures)) ? readFileSync(new URL(`.${path}`, fixtures)) : null));
  const ordinary = await launch();
  try {
    const names = readdirSync(new URL("layout/", fixtures)).filter((name) => name.endsWith(".html") && name !== "covered.html");
    assert.ok(names.length > 60);
    const different = [];
    for (const name of names) {
      const page = await ordinary.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
      await hideUntilSettled(page);
      await page.goto(`${pages.url}/layout/${name}`);
      const size = await settle(page);
      const usual = decode(await page.screenshot({ animations: "disabled", scale: "css" }));
      await page.close();
      const own = await browser.open(`${pages.url}/layout/${name}`, size);
      const ours = decode(await own.still());
      await own.close();
      let values = 0;
      for (let i = 0; i < usual.data.length; i++) if (usual.data[i] !== ours.data[i]) values++;
      if (values > 0 || ours.width !== usual.width || ours.height !== usual.height) different.push(`${name}: ${values} values`);
    }
    assert.deepEqual(different, []);
  } finally {
    await ordinary.close();
    await pages.close();
  }
});

test("a CSS animation follows the frames and gives its events, and one that is paused stays", async () => {
  const page = await open('<div class="bar" style="animation: grow 0.2s linear"></div><div class="bar" style="animation: grow 1s linear -0.25s paused"></div>', 'addEventListener("animationend", () => { ended = performance.now(); }); let ended = null;', { head: ".bar { width: 30px }" });
  const upper = [];
  const lower = [];
  for (let n = 0; n < 9; n++) {
    const png = await page.next();
    upper.push(bar(png));
    lower.push(bar(png, 30));
  }
  near(upper, [0, 100, 200, 300, 400, 500, 30, 30, 30]);
  near(lower, Array(9).fill(150));
  assert.equal(await page.evaluate("ended"), 200);
  await page.close();
});

test("an animation with a delay below 0 is already that far in its first frame", async () => {
  near(await bars(await open('<div class="bar" style="animation: grow 1s linear -0.5s both"></div>'), 4), [300, 320, 340, 360]);
});

test("an animation that begins between two frames starts in the next one", async () => {
  // Frame 1 is at 33.3 ms and frame 2 at 66.7. It starts at frame 2 and not at 50 ms.
  const page = await open('<div id="a" class="bar" style="width: 0"></div>', 'setTimeout(() => { a.style.animation = "grow 1s linear"; }, 50);');
  near(await bars(page, 5), [0, 0, 0, 20, 40]);
});

test("an animation that begins exactly at a frame, or in the render of it, starts in that frame", async () => {
  const start = 'const start = () => { a.style.animation = "grow 1s linear"; };';
  near(await bars(await open('<div id="a" class="bar" style="width: 0"></div>', `${start} setTimeout(start, 100);`, { fps: 10 }), 4), [0, 0, 60, 120]);
  near(await bars(await open('<div id="a" class="bar" style="width: 0"></div>', `${start} reference.show = (n) => { if (n === 1) start(); };`), 4), [0, 0, 20, 40]);
});

test("a transition starts in the frame that shows the change, and one that turns around goes back from where it is", async () => {
  const page = await open('<div id="a" class="bar" style="width: 0; transition: width 1s linear"></div>', 'reference.show = (n) => { if (n === 1) a.style.width = "600px"; if (n === 4) a.style.width = "0"; };');
  near(await bars(page, 7), [0, 0, 20, 40, 60, 40, 20]);
});

test("two changes between the same two frames are one for CSS", async () => {
  // At 10 frames per second, both timers run before frame 1. Drawn in between, the first change would start a transition.
  const page = await open('<div id="a" class="bar" style="width: 60px; transition: width 1s linear"></div>', 'setTimeout(() => { a.style.width = "600px"; }, 20); setTimeout(() => { a.style.width = "60px"; }, 60);', { fps: 10 });
  near(await bars(page, 3), [60, 60, 60]);
});

test("what observers change is in the picture of the same frame", async () => {
  const page = await open('<div id="a" style="height: 5px"></div><div id="b" class="bar" style="width: 0"></div><div id="c" class="bar" style="width: 0"></div>',
    `new ResizeObserver(([{ contentRect }]) => { b.style.width = contentRect.height * 10 + "px"; }).observe(a);
     new IntersectionObserver(([{ isIntersecting }]) => { c.style.width = isIntersecting ? "300px" : "10px"; }).observe(a);
     reference.show = (n) => { a.style.height = 5 + n + "px"; };`);
  for (let n = 0; n < 3; n++) {
    const png = await page.next();
    assert.deepEqual([bar(png, 15), bar(png, 35)], [50 + n * 10, 300]);
  }
  await page.close();
});

test("a font that a frame asks for is loaded before its picture, and takes no time of the video", async () => {
  const page = await open('<p id="a" style="font: 40px Late">MMMM</p>', 'let at; reference.show = (n) => { if (n === 1) { const face = new FontFace("Late", "url(font.ttf)"); document.fonts.add(face); face.load().then(() => { at = performance.now(); }); } };', { fps: 10 });
  const sizes = [];
  for (let n = 0; n < 3; n++) {
    await page.next();
    sizes.push(await page.evaluate("a.offsetHeight"));
  }
  assert.notEqual(sizes[0], sizes[1]);
  assert.equal(sizes[1], sizes[2]);
  assert.equal(await page.evaluate("at"), 100);
  await page.close();
});

test("a frame that waits for a font gets it before a timer runs early", async () => {
  const page = await open("", `const seen = []; reference.show = (n) => { if (n !== 1) return;
    reference.hold(1, "the font"); setTimeout(() => seen.push("timer " + performance.now()), 150);
    const face = new FontFace("Held", "url(font.ttf)"); document.fonts.add(face);
    face.load().then(() => { seen.push("font " + performance.now()); reference.release(1); }); };`, { fps: 10 });
  for (let n = 0; n < 4; n++) await page.next({ keep: false });
  assert.deepEqual(await page.evaluate("seen"), ["font 100", "timer 250"]);
  await page.close();
});

test("frames without a picture leave the others as they are, and two runs give the same bytes", async () => {
  const body = '<div id="a" class="bar" style="transition: width 0.3s"></div><div class="bar" style="animation: grow 0.7s ease-in-out infinite alternate"></div><p id="p"></p>';
  const script = 'setInterval(() => { a.style.width = Math.random() * 600 + "px"; }, 70); const next = () => { p.textContent = `${performance.now()} ${new Date().toISOString()}`; requestAnimationFrame(next); }; next();';
  const run = async (kept) => {
    const page = await open(body, script);
    const found = [];
    for (let n = 0; n < 20; n++) found.push(await page.next({ keep: kept(n) }));
    await page.close();
    return found;
  };
  const all = await run(() => true);
  const some = await run((n) => n % 7 === 5);
  assert.notDeepEqual(all[18], all[19]);
  for (let n = 0; n < 20; n++) some[n] === null ? assert.notEqual(n % 7, 5) : assert.deepEqual(some[n], all[n], `frame ${n}`);
});

test("an error of the page, a missing file and something without our clock do not go unnoticed", async () => {
  const thrown = await open("", 'reference.show = (n) => { if (n === 1) throw new Error("mine"); };');
  await thrown.next();
  await assert.rejects(thrown.next(), /frame 1: Error: mine/);
  await thrown.close();
  const missing = await open("", 'reference.show = (n) => { if (n === 1) document.body.innerHTML = "<img src=gone.png>"; };');
  await missing.next();
  await assert.rejects(missing.next(), /frame 1: .*404/);
  await missing.close();
  const idle = await open("", "reference.show = () => { requestIdleCallback(() => {}); Math.random(); };");
  await idle.next();
  assert.deepEqual(await idle.asked(), [{ what: "requestIdleCallback()", frame: 0, followed: false }, { what: "Math.random()", frame: 0, followed: true }]);
  await idle.close();
});

test("a background does not show at the edge of a picture that covers it", async () => {
  files.set("/river.png", readFileSync(new URL("../../../fixtures/title-card/public/river.png", import.meta.url)));
  const corner = async (background) => {
    const page = await open('<div id="a"></div>', `reference.show = (n) => { if (n === 1) a.innerHTML = '<img src="river.png" style="width: 80px; height: 100px; border-radius: 30px; background: ${background}; display: block">'; };`);
    await page.next();
    const png = await page.next();
    await page.close();
    return decode(png).data;
  };
  assert.ok((await corner("#f0f")).equals(await corner("none")));
});

test("an animation is exactly at its end in the frame of its end, wherever it starts", async () => {
  for (const fps of [30, 24]) {
    for (const first of [0, 1, 2, 3, 4, 5]) {
      const page = await open('<div id="a" class="bar"></div>', `reference.show = (n) => { if (n === ${first}) a.style.animation = "grow ${fps === 30 ? 200 : 250}ms linear both"; };`, { fps });
      const found = await values(page, first + 9, "a.getAnimations().map((one) => one.playState + ' ' + getComputedStyle(a).width).join()");
      assert.deepEqual(found.slice(first + 6), Array(3).fill("finished 600px"), `${fps} fps, from frame ${first}`);
      assert.ok(parseFloat(found[first].slice("running ".length)) < 0.1, found[first]); // Our second layout is a little later.
    }
  }
});

test("a style that the page reads during an animation is that of the frame", async () => {
  const page = await open('<div id="a" class="bar" style="animation: fade 1s linear"></div>', "", { head: "@keyframes fade { from { opacity: 0 } to { opacity: 1 } }" });
  const found = await values(page, 10, "Number(getComputedStyle(a).opacity)");
  for (const [n, one] of found.entries()) assert.ok(Math.abs(one - n / 30) < 0.0001, `frame ${n}: ${one}`);
});

test("the events are the same whether or not a picture is taken", async () => {
  const told = async (keep) => {
    const page = await open('<div class="bar" style="animation: grow 0.1s linear"></div>', 'const told = []; let n; for (const type of ["animationstart", "animationend"]) addEventListener(type, () => told.push(type + " " + n)); reference.show = (frame) => { n = frame; };');
    for (let n = 0; n < 6; n++) await page.next({ keep });
    const found = await page.evaluate("told");
    await page.close();
    return found;
  };
  assert.deepEqual(await told(false), ["animationstart 0", "animationend 3"]);
  assert.deepEqual(await told(true), ["animationstart 0", "animationend 3"]);
});

test("a delay follows the frames and not the real clock", async () => {
  for (const [kind, style, change] of [["animation", "animation: grow 0.1s linear 2s both", ""], ["transition", "width: 0; transition: width 0.1s linear 1.9s", "if (n === 3) a.style.width = '600px';"]]) {
    const page = await open(`<div id="a" class="bar" style="${style}"></div>`, `const told = []; let n; for (const type of ["animationstart", "transitionstart"]) addEventListener(type, () => told.push(n)); reference.show = (frame) => { n = frame; ${change} };`);
    const found = await values(page, 66, "[parseFloat(getComputedStyle(a).width), told.join()]");
    near(found.map(([width]) => width), found.map((_, n) => Math.min(Math.max(n - 60, 0) * 200, 600)));
    assert.deepEqual(found.map(([, one]) => one), found.map((_, n) => (n < 60 ? "" : "60")), kind);
  }
});

test("element.animate() follows the frames, also with a start that comes from performance.now()", async () => {
  const page = await open('<div id="a" class="bar"></div><div id="b" class="bar"></div>', `const grow = (element) => element.animate({ width: ["0px", "600px"] }, { duration: 200, fill: "both" });
    let one; const seen = []; reference.show = (n) => { seen.push(document.timeline.currentTime - performance.now()); if (n === 1) { one = grow(a); grow(b).startTime = performance.now() - 100; } };`);
  const found = await values(page, 8, "[a, b].map((one) => Math.round(parseFloat(getComputedStyle(one).width))).join(' ') + ' ' + Math.round(one?.startTime) + ' ' + seen.at(-1)");
  assert.deepEqual(found.slice(1), ["0 300", "100 400", "200 500", "300 600", "400 600", "500 600", "600 600"].map((text) => `${text} 33 0`));
});

test("an endless animation begins its next round in the frame of a full turn", async () => {
  for (const first of [0, 1, 2, 5]) {
    const page = await open('<div id="a" class="bar"></div>', `const rounds = []; let n; addEventListener("animationiteration", () => rounds.push(n - ${first})); reference.show = (frame) => { n = frame; if (n === ${first}) a.style.animation = "grow 100ms linear infinite"; };`);
    const found = await values(page, first + 31, "[parseFloat(getComputedStyle(a).width), rounds.join()]");
    near(found.slice(first).map(([width]) => width), Array.from({ length: 31 }, (_, n) => (n % 3) * 200));
    assert.equal(found.at(-1)[1], "3,6,9,12,15,18,21,24,27,30");
  }
});

test("the browser goes on after the end of an animation that it could run beside the page", async () => {
  const fade = "@keyframes fade { from { opacity: 0 } to { opacity: 1 } }";
  for (const [style, change] of [["animation: fade 200ms linear", ""], ["transition: opacity 200ms linear", "a.style.opacity = 0"], ["transition: opacity 200ms linear -100ms", "a.style.opacity = 0"], ["transition: transform 100ms linear", "a.style.transform = 'translateX(90px)'"]]) {
    for (let repeat = 0; repeat < 5; repeat++) {
      const page = await open(`<div id="a" class="bar" style="${style}"></div>`, `reference.show = (n) => { if (n === 1) { ${change} } };`, { head: fade, limit: 5000 });
      await values(page, 12, "0");
    }
  }
});

test("the capture stops if the browser does not answer, and gives no picture", async () => {
  const page = await open("", "reference.show = (n) => { if (n === 1) for (;;); };", { limit: 1000 });
  await page.next();
  await assert.rejects(page.next(), /^Error: frame 1: the browser did not answer in 1 seconds \(Runtime.evaluate\)$/);
  await page.close();
});

test("an <animate> of an SVG begins in the frame that shows it", async () => {
  const picture = '<svg id="a" width="600" height="20" style="display: block"><rect height="20" fill="#f00"><animate attributeName="width" from="0" to="600" dur="1s" fill="freeze"/></rect></svg>';
  for (const first of [0, 3]) {
    const page = await open("", `reference.show = (n) => { if (n === ${first}) document.body.innerHTML = ${JSON.stringify(picture)}; };`);
    near(await bars(page, 12), Array.from({ length: 12 }, (_, n) => Math.max(n - first, 0) * 20));
  }
});

test("a video that plays is named, because it goes by the real clock", async () => {
  const page = await open("", `reference.show = (n) => { if (n === 0) { const canvas = document.createElement("canvas"); canvas.getContext("2d"); const video = document.createElement("video"); video.muted = true; video.srcObject = canvas.captureStream(); video.play().catch(() => {}); document.body.append(video); } };`);
  await page.next({ keep: false });
  assert.deepEqual(await page.asked(), [{ what: "a playing <video>", frame: 0, followed: false }]);
  await page.close();
});
