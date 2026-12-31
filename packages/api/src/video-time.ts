// Time that follows the video: in frame n, n / fps seconds have passed. Only if the host asks for it, see timeFollowsVideo in host.ts.
// Nothing here depends on the computer, so the same frames in the same order always give the same calls at the same times.
import { problem, type Diagnostic } from "./problem.ts";

type Callback = (...args: unknown[]) => void;
/** A timer or an animation frame that a listener has started. */
export interface PutOff {
  readonly id: number;
  readonly by: object;
  /** Null for an animation frame. */
  readonly wait: number | null;
  readonly at: number;
  /** When the listener first put this off: one in place of another that did not run keeps the moment of that. */
  since: number;
  /** What its work did that cannot be checked, or null. */
  wrong: string | null;
}
/** What a listener did, or its work. `wrong` is the first thing that cannot be checked, `never` the wait of a timer that never gets its turn. */
export interface Call {
  started: PutOff[];
  stopped: PutOff[];
  wrong: string | null;
  never: number | null;
  /** It waits for another time than after the last call. */
  isOther: boolean;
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
  /** What listeners have started, as long as it waits. */
  #putOff = new Map<number, PutOff>();
  /** The listener or its work, while it is called. */
  #call: (Call & { by: object }) | null = null;
  /** What of it has run, for takeRun(). */
  #ran: PutOff[] = [];
  /** Stopped by somebody else, such as an effect that is cleaned up. */
  #lost: { one: PutOff; at: number }[] = [];
  /** Numbers in this frame, and those that have taken their place. */
  #restarted = new Map<unknown, number>();
  /** What each listener has put off last. */
  #lastOf = new WeakMap<object, PutOff>();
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
    if (repeat) this.isUnsure("starts an interval");
    return this.#last;
  }
  stopTimer(id: unknown): void {
    if (this.#timers.delete(id as number)) this.#noteStop(id as number);
  }
  requestFrame(run: unknown): number {
    if (typeof run !== "function") throw new TypeError("requestAnimationFrame() needs a function");
    this.#waiting.set(++this.#last, run as (time: number) => void);
    this.#note(null);
    return this.#last;
  }
  cancelFrame(id: unknown): void {
    const [waited, ran] = [this.#waiting.delete(id as number), this.#running.delete(id as number)];
    if (waited || ran) this.#noteStop(id as number);
  }
  #atLeast(wait: number, depth: number): number {
    return depth > DEEP ? Math.max(wait, LEAST_WAIT) : wait;
  }

  /**
   * Whether `before` is the number of something that a listener has put off, and `now` that of the same in its place, after another call. So a
   * listener that only puts off its work, again and again, does the same each time.
   */
  isRestarted = (before: unknown, now: unknown): boolean => now !== undefined && this.#restarted.get(before) === now;

  #note(wait: number | null): void {
    if (this.#call === null) return;
    const one = { id: this.#last, by: this.#call.by, wait, at: this.now, since: this.now, wrong: null };
    this.#call.started.push(one);
    this.#putOff.set(one.id, one);
  }
  #noteStop(id: number): void {
    const one = this.#putOff.get(id);
    this.#putOff.delete(id);
    if (one !== undefined) this.#call === null ? this.#lost.push({ one, at: this.now }) : this.#call.stopped.push(one);
    if (one?.by !== this.#call?.by) this.isUnsure("stops a timer or an animation frame of something else");
  }
  /** Something that a listener may only do if it puts off nothing. */
  isUnsure(what: string): void {
    if (this.#call !== null) this.#call.wrong ??= what;
  }
  #calling(by: object, run: () => void): Call {
    const call = (this.#call = { by, started: [], stopped: [], wrong: null, never: null, isOther: false } as Call & { by: object });
    try {
      run();
    } finally {
      this.#call = null;
    }
    return call;
  }
  /**
   * Calls a listener. What it does now can be compared at once. What it puts off cannot, so that has one simple form: one timer or animation
   * frame in each call, in place of the last one or next to it.
   */
  listen(by: object, run: () => void): Call {
    const call = this.#look(by, run);
    return call.started.length > 0 ? call : { ...call, wrong: null };
  }
  #look(by: object, run: () => void): Call {
    const call = this.#calling(by, run);
    const [next, more] = call.started;
    if (next === undefined) return call;
    if (more !== undefined) call.wrong ??= "starts more than one timer or animation frame";
    const last = this.#lastOf.get(by);
    this.#lastOf.set(by, next);
    if (last !== undefined && last.wait === next.wait) this.#restarted.set(last.id, next.id);
    else call.isOther = last !== undefined;
    for (const one of [...call.stopped, ...this.#lost.filter(({ at }) => at === this.now).map(({ one }) => one)]) {
      if (one.wait === next.wait) next.since = Math.min(next.since, one.since);
      else if (one.by === by && one.at === this.now) call.wrong ??= "waits for another time in each call";
      if (one.wait === next.wait && one.at === this.now) this.#restarted.set(one.id, next.id);
    }
    if (next.wait !== null && this.now > next.since && this.now - next.since >= next.wait) call.never = next.wait;
    next.wrong = call.wrong;
    return call;
  }
  /** Of what listeners have put off, all that the next step runs: before() if `isBetween`, or else at(). */
  putOffNext(isBetween: boolean): PutOff[] {
    const next = isBetween ? this.#nextBefore() : this.#nextAt();
    const ids = next === null ? [] : next === "frame" ? [...this.#waiting.keys()] : [next[0]];
    return ids.flatMap((id) => this.#putOff.get(id) ?? []);
  }
  /** Of what listeners have put off, the next one that has run. */
  takeRun = (): PutOff | undefined => this.#ran.shift();
  /** Calls the listener again after its work has run. What it puts off now is to run at once, with runNow(). */
  again(ran: PutOff, run: () => void): Call {
    const call = this.#look(ran.by, run);
    const [next] = call.started;
    if (call.stopped.length > 0) call.wrong ??= "stops work of another call";
    if (next !== undefined && next.wait !== ran.wait) call.wrong ??= "waits for another time in each call";
    if (next !== undefined) this.#restarted.set(ran.id, next.id);
    return call;
  }
  runNow({ id }: PutOff): void {
    const [timer, frame] = [this.#timers.get(id), this.#waiting.get(id)];
    this.#timers.delete(id);
    this.#waiting.delete(id);
    this.#putOff.delete(id);
    this.#calls++;
    if (timer !== undefined) timer.run();
    else frame?.(this.now);
  }
  /** Runs a timer or an animation frame. If a listener has put it off, its work may not put off anything either. */
  #run(id: number, run: () => void): void {
    const one = this.#putOff.get(id);
    if (one === undefined) return run();
    if (!this.#timers.has(id)) this.#putOff.delete(id); // An interval stays.
    const { wrong, started, stopped } = this.#calling(one.by, run);
    one.wrong ??= started.length > 0 ? "starts another timer or animation frame in that work" : (wrong ?? (stopped.length > 0 ? "stops work of another call" : null));
    for (const next of started) next.wrong = one.wrong;
    this.#ran.push(one);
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
    this.#lost = [];
    this.#restarted.clear();
  }
  /**
   * Runs the next thing that is due before the time of the frame, and says whether there was one. The promise jobs have to run after each.
   * If not, the clock has arrived.
   */
  before(): boolean {
    if (this.#runNext()) return true;
    const next = this.#nextBefore();
    if (next === null) {
      this.now = this.#to;
      this.#tick = this.#ticks;
      return false;
    }
    if (next !== "frame") return this.#fire(next);
    this.now = this.#timeOf(this.#tick);
    this.#tick++;
    this.#animate();
    return true;
  }
  /** A timer, or the next animation frame. */
  #nextBefore(): [number, Timer] | "frame" | null {
    let tickAt = Infinity;
    if (this.#waiting.size > 0) {
      // Those that nobody waited for are left out at once. At a very low rate there are billions of them.
      this.#tick = Math.max(this.#tick, Math.floor(((this.now - this.#from) / (this.#to - this.#from)) * this.#ticks));
      while (this.#tick < this.#ticks && this.#timeOf(this.#tick) < this.now) this.#tick++;
      if (this.#tick < this.#ticks) tickAt = this.#timeOf(this.#tick);
    }
    const first = this.#first();
    if (first !== null && first[1].due < this.#to && first[1].due <= tickAt) return first;
    return tickAt === Infinity ? null : "frame";
  }
  /** The same for what is due at the time of the frame, after it was rendered. The last animation frame is exactly here. */
  at(): boolean {
    if (this.#runNext()) return true;
    const next = this.#nextAt();
    if (next === null) return false;
    if (next !== "frame") return this.#fire(next);
    this.#tick++;
    this.#animate();
    return true;
  }
  #nextAt(): [number, Timer] | "frame" | null {
    const first = this.#first();
    if (first !== null && first[1].due <= this.now) return first;
    return this.#tick > this.#ticks ? null : "frame";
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
    this.#depth = timer.every === null ? timer.depth : timer.depth++;
    try {
      this.#run(id, timer.run);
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
      this.#calls++;
      this.#run(id, () => run(this.now));
      return true;
    }
    return false;
  }
  /** Whether an animation frame has begun and is not over. A browser renders nothing before its end. */
  get isAnimating(): boolean {
    return this.#running.size > 0;
  }
}
