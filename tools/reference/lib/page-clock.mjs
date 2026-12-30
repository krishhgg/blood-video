/** 1 January 2026, 00:00:00 UTC. The same as in packages/api. Our own choice. */
export const START = 1_767_225_600_000;
/** Where the video begins on the browser's own timeline of animations, in ms from the start of the page. All of its loading must fit in before. */
export const TIMELINE = 100_000;

/**
 * Replaces the clock, timers, animation frames and random numbers of a page with ones that follow the frames of a video, and returns
 * what the capture needs to step through them. It runs inside the page, so it must not use anything from outside of itself.
 *
 * The rules are those of our renderer (docs/reference-lab.md, "Time that follows the video"). So a picture made with it says nothing
 * about whether they are the right ones.
 *
 * It has two stages. At first only the timers are replaced, for React: its work waits in a list of ours, so that we know when it is at
 * rest, and takes no time of the video. handOver() then gives the clock to the project.
 */
export function installClock(page, { fps, start, timeline = 0 }) {
  const TICKS = Math.max(1, Math.round(60 / fps)); // Animation frames for each frame of the video.
  const LONGEST_WAIT = 30_000;
  const MOST_CALLS = 2000; // In one frame.
  const MOST_IN_ALL = 20_000; // With the pieces of React's work.
  const RealDate = page.Date;
  const realTimeout = page.setTimeout.bind(page);
  const channel = new page.MessageChannel();

  let now = 0; // What components see, in milliseconds since frame 0.
  let wait = null; // The second clock, while a frame waits.
  let isCallback = false; // The project's timers and animation frames read the second clock, components do not.
  let depth = 0;
  let calls = 0;
  let ran = 0;
  let last = 0;
  let frame = null;
  const timers = new Map();
  let waiting = new Map();
  let running = new Map();
  const reactWork = new Map();
  const holds = new Map();
  const asked = new Map();
  const errors = [];
  const decoded = new WeakMap(); // The address by picture.
  const drawings = new WeakMap(); // When each SVG with animations of its own came into the page.

  const note = (what, isOurs = true) => {
    if (!asked.has(what)) asked.set(what, { what, frame, followed: isOurs });
  };
  const time = () => (isCallback && wait !== null ? wait : now);

  /** Runs something of the project. An error goes on record and does not stop the others, as in a browser. */
  function run(call) {
    if (++ran > MOST_IN_ALL) throw new Error("React does not come to rest in this frame");
    try {
      call();
    } catch (error) {
      errors.push(String(error?.stack ?? error));
    }
  }
  function callBack(call) {
    if (++calls > MOST_CALLS) throw new Error(`more than ${MOST_CALLS} timers and animation frames ran in one frame, and it did not come to rest`);
    isCallback = true;
    run(call);
  }

  // Both come after all promise jobs, and unlike a timer they have no least delay. The project must not run inside a message, because
  // it would then find that message in window.event. So this is only for where there is no scheduler.
  const task = page.scheduler?.postTask.bind(page.scheduler);
  const turn = () =>
    task?.(() => {}) ??
    new Promise((done) => {
      channel.port1.onmessage = () => done();
      channel.port2.postMessage(null);
    });
  /** After each callback: its promise jobs, which still have its time, and then the work of React, which has the time of the frame. */
  async function rest() {
    await turn();
    isCallback = false;
    while (reactWork.size > 0) {
      const [[id, work]] = reactWork;
      reactWork.delete(id);
      run(work);
      await turn();
    }
  }

  function startTimer(repeats, call, delay, args) {
    if (typeof call !== "function") throw new TypeError("A timer needs a function");
    const asks = Number(delay);
    const least = depth > 5 ? 4 : 0; // HTML standard, timers: a nesting level greater than 5 waits at least 4 ms.
    const length = Math.max(asks > 0 && asks < 2147483648 ? asks : 0, least);
    timers.set(++last, { due: (wait ?? now) + length, length: repeats ? length : null, depth: depth + 1, inWait: wait !== null, call: () => call(...args) });
    return last;
  }
  function first() {
    let found = null;
    for (const [id, timer] of timers) if (found === null || timer.due < found.timer.due) found = { id, timer };
    return found;
  }
  async function fire({ id, timer }) {
    timers.delete(id);
    depth = timer.depth;
    if (timer.length !== null) {
      timer.due += depth > 5 ? Math.max(timer.length, 4) : timer.length;
      timer.depth++;
      timer.inWait ||= wait !== null;
      timers.set(id, timer); // At the end, so that others of the same time have their turn.
    }
    callBack(timer.call);
    depth = 0;
    await rest();
    await released();
  }
  async function animate() {
    running = waiting;
    waiting = new Map();
    for (const [id, call] of running) {
      running.delete(id);
      callBack(() => call(now));
      await turn(); // The promise jobs of each one come before the next.
    }
    await rest();
    await released();
  }

  /**
   * What is loaded for real, such as a font. It takes no time of the video. The pictures are decoded too: if the browser paints a box
   * before, a background shows as a fringe around the picture that covers it.
   */
  async function loaded() {
    const { document } = page;
    if (!document) return;
    while (document.fonts.status === "loading") await document.fonts.ready;
    const fresh = [...document.images].filter((image) => image.loading !== "lazy" && decoded.get(image) !== image.src);
    for (const image of fresh) decoded.set(image, image.src);
    // The browser does not move <animate> and its like with the frames that we ask for. So each drawing gets its time by hand.
    for (const inside of document.querySelectorAll("animate, animateMotion, animateTransform, set")) {
      let drawing = inside.ownerSVGElement;
      while (drawing?.ownerSVGElement) drawing = drawing.ownerSVGElement;
      if (!drawing) continue;
      if (!drawings.has(drawing)) {
        drawings.set(drawing, now);
        drawing.pauseAnimations();
      }
      drawing.setCurrentTime((now - drawings.get(drawing)) / 1000);
    }
    // A video goes on by the real clock.
    for (const { paused, localName } of document.querySelectorAll("video, audio")) if (!paused) note(`a playing <${localName}>`, false);
    await Promise.all(fresh.map((image) => image.decode().catch(() => {}))); // The capture reports a file that does not load.
    await rest();
  }
  /** Lets the frame wait until nothing holds it any more. The time of the video stands still, and timers run early. */
  async function released() {
    if (holds.size === 0 || wait !== null) return;
    wait = now;
    while (holds.size > 0) {
      await loaded();
      if (holds.size === 0) break;
      const next = first();
      if (next !== null && next.timer.due - now <= LONGEST_WAIT) {
        wait = Math.max(wait, next.timer.due);
        await fire(next);
        continue;
      }
      // Something real may still answer, such as a picture that the project loads itself.
      const isStuck = () => holds.size > 0 && first()?.id === next?.id;
      for (let tries = 0; tries < 100 && isStuck(); tries++) await new Promise((done) => realTimeout(done, 20));
      await rest();
      if (isStuck()) throw new Error(`nothing is left that could release ${[...holds.values()].join(", ")}`);
    }
    for (const timer of timers.values()) {
      if (timer.inWait) timer.due -= wait - now;
      timer.inWait = false;
    }
    wait = null;
  }
  /** What is due now. */
  async function due() {
    for (let next = first(); next !== null && next.timer.due <= now; next = first()) await fire(next);
  }

  const replaced = (name, value) => Object.defineProperty(page, name, { value, writable: true, configurable: true });
  const react = (work) => (reactWork.set(++last, work), last);
  const real = Object.fromEntries(["setImmediate", "clearImmediate", "performance"].map((name) => [name, Object.getOwnPropertyDescriptor(page, name)]));
  replaced("setImmediate", react); // React's scheduler takes it if it is there.
  replaced("clearImmediate", (id) => reactWork.delete(id));
  replaced("setTimeout", react);
  replaced("clearTimeout", (id) => reactWork.delete(id));

  replaced("performance", { now: () => now }); // What React asks is no question of the project.

  /** Everything that is loaded from now on gets the clock of the video. */
  function handOver() {
    for (const [name, before] of Object.entries(real)) before ? Object.defineProperty(page, name, before) : delete page[name];
    const starts = (name, repeats) => replaced(name, (call, delay, ...args) => (note(`${name}()`), startTimer(repeats, call, delay, args)));
    starts("setTimeout", false);
    starts("setInterval", true);
    const stop = (id) => void timers.delete(Number(id));
    replaced("clearTimeout", stop);
    replaced("clearInterval", stop);
    replaced("requestAnimationFrame", (call) => {
      if (typeof call !== "function") throw new TypeError("requestAnimationFrame() needs a function");
      note("requestAnimationFrame()");
      waiting.set(++last, call);
      return last;
    });
    replaced("cancelAnimationFrame", (id) => {
      waiting.delete(id);
      running.delete(id);
    });

    // They would run by the real clock. Our renderer has none either, and libraries then do the work in the page.
    for (const name of ["Worker", "SharedWorker"]) delete page[name];

    const date = (what) => (note(what), start + time());
    class VideoDate extends RealDate {
      constructor(...args) {
        super(...(args.length === 0 ? [date("new Date()")] : args));
      }
      static now() {
        return Math.trunc(date("Date.now()"));
      }
    }
    // Date() without `new` gives a text, and a class cannot be called.
    replaced("Date", new Proxy(VideoDate, { apply: () => new RealDate(date("Date()")).toString() }));
    VideoDate.prototype.constructor = page.Date;
    Object.defineProperty(page.performance, "now", { value: () => (note("performance.now()"), time()), configurable: true });
    Object.defineProperty(page.performance, "timeOrigin", { get: () => (note("performance.timeOrigin"), start), configurable: true });

    // A library may start an animation of the browser at a time that it has from performance.now().
    if (page.AnimationTimeline) {
      Object.defineProperty(page.AnimationTimeline.prototype, "currentTime", { get: () => (note("document.timeline.currentTime"), now), configurable: true });
      const before = Object.getOwnPropertyDescriptor(page.Animation.prototype, "startTime");
      Object.defineProperty(page.Animation.prototype, "startTime", {
        ...before,
        get() {
          const time = before.get.call(this);
          return time === null ? null : time - timeline;
        },
        set(time) {
          before.set.call(this, time === null ? null : time + timeline);
        },
      });
    }
    // Not noted, because React reads it for every event that it hands on.
    if (page.Event) Object.defineProperty(page.Event.prototype, "timeStamp", { get: () => time(), configurable: true });

    let state = 1;
    const random = (what) => {
      note(what);
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const fill = (what, bytes) => {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(random(what) * 256);
      return bytes;
    };
    page.Math.random = () => random("Math.random()");
    const crypto = {
      getRandomValues(into) {
        fill("crypto.getRandomValues()", new Uint8Array(into.buffer, into.byteOffset, into.byteLength));
        return into;
      },
      randomUUID() {
        const bytes = fill("crypto.randomUUID()", new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64; // RFC 9562, section 5.4: version 4 and variant 10.
        bytes[8] = (bytes[8] & 63) | 128;
        const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
        return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
      },
    };
    for (const [name, value] of Object.entries(crypto)) Object.defineProperty(page.crypto, name, { value, configurable: true });

    // Not replaced. The capture names them, because a picture made with them can differ from run to run.
    const watch = (owner, name, what) => {
      const before = owner && Object.getOwnPropertyDescriptor(owner, name);
      if (!before) return;
      const seen = (use) => function (...args) {
        note(what, false);
        return use.apply(this, args);
      };
      if (before.get) Object.defineProperty(owner, name, { ...before, get: seen(before.get) });
      else Object.defineProperty(owner, name, { ...before, value: new Proxy(before.value, { apply: (f, self, args) => (note(what, false), Reflect.apply(f, self, args)), construct: (f, args, target) => (note(what, false), Reflect.construct(f, args, target)) }) });
    };
    watch(page, "requestIdleCallback", "requestIdleCallback()");
    watch(page, "AudioContext", "AudioContext");
    for (const name of ["postTask", "yield"]) watch(page.Scheduler?.prototype, name, `scheduler.${name}()`);
    for (const name of Object.getOwnPropertyNames(page.Temporal?.Now ?? {})) watch(page.Temporal.Now, name, `Temporal.Now.${name}()`);
    const { DateTimeFormat } = page.Intl;
    for (const name of ["format", "formatToParts"]) {
      const before = Object.getOwnPropertyDescriptor(DateTimeFormat.prototype, name);
      // Without a date it is the time now, so it gets ours.
      const withDate = (use) => (value) => use(value === undefined ? date(`Intl.DateTimeFormat ${name}()`) : value);
      Object.defineProperty(DateTimeFormat.prototype, name, before.get ? { ...before, get() { return withDate(before.get.call(this)); } } : { ...before, value(value) { return withDate((one) => before.value.call(this, one))(value); } });
    }
  }

  /** `moved` says whether anything of the project or of React ran. */
  async function step(work) {
    const before = ran;
    try {
      await work();
    } catch (error) {
      errors.push(String(error?.message ?? error));
    }
    return { errors: errors.splice(0), moved: ran > before };
  }

  return {
    handOver,
    /** The frame waits until release() gets the name back. */
    hold: (id, name) => void holds.set(id, name),
    release: (id) => void holds.delete(id),
    fail: (message) => void errors.push(message),
    asked: () => [...asked.values()],
    /** After the project has loaded. Its timers belong to the video, so they only run here if it waits for something. */
    begin: () =>
      step(async () => {
        await rest();
        await released();
      }),
    /** Goes on to the next frame, which show() renders. */
    next: (show) =>
      step(async () => {
        frame = frame === null ? 0 : frame + 1;
        const from = now;
        const to = (frame * 1000) / fps;
        calls = ran = 0;
        for (let tick = frame === 0 ? TICKS : 1; ; ) {
          const tickAt = tick < TICKS ? from + ((to - from) * tick) / TICKS : Infinity;
          const next = first();
          if (next !== null && next.timer.due < to && next.timer.due <= tickAt) {
            now = Math.max(now, next.timer.due);
            await fire(next);
          } else if (tickAt === Infinity) break;
          else {
            now = tickAt;
            tick++;
            await animate();
          }
        }
        now = to;
        run(() => show(frame));
        await rest();
        await released();
        await due();
        await animate();
        await loaded();
        await released();
        await due();
      }),
    /** After the browser has laid out the page: what observers have started. */
    follow: () =>
      step(async () => {
        await loaded();
        await released();
        await due();
      }),
  };
}

/**
 * The script for the head of a page that openPage() of driven-page.mjs steps through. After it come React, reference.handOver() and the
 * project. The project renders frame n in reference.show(n).
 */
export const clockScript = (fps) => `{
  const clock = (${installClock})(window, ${JSON.stringify({ fps, start: START, timeline: TIMELINE })});
  window.reference = { ...clock, show() {}, next: () => clock.next((frame) => window.reference.show(frame)) };
}`;
