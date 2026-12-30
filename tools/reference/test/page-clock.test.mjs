// The clock for reference pages alone, without a browser. Each test is for one of its rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { installClock, START } from "../lib/page-clock.mjs";

/** A page with nothing in it but what the clock replaces. `project` runs after the hand-over. */
function open(fps, project = () => {}) {
  const page = runInNewContext("globalThis");
  const ports = [];
  Object.assign(page, {
    setTimeout,
    clearTimeout,
    performance: { now: () => 123456 },
    crypto: {},
    MessageChannel: class {
      constructor() {
        const { port1, port2 } = new MessageChannel();
        ports.push(port1);
        Object.assign(this, { port1, port2 });
      }
    },
  });
  const clock = installClock(page, { fps, start: START });
  const react = { work: page.setImmediate, timer: page.setTimeout };
  clock.handOver();
  const seen = [];
  const log = (what) => void seen.push(`${what} ${Math.round(page.performance.now() * 1000) / 1000}`);
  project({ page, log, clock, react });
  let shown = () => {};
  return {
    page, clock, react, seen, log,
    onShow: (call) => (shown = call),
    async through(frames) {
      try {
        const errors = [...(await clock.begin()).errors];
        for (let n = 0; n < frames; n++) errors.push(...(await clock.next((frame) => (assert.equal(frame, n), log(`frame ${n}:`), shown(n)))).errors);
        return errors;
      } finally {
        for (const port of ports) port.close();
      }
    },
  };
}
const lines = async (fps, frames, project) => {
  const video = open(fps, project);
  assert.deepEqual(await video.through(frames), []);
  return video.seen;
};

test("timers run at their own time, between the frames and after the frame that they fall on", async () => {
  const seen = await lines(10, 4, ({ page, log }) => {
    page.setTimeout(log, 100, "at a frame");
    page.setTimeout(log, 250, "between");
    page.setTimeout(log, 0, "at once");
    const every = page.setInterval(() => (log("every"), page.performance.now() >= 160 && page.clearInterval(every)), 80);
  });
  assert.deepEqual(seen, ["frame 0: 0", "at once 0", "every 80", "frame 1: 100", "at a frame 100", "every 160", "frame 2: 200", "between 250", "frame 3: 300"]);
});

test("of timers at the same time, the one that was set first runs first", async () => {
  const seen = await lines(10, 2, ({ page, log }) => {
    page.setTimeout(() => page.setTimeout(log, 40, "third"), 10);
    page.setTimeout(log, 50, "first");
    page.setTimeout(log, 50, "second");
  });
  assert.deepEqual(seen, ["frame 0: 0", "first 50", "second 50", "third 50", "frame 1: 100"]);
});

test("a repeated timer goes to the end of those at its time", async () => {
  const seen = await lines(10, 2, ({ page, log }) => {
    page.setInterval(log, 50, "every");
    page.setTimeout(log, 100, "once");
  });
  assert.deepEqual(seen, ["frame 0: 0", "every 50", "frame 1: 100", "once 100", "every 100"]);
});

test("from the seventh call on, a chain of timers waits at least 4 ms, and so does an interval", async () => {
  const chain = await lines(100, 2, ({ page, log }) => {
    const next = () => (log("chain"), page.setTimeout(next, 0));
    page.setTimeout(next, 0);
  });
  assert.deepEqual(chain.slice(0, 10), ["frame 0: 0", ...Array(6).fill("chain 0"), "chain 4", "chain 8", "frame 1: 10"]);
  const interval = await lines(100, 2, ({ page, log }) => void page.setInterval(log, 1, "every"));
  assert.deepEqual(interval, ["frame 0: 0", "every 1", "every 2", "every 3", "every 4", "every 5", "every 6", "frame 1: 10", "every 10"]);
});

test("waits that are no number, negative or too long count as 0", async () => {
  const seen = await lines(10, 1, ({ page, log }) => [undefined, -5, NaN, "x", Infinity, 2 ** 31, "0"].forEach((wait, i) => page.setTimeout(log, wait, i)));
  assert.equal(seen.length, 8);
});

test("animation frames divide the video evenly, the last one is exactly at the frame, and they get the time", async () => {
  for (const [fps, each] of [[24, 3], [25, 2], [29.97, 2], [30, 2], [50, 1], [60, 1], [120, 1]]) {
    const times = [];
    await lines(fps, 5, ({ page }) => {
      const next = (time) => (assert.equal(time, page.performance.now()), times.push(time), page.requestAnimationFrame(next));
      page.requestAnimationFrame(next);
    });
    assert.equal(times.length, 1 + 4 * each, `${fps}`);
    for (let n = 0; n < 5; n++) assert.equal(times[n * each], (n * 1000) / fps, `${fps}: frame ${n}`);
  }
});

