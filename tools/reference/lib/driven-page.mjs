// Pages whose browser draws only when we ask, at a time that we give. CSS animations, transitions and observers then follow our time.
// The browser does it itself: DevTools protocol, HeadlessExperimental.beginFrame. Seen to work on Linux only.
import { launch } from "./browser.mjs";
import { decode } from "./compare.mjs";
import { TIMELINE } from "./page-clock.mjs";

/**
 * Without the second one, a picture can miss what was changed just before. Without the third, animations run beside the page: then
 * getComputedStyle() gave the same old value for several frames, and the browser sometimes did not answer any more after an end.
 */
export const DRIVEN = ["--enable-begin-frame-control", "--run-all-compositor-stages-before-draw", "--disable-threaded-animation"];
/**
 * A second frame at the same microsecond is not painted, or not even answered. So each further one at the same place of the video is one
 * microsecond later, in ms. HALF keeps a time from being rounded down to the microsecond before.
 */
const NEXT = 0.001;
const HALF = 0.0005;
/**
 * The browser rounds the time of a frame to a step of this many ms, counted from the start of the page, and not always the same way. So
 * our frames lie on such steps. All layouts of a frame after the first are one step later. Animations start in the first one, so at the
 * frame of its end an animation has surely ended. At the exact time, 100 ms were 99.99999999999432 for the browser in some pages.
 */
const STEP = 0.005;
/** So much may an edge that is moving change between two pictures of a frame, of 255. They are NEXT apart. */
const MOVED = 16;
/** How often a picture is compared with the one before it. */
const TRIES = 5;
/** How long one answer of the browser may take, in ms of real time. After that the capture stops. */
const LIMIT = 60_000;
/** How often a frame may be laid out until it comes to rest. */
const MOST = 50;

/** The browser for driven pages. Ordinary pages do not draw in it. */
export async function launchDriven() {
  const browser = await launch(DRIVEN);
  const control = await browser.newBrowserCDPSession();
  const pages = new Map();
  control.on("Target.receivedMessageFromTarget", ({ sessionId, message }) => pages.get(sessionId)?.(JSON.parse(message)));
  return {
    version: () => browser.version(),
    close: () => browser.close(),
    open: (url, options) => openPage(control, pages, url, options),
  };
}

