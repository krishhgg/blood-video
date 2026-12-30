// Time that follows the video: in frame n, n / fps seconds have passed. Only if the host asks for it, see "follows" in host.ts.
// Nothing here depends on the computer, so the same frames in the same order always give the same calls at the same times.
import { problem, type Diagnostic } from "./problem.ts";

type Callback = (...args: unknown[]) => void;
interface Timer {
  due: number;
  /** Null for one that runs once. */
  every: number | null;
  /** How many timers in a row have led to this one. */
  depth: number;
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
  #timers = new Map<number, Timer>();
  #waiting = new Map<number, (time: number) => void>();
  /** Those of the animation frame that is running. One of them can cancel a later one. */
  #running = new Map<number, (time: number) => void>();
  #last = 0;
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
    const wait = this.#atLeast(asked > 0 && asked < 2 ** 31 ? asked : 0, this.#depth);
    this.#timers.set(++this.#last, { due: this.now + wait, every: repeat ? wait : null, depth: this.#depth + 1, run: () => (run as Callback)(...args) });
    return this.#last;
  }
  stopTimer(id: unknown): void {
    this.#timers.delete(id as number);
  }
  requestFrame(run: unknown): number {
    if (typeof run !== "function") throw new TypeError("requestAnimationFrame() needs a function");
    this.#waiting.set(++this.#last, run as (time: number) => void);
    return this.#last;
  }
  cancelFrame(id: unknown): void {
    this.#waiting.delete(id as number);
    this.#running.delete(id as number);
  }
  #atLeast(wait: number, depth: number): number {
    return depth > DEEP ? Math.max(wait, LEAST_WAIT) : wait;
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
    const tickAt = this.#tick < this.#ticks ? this.#from + ((this.#to - this.#from) * this.#tick) / this.#ticks : Infinity;
    const first = this.#first();
    if (first !== null && first[1].due < this.#to && first[1].due <= tickAt) return this.#fire(first);
    if (tickAt === Infinity) {
      this.now = this.#to;
      return false;
    }
    this.now = tickAt;
    this.#tick++;
    this.#animate();
    return true;
  }
  /** The same for what is due at the time of the frame, after it was rendered. The last animation frame is exactly here. */
  at(): boolean {
    const first = this.#first();
    if (first !== null && first[1].due <= this.now) return this.#fire(first);
    if (this.#tick > this.#ticks) return false;
    this.#tick++;
    this.#animate();
    return true;
  }
  /** For a frame that waits, for example with delayRender(). That takes no time of the video, so the clock stays, and the timer runs early. */
  early(): boolean {
    const first = this.#first();
    return first !== null && first[1].due - this.now <= LONGEST_WAIT && this.#fire(first);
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
    this.now = Math.max(this.now, Math.min(timer.due, this.#to));
    if (timer.every === null) this.#timers.delete(id);
    else {
      // At the end again, so that it does not come before others of the same time for ever.
      this.#timers.delete(id);
      this.#timers.set(id, timer);
      timer.due += this.#atLeast(timer.every, timer.depth);
    }
    this.#depth = timer.every === null ? timer.depth : timer.depth++;
    try {
      timer.run();
    } finally {
      this.#depth = 0;
    }
    return true;
  }
  /** All that wait now. What they ask for comes in the next one. */
  #animate(): void {
    this.#running = this.#waiting;
    this.#waiting = new Map();
    let failed: { error: unknown } | null = null;
    // A Map leaves out what is deleted before its turn.
    for (const run of this.#running.values()) {
      this.#calls++;
      try {
        run(this.now);
      } catch (error) {
        failed ??= { error }; // The others still run, as in a browser.
      }
    }
    if (failed) throw failed.error;
  }
}