test("a timer comes before an animation frame at the same time", async () => {
  const seen = await lines(10, 2, ({ page, log }) => {
    page.requestAnimationFrame(() => {
      const next = () => page.performance.now() < 50 ? page.requestAnimationFrame(next) : log("animation");
      next();
    });
    page.setTimeout(log, 50, "timer");
  });
  assert.deepEqual(seen, ["frame 0: 0", "timer 50", "animation 50", "frame 1: 100"]);
});

test("in a frame: what is due before it with the old tree, the frame, what is due at it, an animation frame, what is due by then", async () => {
  const video = open(10, ({ page, log }) => {
    page.setTimeout(log, 99, "before");
    page.setTimeout(log, 100, "at");
  });
  video.onShow((n) => {
    if (n === 1) video.page.requestAnimationFrame(() => (video.log("animation"), video.page.setTimeout(video.log, 0, "last")));
  });
  assert.deepEqual(await video.through(2), []);
  assert.deepEqual(video.seen, ["frame 0: 0", "before 99", "frame 1: 100", "at 100", "animation 100", "last 100"]);
});

test("cancelled timers and animation frames do not run, also if one of the same animation frame cancels them", async () => {
  const seen = await lines(60, 2, ({ page, log }) => {
    page.clearTimeout(page.setTimeout(log, 0, "timer"));
    page.cancelAnimationFrame(page.requestAnimationFrame(() => log("one")));
    let later;
    page.requestAnimationFrame(() => (log("two"), page.cancelAnimationFrame(later)));
    later = page.requestAnimationFrame(() => log("three"));
  });
  assert.deepEqual(seen, ["frame 0: 0", "two 0", "frame 1: 16.667"]);
});

test("promise jobs come right after each callback, and React's work after the last one of an animation frame", async () => {
  const seen = await lines(60, 1, ({ page, log, react }) => {
    for (const name of ["a", "b"]) {
      page.requestAnimationFrame(() => {
        log(name);
        react.work(() => log(`React for ${name}`));
        Promise.resolve().then(() => log(`promise of ${name}`)).then(() => log(`and ${name}`));
      });
    }
  });
  assert.deepEqual(seen, ["frame 0: 0", "a 0", "promise of a 0", "and a 0", "b 0", "promise of b 0", "and b 0", "React for a 0", "React for b 0"]);
});

test("React's work comes before the next timer, and its own timers take no time", async () => {
  const seen = await lines(10, 2, ({ page, log, react }) => {
    page.setTimeout(() => react.timer(() => log("React"), 300), 10);
    page.setTimeout(log, 10, "timer");
  });
  assert.deepEqual(seen, ["frame 0: 0", "React 10", "timer 10", "frame 1: 100"]);
});

test("the date starts on 1 January 2026 and follows the frame", async () => {
  assert.equal(new Date(START).toISOString(), "2026-01-01T00:00:00.000Z");
  const video = open(30);
  const { page } = video;
  const found = [];
  video.onShow(() => found.push([page.Date.now() - START, new page.Date().getTime() - START, page.performance.now(), Date.parse(page.Date()) - START]));
  assert.deepEqual(await video.through(32), []);
  assert.deepEqual(found[1], [33, 33, 1000 / 30, 0]);
  assert.deepEqual(found[31], [1033, 1033, 31000 / 30, 1000]);
  assert.equal(new page.Date(5).getTime(), 5);
  assert.equal(new page.Date(2020, 1, 2).getMonth(), 1);
  assert.equal(page.Date.UTC(2020, 0), Date.UTC(2020, 0));
  assert.ok(new page.Date() instanceof page.Date);
  assert.equal(new page.Date().constructor, page.Date);
  assert.equal(page.performance.timeOrigin, START);
  assert.equal(new page.Intl.DateTimeFormat("en", { timeZone: "UTC" }).format(), "1/1/2026");
});

test("the time of a frame is no sum of steps", async () => {
  const video = open(29.97);
  let now;
  video.onShow(() => (now = video.page.performance.now()));
  assert.deepEqual(await video.through(3000), []);
  assert.equal(now, 2999000 / 29.97);
});

