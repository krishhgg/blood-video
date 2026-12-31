// Time that follows the video: in frame n, n / fps seconds have passed. Only if the host asks for it, see timeFollowsVideo in host.ts.
// Nothing here depends on the computer, so the same frames in the same order always give the same calls at the same times.
import { problem, type Diagnostic } from "./problem.ts";

type Callback = (...args: unknown[]) => void;
/** A timer or an animation frame that a listener has started. `wait` is null for an animation frame. */
interface PutOff {
  id: number;
  by: object;
  wait: number | null;
}
/** What a listener did when it was called again: the new numbers of what it had started before, and what is to run now. */
export interface Again {
  numbers: ReadonlyMap<unknown, number>;
  now: number[];
}
interface Timer {
  due: number;
  /** Null for one that runs once. */
  every: number | null;
  /** How many timers in a row have led to this one. */
  depth: number;
  /** Counts from the clock of a wait, and not from that of the video. */
  waits: boolean;
  run: () => void;
}

/** 1 January 2026, 00:00:00 UTC. Our own choice, taken from nowhere. Fixed, so that a video does not change with the day of its render. */
export const START = 1_767_225_600_000;
/** 10 minutes at 30 frames per second. Counted and not measured, so that every computer stops at the same frame. */
export const MOST_FRAMES_IN_ORDER = 18_000;
/** In one frame. */
const MOST_CALLS = 2000;
/** Per second, the rate of most screens. */
const SCREEN = 60;
/** HTML standard, timers: from a depth of more than 5, a timer waits at least 4 ms. https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html */
const [DEEP, LEAST_WAIT] = [5, 4];
/** In milliseconds. The documented time limit of delayRender() is the same. */
const LONGEST_WAIT = 30_000;

/**
 * How many animation frames one frame of the video has: as close to those of a screen as an even division allows. An even division is our
 * own choice. It puts the last one exactly at each frame, so nothing on the picture is late. In exchange, a second does not always have 60
 * of them: 72 at 24 frames per second, and 50 at 25 and 50. That shows only in code that counts its calls and does not look at the time.
 */
export const ticksPerFrame = (fps: number): number => Math.max(1, Math.round(SCREEN / fps));

export class VideoTime {
  /** In milliseconds since frame 0. */
  now = 0;
  /**
   * While a frame waits, for example with delayRender(): the time of the frame, and how late it is for the code that it waits for. That
   * code may be a chain of timers, or look how much time has passed. But waiting takes no time of the video, so components do not see it.
   */
  #wait: { began: number; now: number } | null = null;
  #timers = new Map<number, Timer>();
  #waiting = new Map<number, (time: number) => void>();
  /** Those of the animation frame that is running. One of them can cancel a later one. */
  #running = new Map<number, (time: number) => void>();
  /** The number of the last timer or animation frame. Not from 1 on, so that what a project counts is not taken for one, see isRestarted(). */
  #last = 1_000_000;
  /** What was stopped since watchStops(). */
  #stopped: Map<unknown, Timer | null> | null = null;
  /** The listener that is being called, and what listeners have started that did not run yet. */
  #by: object | null = null;
  #putOff = new Map<number, PutOff>();
  /** Of these, what has run since the last event, and how many of them takeRun() has given. */
  #ran: PutOff[] = [];
  #taken = 0;
  /** While a listener is called again. */
  #stops: { one: PutOff; due: number }[] | null = null;
  #depth = 0;
  #calls = 0;
  /** Of the frame that is being reached: its time, the one before, and the animation frames in between. */
  #from = 0;
  #to = 0;
  #ticks = 1;
  #tick = 1;

  startTimer(repeat: boolean, run: unknown, delay: unknown, args: unknown[]): number {
    if (typeof run !== "function") throw new TypeError("A timer needs a function");
    const asked = Number(delay);
    // HTML standard: the wait is a signed number of 32 bits. A larger one is 0, as in browsers.
    const wait = this.#atLeast(asked > 0 && asked < 2147483648 ? asked : 0, this.#depth);
    this.#timers.set(++this.#last, { due: (this.#wait?.now ?? this.now) + wait, every: repeat ? wait : null, depth: this.#depth + 1, waits: this.#wait !== null, run: () => (run as Callback)(...args) });
    this.#note(wait);
    return this.#last;
  }
  stopTimer(id: unknown): void {
    const timer = this.#timers.get(id as number);
    if (timer !== undefined) this.#stopped?.set(id, timer);
    this.#forgetPutOff(id, timer?.due ?? 0);
    this.#timers.delete(id as number);
  }
  requestFrame(run: unknown): number {
    if (typeof run !== "function") throw new TypeError("requestAnimationFrame() needs a function");
    this.#waiting.set(++this.#last, run as (time: number) => void);
    this.#note(null);
    return this.#last;
  }
  cancelFrame(id: unknown): void {
    if (this.#waiting.has(id as number)) this.#stopped?.set(id, null);
    this.#forgetPutOff(id, 0);
    this.#waiting.delete(id as number);
    this.#running.delete(id as number);
  }
  #atLeast(wait: number, depth: number): number {
    return depth > DEEP ? Math.max(wait, LEAST_WAIT) : wait;
  }