async function openPage(control, pages, url, { width, height, fps = 30, limit = LIMIT }) {
  // Playwright has no page for such a target, so its messages go through the session of the browser.
  const { targetId } = await control.send("Target.createTarget", { url: "about:blank", width, height, enableBeginFrameControl: true });
  const { sessionId } = await control.send("Target.attachToTarget", { targetId, flatten: false });
  const open = new Map();
  const loading = new Set();
  const problems = [];
  let count = 0;
  let isLoaded;
  const load = new Promise((done) => (isLoaded = done));
  /** Rejects if the browser does not answer. It was seen to hang, and a capture must not wait for ever. */
  const inTime = (answer, what) => {
    let timer;
    const late = new Promise((_, failed) => (timer = setTimeout(() => failed(new Error(`${frame < 0 ? "before frame 0" : `frame ${frame}`}: the browser did not answer in ${limit / 1000} seconds (${what})`)), limit)));
    return Promise.race([answer, late]).finally(() => clearTimeout(timer));
  };
  let frame = -1;
  const events = {
    "Page.loadEventFired": () => isLoaded(),
    "Network.requestWillBeSent": ({ requestId }) => loading.add(requestId),
    "Network.loadingFinished": ({ requestId }) => loading.delete(requestId),
    "Network.loadingFailed": ({ requestId, errorText, canceled }) => (loading.delete(requestId), canceled || problems.push(`a file was not loaded: ${errorText}`)),
    "Network.responseReceived": ({ response }) => response.status >= 400 && problems.push(`${response.status} for ${response.url}`),
    "Runtime.exceptionThrown": ({ exceptionDetails: found }) => problems.push(found.exception?.description ?? found.text),
  };
  pages.set(sessionId, ({ id, method, params, result, error }) => {
    if (id === undefined) return events[method]?.(params);
    const { done, failed } = open.get(id);
    open.delete(id);
    if (error) failed(new Error(error.message));
    else done(result);
  });
  const send = (method, params = {}) =>
    inTime(
      new Promise((done, failed) => {
        open.set(++count, { done, failed });
        control.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id: count, method, params }) }).catch(failed);
      }),
      method,
    );
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  /** Files that the page has asked for. They take no time of the video. */
  async function filesArrive() {
    const waited = loading.size > 0;
    for (let i = 0; loading.size > 0; i++) {
      if (i === 1000) throw new Error("a file did not arrive in 10 seconds");
      await new Promise((done) => setTimeout(done, 10));
    }
    return waited;
  }
  const mustBeWell = (where) => {
    if (problems.length > 0) throw new Error(`${where}: ${[...new Set(problems.splice(0))].join("\n")}`);
  };
  const call = async (name, where) => {
    const { errors, moved } = await evaluate(`reference.${name}()`);
    problems.push(...errors);
    mustBeWell(where);
    return moved;
  };

  await Promise.all(["Page.enable", "Runtime.enable", "Network.enable"].map((method) => send(method)));
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
  await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  // The page asks for every frame. Otherwise the browser rests while an animation waits for its delay, and wakes up by the real clock.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "{ const ask = requestAnimationFrame.bind(window); const again = () => ask(again); again(); }" });
  await send("Page.navigate", { url });
  await inTime(load, "loading the page");
  await filesArrive();
  mustBeWell("while the page loaded");
  await send("Performance.enable");
  const { metrics } = await send("Performance.getMetrics");
  const metric = (wanted) => metrics.find(({ name }) => name === wanted).value * 1000;
  const start = metric("NavigationStart") + TIMELINE;
  if (metric("Timestamp") > start) throw new Error(`the page took more than ${TIMELINE / 1000} seconds to load`);

  let extra = 0;
  const draw = (more) => send("HeadlessExperimental.beginFrame", { frameTimeTicks: start + Math.round((frame * 1000) / fps / STEP) * STEP + (extra > 0 ? STEP : 0) + HALF + NEXT * extra++, interval: 1000 / fps, ...more });
  /** Lays the page out until nothing new comes of it. Always twice, because the start of an animation is told one layout later. */
  async function layOut(hasClock, where) {
    for (let i = 0; ; i++) {
      if (i === MOST) throw new Error(`${where}: the page does not come to rest`);
      await draw();
      const arrived = await filesArrive();
      const moved = hasClock && (await call("follow", where));
      if (!arrived && !moved && i > 0) return;
    }
  }
  async function picture() {
    const { screenshotData } = await draw({ screenshot: { format: "png" } });
    if (!screenshotData) throw new Error("the browser gave no picture");
    return Buffer.from(screenshotData, "base64");
  }
  /**
   * The same picture must come twice in a row, or it was not finished. Only while an animation runs, its edges may be a little further,
   * and there are more tries, because an edge can also reach the next whole pixel just between two pictures.
   */
  async function twice(hasClock, where) {
    let png = await picture();
    for (let tries = 1; ; tries++) {
      const last = decode(png).data;
      png = await picture();
      const data = decode(png).data;
      if (data.equals(last)) break;
      const moves = await evaluate("document.getAnimations().some((one) => one.playState === 'running')");
      // The colour of a pixel counts as much as the pixel covers. Where that is next to nothing, any colour looks the same.
      const seen = (from, i) => (i % 4 === 3 ? from[i] : (from[i] * from[i | 3]) / 255);
      if (moves && data.every((_, i) => Math.abs(seen(data, i) - seen(last, i)) <= MOVED)) break;
      if (!moves || tries === TRIES) throw new Error(`${where}: two pictures of it differ`);
    }
    if (hasClock && (await call("follow", where))) throw new Error(`${where}: the page changed while the picture was taken`);
    mustBeWell(where);
    return png;
  }

  return {
    evaluate,
    /** For a page without our clock. */
    async still() {
      frame = 0;
      await evaluate("Promise.all([...document.images].map((image) => image.decode()))"); // As loaded() in page-clock.mjs.
      await layOut(false, "the page");
      return twice(false, "the page");
    },
    /** Goes on by one frame. Frame 0 comes first, and none is left out. The answer is the picture, or null without `keep`. */
    async next({ keep = true } = {}) {
      if (frame === -1) await call("begin", "before frame 0");
      frame++;
      extra = 0;
      const where = `frame ${frame}`;
      await call("next", where);
      await layOut(true, where);
      return keep ? twice(true, where) : null;
    },
    asked: () => evaluate("reference.asked()"),
    close: async () => {
      pages.delete(sessionId);
      await control.send("Target.closeTarget", { targetId });
    },
  };
}