test("random numbers are one series with a fixed beginning, for all that ask", async () => {
  const { page, through } = open(30);
  // By hand from the rule: imul(1, 1664525) + 1013904223, and again with the result.
  const [a, b] = [1015568748, (Math.imul(1015568748, 1664525) + 1013904223) >>> 0];
  assert.equal(page.Math.random(), a / 2 ** 32);
  const bytes = page.crypto.getRandomValues(new Uint8Array(1));
  assert.equal(bytes[0], Math.floor((b / 2 ** 32) * 256));
  assert.match(page.crypto.randomUUID(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const words = open(30);
  const plain = open(30);
  const filled = words.page.crypto.getRandomValues(new Uint32Array(2));
  assert.deepEqual([...new Uint8Array(filled.buffer)], Array.from({ length: 8 }, () => Math.floor(plain.page.Math.random() * 256)));
  for (const one of [{ through }, words, plain]) await one.through(0);
});

/** A frame that waits until `free` is called. */
const holding = (clock) => {
  clock.hold(1, "a test");
  return () => clock.release(1);
};

test("while a frame waits, timers run early by a clock of their own, and the video stands still", async () => {
  const video = open(10);
  const { page, log } = video;
  video.onShow((n) => {
    if (n !== 1) return;
    const free = holding(video.clock);
    const count = () => (log("count"), page.setTimeout(count, 100));
    page.setTimeout(count, 100);
    page.setTimeout(() => (log("free"), video.react.work(() => log("component")), Promise.resolve().then(() => log("promise")), free()), 250);
  });
  assert.deepEqual(await video.through(3), []);
  // The last count was started 200 into the wait and has 100 to go. The wait took 250, so 50 are left at its end.
  assert.deepEqual(video.seen, ["frame 0: 0", "frame 1: 100", "count 200", "count 300", "free 350", "promise 350", "component 100", "count 150", "frame 2: 200"]);
});

test("a timer from before a wait keeps its time if it did not run in it", async () => {
  const video = open(10);
  video.page.setTimeout(video.log, 190, "from before");
  video.onShow((n) => {
    if (n !== 1) return;
    const free = holding(video.clock);
    video.page.setTimeout(free, 50);
  });
  assert.deepEqual(await video.through(3), []);
  assert.deepEqual(video.seen, ["frame 0: 0", "frame 1: 100", "from before 190", "frame 2: 200"]);
});

test("an interval from before a wait that repeats in it goes on as if the wait had taken no time", async () => {
  const video = open(10);
  const every = video.page.setInterval(video.log, 70, "every");
  video.onShow((n) => {
    if (n === 1) video.page.setTimeout(holding(video.clock), 60);
    if (n === 3) video.page.clearInterval(every);
  });
  assert.deepEqual(await video.through(4), []);
  // It ran at 140, 40 into the wait of 60. So 50 of its 70 are left at the end of the wait.
  assert.deepEqual(video.seen, ["frame 0: 0", "every 70", "frame 1: 100", "every 140", "every 150", "frame 2: 200", "every 220", "every 290", "frame 3: 300"]);
});

test("no animation frame runs in a wait", async () => {
  const video = open(10);
  video.onShow((n) => {
    if (n !== 0) return;
    const free = holding(video.clock);
    video.page.requestAnimationFrame(() => video.log("animation"));
    video.page.setTimeout(() => (video.log("free"), free()), 30);
  });
  assert.deepEqual(await video.through(1), []);
  assert.deepEqual(video.seen, ["frame 0: 0", "free 30", "animation 0"]);
});

test("a wait that nothing within 30 seconds can end is an error", async () => {
  const run = async (wait) => {
    const video = open(10);
    video.onShow((n) => void (n === 0 && video.page.setTimeout(holding(video.clock), wait)));
    return video.through(1);
  };
  assert.deepEqual(await run(30_000), []);
  assert.deepEqual(await run(30_001), ["nothing is left that could release a test"]);
});

test("timers from loading belong to the video, and run early only if loading waits", async () => {
  const project = (waits) => ({ page, log, clock }) => {
    page.setTimeout(log, 50, "loaded");
    if (waits) page.setTimeout(holding(clock), 60);
  };
  assert.deepEqual(await lines(10, 2, project(false)), ["frame 0: 0", "loaded 50", "frame 1: 100"]);
  assert.deepEqual(await lines(10, 2, project(true)), ["loaded 50", "frame 0: 0", "frame 1: 100"]);
});

test("a frame that never comes to rest is an error, and so is an error in a timer, which does not stop the others", async () => {
  const video = open(10);
  video.page.setTimeout(() => holding(video.clock), 0);
  const again = () => video.page.setTimeout(again, 1);
  again();
  assert.match((await video.through(1)).join(), /more than 2000 timers/);
  const other = open(10, ({ page, log }) => {
    page.setTimeout(() => {
      throw new Error("mine");
    }, 0);
    page.setTimeout(log, 0, "next");
  });
  assert.match((await other.through(1)).join(), /^Error: mine/);
  assert.deepEqual(other.seen, ["frame 0: 0", "next 0"]);
});

test("it says what the project has asked for and when, and leaves nothing of React's list behind", async () => {
  const video = open(10);
  assert.equal("setImmediate" in video.page, false);
  video.onShow((n) => void (n === 1 && video.page.Math.random()));
  await video.through(3);
  assert.deepEqual(video.clock.asked().filter(({ what }) => what !== "performance.now()"), [{ what: "Math.random()", frame: 1, followed: true }]);
});