  /** From now on, isRestarted() knows what is stopped. */
  watchStops(): void {
    this.#stopped = new Map();
  }
  /**
   * Whether `before` is the number of a timer that was stopped since watchStops(), and `now` that of one that waits in its place for the same
   * moment. Or the same with an animation frame. So a listener that only puts off its work, again and again, does the same each time.
   */
  isRestarted(before: unknown, now: unknown): boolean {
    const old = this.#stopped?.get(before);
    if (old === undefined) return false;
    if (old === null) return this.#waiting.has(now as number);
    const timer = this.#timers.get(now as number);
    return timer !== undefined && timer.due === old.due && timer.every === old.every && timer.waits === old.waits;
  }

  #note(wait: number | null): void {
    if (this.#by !== null) this.#putOff.set(this.#last, { id: this.#last, by: this.#by, wait });
  }
  #forgetPutOff(id: unknown, due: number): void {
    const one = this.#putOff.get(id as number);
    if (one === undefined) return;
    this.#stops?.push({ one, due });
    this.#putOff.delete(one.id);
  }
  #hasRun(id: number, isOver: boolean): void {
    const one = this.#putOff.get(id);
    if (one === undefined) return;
    this.#ran.push(one);
    if (isOver) this.#putOff.delete(id);
  }
  /** Calls a listener, and keeps in mind what it starts. */
  listen(by: object, call: () => void): void {
    this.#by = by;
    try {
      call();
    } finally {
      this.#by = null;
    }
  }
  /** Before the listeners are called for a new event. */
  beginEvent(): void {
    this.#ran = this.#ran.slice(this.#taken);
    this.#taken = 0;
  }
  /** The listener of the next thing that was put off and has run, or null. */
  takeRun(): object | null {
    const one = this.#ran[this.#taken];
    if (one === undefined) return null;
    this.#taken++;
    return one.by;
  }
  /**
   * Calls a listener again after what it had put off has run. What it starts in place of something that still waits keeps the moment of that, so
   * nothing gets late. What it starts in place of something that has run is to run now. Null if it starts or stops anything else.
   */
  again(by: object, call: () => void): Again | null {
    const stops: { one: PutOff; due: number }[] = (this.#stops = []);
    const from = this.#last;
    try {
      this.listen(by, call);
    } finally {
      this.#stops = null;
    }
    const ran = this.#ran.filter((one) => one.by === by);
    const numbers = new Map<unknown, number>();
    const now: number[] = [];
    for (const one of [...this.#putOff.values()].filter(({ id }) => id > from)) {
      const takesPlaceOf = (other: PutOff) => other.wait === one.wait && !numbers.has(other.id);
      const stopped = stops.find((stop) => stop.one.id <= from && takesPlaceOf(stop.one));
      const before = stopped?.one ?? ran.findLast(takesPlaceOf);
      if (before === undefined) return null;
      numbers.set(before.id, one.id);
      if (stopped === undefined) now.push(one.id);
      else if (one.wait !== null) this.#timers.get(one.id)!.due = stopped.due;
    }
    return stops.every(({ one }) => one.id > from || numbers.has(one.id)) ? { numbers, now } : null;
  }
  /** Runs something that again() has named. Nobody has to look at it once more. */
  runNow(id: number): void {
    this.#putOff.delete(id);
    const [timer, frame] = [this.#timers.get(id), this.#waiting.get(id)];
    this.#calls++;
    if (timer?.every === null) this.#timers.delete(id);
    this.#waiting.delete(id);
    if (timer !== undefined) timer.run();
    else frame?.(this.now);
  }

  /** What dropAfter() needs to forget everything that was started from now on. */
  mark = (): number => this.#last;
  dropAfter(mark: number): void {
    for (const started of [this.#timers, this.#waiting]) for (const id of started.keys()) if (id > mark) started.delete(id);
  }

  /** Begins the way to this frame. `frame` counts from 0, and every one has to come. */
  goTo(frame: number, fps: number): void {
    this.#from = this.now;
    this.#to = (frame * 1000) / fps; // Not a sum, whose error would grow.
    this.#ticks = frame === 0 ? 1 : ticksPerFrame(fps);
    this.#tick = 1;
    this.#calls = 0;
  }
  /**
   * Runs the next thing that is due before the time of the frame, and says whether there was one. The promise jobs have to run after each.
   * If not, the clock has arrived.
   */
  before(): boolean {
    if (this.#runNext()) return true;
    let tickAt = Infinity;
    if (this.#waiting.size > 0) {
      // Those that nobody waited for are left out at once. At a very low rate there are billions of them.
      this.#tick = Math.max(this.#tick, Math.floor(((this.now - this.#from) / (this.#to - this.#from)) * this.#ticks));
      while (this.#tick < this.#ticks && this.#timeOf(this.#tick) < this.now) this.#tick++;
      if (this.#tick < this.#ticks) tickAt = this.#timeOf(this.#tick);
    }
    const first = this.#first();
    if (first !== null && first[1].due < this.#to && first[1].due <= tickAt) return this.#fire(first);
    if (tickAt === Infinity) {
      this.now = this.#to;
      this.#tick = this.#ticks;
      return false;
    }
    this.now = tickAt;
    this.#tick++;
    this.#animate();
    return true;
  }
  /** The same for what is due at the time of the frame, after it was rendered. The last animation frame is exactly here. */
  at(): boolean {
    if (this.#runNext()) return true;
    const first = this.#first();
    if (first !== null && first[1].due <= this.now) return this.#fire(first);
    if (this.#tick > this.#ticks) return false;
    this.#tick++;
    this.#animate();
    return true;
  }
  #timeOf = (tick: number): number => this.#from + ((this.#to - this.#from) * tick) / this.#ticks;
  /** For a frame that waits: runs the next timer early. It and the promise jobs after it see the clock of the wait. */
  early(): boolean {
    const first = this.#first();
    if (first === null || this.#calls > MOST_CALLS || first[1].due - (this.#wait?.began ?? this.now) > LONGEST_WAIT) return false;
    this.#wait ??= { began: this.now, now: this.now };
    return this.#fire(first);
  }
  /** Before React works, so that components see the time of the frame. */
  leaveWait(): void {
    if (this.#wait !== null) this.now = this.#wait.began;
  }
  /** What was started in the wait goes on in the video as if no time had passed. */
  endWait(): void {
    if (this.#wait === null) return;
    const { began, now } = this.#wait;
    this.now = began;
    this.#wait = null;
    for (const timer of this.#timers.values()) {
      if (timer.waits) timer.due -= now - began;
      timer.waits = false;
    }
  }
  /** Null as long as the frame can come to rest. */
  tooMuch(): Diagnostic | null {
    if (this.#calls <= MOST_CALLS) return null;
    return problem("neverContinued", "timers and animation frames", `more than ${MOST_CALLS} of them ran in one frame, and it did not come to rest`, "Check the code that starts a new timer in each timer.");
  }

  /** The one that is due first, and of those the one that was set first. */
  #first(): [number, Timer] | null {
    let first: [number, Timer] | null = null;
    for (const entry of this.#timers) if (first === null || entry[1].due < first[1].due) first = entry;
    return first;
  }
  #fire([id, timer]: [number, Timer]): true {
    this.#calls++;
    if (this.#wait !== null) this.now = this.#wait.now = Math.max(this.#wait.now, timer.due);
    else this.now = Math.max(this.now, Math.min(timer.due, this.#to));
    if (timer.every === null) this.#timers.delete(id);
    else {
      // At the end again, so that it does not come before others of the same time for ever.
      this.#timers.delete(id);
      this.#timers.set(id, timer);
      timer.waits = this.#wait !== null;
      timer.due += this.#atLeast(timer.every, timer.depth);
    }
    this.#hasRun(id, timer.every === null);
    this.#depth = timer.every === null ? timer.depth : timer.depth++;
    try {
      timer.run();
    } finally {
      this.#depth = 0;
    }
    return true;
  }
  /** Begins an animation frame with all that wait now. What they ask for comes in the next one. */
  #animate(): void {
    this.#running = this.#waiting;
    this.#waiting = new Map();
    this.#runNext();
  }
  /** One at a time, because in the HTML standard the promise jobs run after each. */
  #runNext(): boolean {
    for (const [id, run] of this.#running) {
      this.#running.delete(id);
      this.#hasRun(id, true);
      this.#calls++;
      run(this.now);
      return true;
    }
    return false;
  }
  /** Whether an animation frame has begun and is not over. A browser renders nothing before its end. */
  get isAnimating(): boolean {
    return this.#running.size > 0;
  }
}
