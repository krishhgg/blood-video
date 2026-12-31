// The clock alone, without React or a project.
import assert from "node:assert/strict";
import { test } from "node:test";
import { START, ticksPerFrame, VideoTime } from "../src/video-time.ts";

/** Goes through the frames and writes down what `log` gets, with the time of each call. */
function through(frames: number, fps: number, begin: (time: VideoTime, log: (what: string) => void) => void): string[] {
  const time = new VideoTime();
  const seen: string[] = [];
  const log = (what: string) => void seen.push(`${what} ${Math.round(time.now * 1000) / 1000}`);
  for (let frame = 0; frame < frames; frame++) {
    time.goTo(frame, fps);
    while (time.before());
    log(`frame ${frame}:`);
    if (frame === 0) begin(time, log);
    while (time.at()) assert.equal(time.tooMuch(), null);
  }
  return seen;
}

test("the start is the first of January 2026 in UTC", () => assert.equal(new Date(START).toISOString(), "2026-01-01T00:00:00.000Z"));

test("timers run at their own time, between the frames and at them", () => {
  const seen = through(4, 10, (time, log) => {
    time.startTimer(false, log, 100, ["at a frame"]);
    time.startTimer(false, log, 250, ["between"]);
    time.startTimer(false, log, 0, ["at once"]);
    const every = time.startTimer(true, () => (log("every"), time.now >= 160 && time.stopTimer(every)), 80, []);
  });
  assert.deepEqual(seen, ["frame 0: 0", "at once 0", "every 80", "frame 1: 100", "at a frame 100", "every 160", "frame 2: 200", "between 250", "frame 3: 300"]);
});

test("animation frames divide the video evenly, and one is exactly at each frame", () => {
  assert.deepEqual([24, 25, 30, 50, 60, 120, 1].map(ticksPerFrame), [3, 2, 2, 1, 1, 1, 60]);
  const seen = through(3, 30, (time, log) => {
    const next = (at: unknown) => {
      assert.equal(at, time.now);
      log("tick");
      time.requestFrame(next);
    };
    time.requestFrame(next);
  });
  assert.deepEqual(seen, ["frame 0: 0", "tick 0", "tick 16.667", "frame 1: 33.333", "tick 33.333", "tick 50", "frame 2: 66.667", "tick 66.667"]);
});

test("at every rate, an endless loop of animation frames has a fixed number of calls in each frame, and the last is at the frame", () => {
  for (const [fps, each] of [[24, 3], [25, 2], [29.97, 2], [30, 2], [50, 1], [60, 1]] as const) {
    const calls: number[] = [];
    through(fps === 29.97 ? 30 : fps + 1, fps, (time) => {
      const next = () => (calls.push(time.now), time.requestFrame(next));
      time.requestFrame(next);
    });
    const frames = fps === 29.97 ? 30 : fps + 1;
    assert.equal(calls.length, 1 + (frames - 1) * each, `${fps}`);
    for (let frame = 0; frame < frames; frame++) assert.equal(calls[frame * each], (frame * 1000) / fps, `${fps}: frame ${frame}`);
    const steps = calls.slice(1).map((at, index) => at - calls[index]!);
    for (const step of steps) assert.ok(Math.abs(step - 1000 / fps / each) < 1e-6, `${fps}: ${step}`);
  }
});

test("a timer that ends exactly at a frame runs in that frame, whichever frame it was set in", () => {
  for (const fps of [24, 25, 30, 50, 60]) {
    for (const wait of [200, 500, 1000, 1500].filter((one) => (one * fps) % 1000 === 0)) {
      const time = new VideoTime();
      const ran: string[] = [];
      let now = "";
      for (let frame = 0; frame <= 90 + (wait * fps) / 1000; frame++) {
        time.goTo(frame, fps);
        now = `before ${frame}`;
        while (time.before());
        now = `in ${frame}`;
        if (frame < 90) time.startTimer(false, () => ran.push(now), wait, []);
        while (time.at());
      }
      assert.deepEqual(ran, Array.from({ length: 90 }, (_, start) => `in ${start + (wait * fps) / 1000}`), `${wait} ms at ${fps} fps`);
    }
  }
});

test("a cancelled animation frame does not run, also if one before it cancels it", () => {
  const seen = through(2, 60, (time, log) => {
    let second = 0;
    time.requestFrame(() => (log("first"), time.cancelFrame(second)));
    second = time.requestFrame(() => log("second"));
    time.cancelFrame(time.requestFrame(() => log("third")));
  });
  assert.deepEqual(seen, ["frame 0: 0", "first 0", "frame 1: 16.667"]);
});

test("a chain of timers without a delay moves on with the video", () => {
  let calls = 0;
  const times: number[] = [];
  through(2, 10, (time) => {
    const next = () => {
      calls++;
      times.push(time.now);
      time.startTimer(false, next, 0, []);
    };
    next();
  });
  assert.deepEqual(times.slice(0, 9), [0, 0, 0, 0, 0, 0, 0, 4, 8]);
  assert.equal(calls, times.length);
  assert.equal(times.at(-1), 100);
});

test("a frame that waits runs its timers early, and its time stays", () => {
  const time = new VideoTime();
  time.goTo(0, 30);
  while (time.before());
  const seen: string[] = [];
  time.startTimer(false, () => seen.push("late"), 500, []);
  time.startTimer(false, () => seen.push("soon"), 200, []);
  time.startTimer(false, () => seen.push("too late"), 30_001, []);
  assert.deepEqual([time.early(), time.early(), time.early()], [true, true, false]);
  assert.deepEqual([seen, time.now], [["soon", "late"], 500]);
  time.leaveWait();
  assert.equal(time.now, 0);
  time.endWait();
  assert.equal(time.now, 0);
});

test("the time of a frame has no error that grows", () => {
  const time = new VideoTime();
  for (let frame = 0; frame <= 18_000; frame++) {
    time.goTo(frame, 29.97);
    while (time.before());
    while (time.at());
  }
  assert.equal(time.now, (18_000 * 1000) / 29.97);
});

test("animation frames that nobody asks for take no steps, and the next one has its usual place", () => {
  const time = new VideoTime();
  time.goTo(0, 1e-10);
  while (time.before());
  while (time.at());
  time.goTo(1, 1e-10);
  assert.equal(time.before(), false);
  assert.equal(time.now, 1000 / 1e-10);
  // The frame from 0 to 1000 ms has 60 of them. The timer is between the first and the second, and then exactly at one.
  for (const [due, next] of [[20, 2000 / 60], [500, 500]] as const) {
    const later = new VideoTime();
    later.goTo(0, 1);
    while (later.before());
    while (later.at());
    let at = 0;
    later.startTimer(false, () => later.requestFrame(() => (at = later.now)), due, []);
    later.goTo(1, 1);
    while (later.before());
    assert.equal(at, next);
  }
});

test("what never comes to rest in a frame is found", () => {
  const time = new VideoTime();
  time.goTo(0, 30);
  while (time.before());
  const again = () => void time.startTimer(false, again, 1, []);
  again();
  for (let i = 0; i <= 2000; i++) time.early();
  assert.equal(time.tooMuch()?.code, "BV3009");
});
