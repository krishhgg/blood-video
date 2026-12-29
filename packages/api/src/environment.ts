// What a plain JavaScript engine lacks. setup.ts puts it in place before React loads.
import { utcDates } from "./dates.ts";
import { type Diagnostic, errorText, problem, refuse, takeNoted } from "./problem.ts";

const globals = globalThis as unknown as Record<string, unknown>;

/** True once React and the project have loaded and frames are being evaluated. */
let evaluating = false;
let loadProblems: Diagnostic[] = [];
/** From while the project loaded. They hold for every frame. */
export const problemsWhileLoading = (): readonly Diagnostic[] => loadProblems;
/** Each problem once, however often it happened. */
function keep(found: readonly Diagnostic[]): void {
  const known = new Set(loadProblems.map((one) => JSON.stringify(one)));
  loadProblems = [...loadProblems, ...found.filter((one) => known.size < known.add(JSON.stringify(one)).size)];
}

// ---- Timers. There is no real time: a timer fires when nothing else is left to do and the frame is still waiting.
// None outlives its frame, because it would then change a later one.

type Callback = (...args: unknown[]) => void;
interface Timer {
  due: number;
  every: number | null;
  run: () => void;
}
const timers = new Map<number, Timer>();
let lastTimer = 0;
let now = 0;
/** When the frame, or loading, began. */
let began = 0;
let fired = 0;
/** In virtual milliseconds. The documented time limit of delayRender() is the same. */
const LONGEST_WAIT = 30_000;
/** pkg/js gives up after 10,000 turns at one moment, and a timer that changes state takes two turns there. */
const MOST_TIMERS = 2000;

const milliseconds = (value: unknown) => {
  const delay = Number(value);
  return delay > 0 && delay < 2147483648 ? delay : 0;
};
function startTimer(repeat: boolean) {
  return (run: Callback, delay?: unknown, ...args: unknown[]): number => {
    if (typeof run !== "function") throw new TypeError("A timer needs a function");
    const wait = milliseconds(delay);
    timers.set(++lastTimer, { due: now + wait, every: repeat ? Math.max(wait, 1) : null, run: () => run(...args) });
    return lastTimer;
  };
}
const stopTimer = (id?: unknown) => void timers.delete(id as number);

/** Fires the timer that is due first. Returns false if there is none, or if this has gone on for too long. */
export function fireNextTimer(): boolean {
  let first: [number, Timer] | undefined;
  for (const entry of timers) if (!first || entry[1].due < first[1].due) first = entry;
  if (!first || first[1].due - began > LONGEST_WAIT || fired === MOST_TIMERS) return false;
  fired++;
  const [id, timer] = first;
  now = Math.max(now, timer.due);
  if (timer.every === null) timers.delete(id);
  else timer.due = now + timer.every;
  try {
    timer.run();
  } catch (error) {
    timers.delete(id); // Or an interval would fail again and again.
    throw error;
  }
  return true;
}
/** Returns what to say about the timers that are dropped. */
export function dropTimers(): Diagnostic[] {
  const names = new Set([...timers.values()].map(({ every }) => (every === null ? "setTimeout()" : "setInterval()")));
  timers.clear();
  began = now;
  fired = 0;
  return [...names].map((name) => problem("timerLeft", name, "it was still running when everything else was done, so it was stopped", "Use useCurrentFrame() to animate, or delayRender() to wait for the timer.", null, "warning"));
}

/** What the project has noted while it loaded holds for every frame, even if it caught the error. */
export const keepNoted = (): void => keep(takeNoted());
/** For timers that the project set while it loaded. Returns false if there is none left, or if a font has to be settled first. */
export function fireLoadTimer(): boolean {
  if (evaluating) return false;
  keepNoted();
  // As in a frame, fonts take no time. So a timer that is a time limit for a font does not fire before it.
  if (pendingFonts().length > 0) return false;
  try {
    return fireNextTimer();
  } catch (error) {
    // The project is not as it should be, so this holds for every frame.
    const noted = takeNoted();
    keep(noted.length > 0 ? noted : [problem("componentFailed", "a timer of the project", `it threw an error while the project loaded: ${errorText(error)}`, "")]);
    return true;
  }
}
export function beginEvaluating(): void {
  if (evaluating) return;
  keepNoted();
  keep(dropTimers());
  evaluating = true;
}

// React's scheduler takes these when it loads and keeps them. Its work is always done before a frame is complete.
let reactWork = new Map<number, () => void>();
let lastWork = 0;
export function planReactWork(run: () => void): number {
  reactWork.set(++lastWork, run);
  return lastWork;
}
export const cancelReactWork = (id: number): void => void reactWork.delete(id);
export function doReactWork(): boolean {
  const work = reactWork;
  reactWork = new Map();
  for (const run of work.values()) run();
  return work.size > 0;
}

/** Called after React has loaded. From here on, timers and clocks belong to the project. */
export function handOverToProject(): void {
  Object.assign(globals, { setTimeout: startTimer(false), clearTimeout: stopTimer, setInterval: startTimer(true), clearInterval: stopTimer });
  globals["performance"] = { now: () => clock("performance.now()", 0) };
}

// ---- Values that would differ from run to run.

const FROM_FRAME = "Calculate the value from useCurrentFrame(), or pass it in as a prop.";

/** While a frame is evaluated this is an error. While the project loads the answer is the same in every run, so a warning is enough. */
function clock<T>(feature: string, whileLoading: T): T {
  if (evaluating) refuse("notRepeatable", feature, "the time differs between runs, so this frame cannot be repeated", FROM_FRAME);
  warnWhileLoading(feature, "while the project loads, the clock stands still at 1970-01-01T00:00:00Z", "Pass the time in as a prop if the video shows it.");
  return whileLoading;
}
function warnWhileLoading(feature: string, message: string, fix: string) {
  if (!loadProblems.some((known) => known.feature === feature)) loadProblems = [...loadProblems, { ...problem("notRepeatable", feature, message, fix), severity: "warning" }];
}

let randomState = 1;
function random(feature: string): number {
  if (evaluating) refuse("notRepeatable", feature, "the value differs between runs, so this frame cannot be repeated", FROM_FRAME);
  warnWhileLoading(feature, "while the project loads, it gives the same series of numbers in every run", "Write the numbers into the project if you want to choose them.");
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState / 4294967296;
}
const randomBytes = (feature: string, count: number) => Uint8Array.from({ length: count }, () => Math.floor(random(feature) * 256));
const randomSource = {
  getRandomValues<T extends ArrayBufferView>(into: T): T {
    if (!ArrayBuffer.isView(into)) throw new TypeError("crypto.getRandomValues() needs a typed array");
    new Uint8Array(into.buffer, into.byteOffset, into.byteLength).set(randomBytes("crypto.getRandomValues()", into.byteLength));
    return into;
  },
  randomUUID(): string {
    const bytes = randomBytes("crypto.randomUUID()", 16);
    // RFC 9562, section 5.4: version 4 and variant 10.
    bytes[6] = (bytes[6]! & 15) | 64;
    bytes[8] = (bytes[8]! & 63) | 128;
    return Array.from(bytes, (byte, at) => ([4, 6, 8, 10].includes(at) ? "-" : "") + byte.toString(16).padStart(2, "0")).join("");
  },
};

// ---- Texts that depend on the language settings of the computer, or on whether the engine knows any languages.

const NO_LOCALE = "text for a language is not supported yet, because it differs between computers";
function refuseLocales(): void {
  const refused: [prototype: object, type: string, names: string[], fix: string][] = [
    [Number.prototype, "Number", ["toLocaleString"], "Write the number with toFixed(), and add the separators yourself."],
    [BigInt.prototype, "BigInt", ["toLocaleString"], "Write the number with toString(), and add the separators yourself."],
    [Date.prototype, "Date", ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"], "Build the text from getFullYear(), getMonth() and so on."],
    [String.prototype, "String", ["localeCompare"], "Compare with < and >."],
    [String.prototype, "String", ["toLocaleLowerCase", "toLocaleUpperCase"], "Use toLowerCase() or toUpperCase()."],
  ];
  for (const [prototype, type, names, fix] of refused) {
    for (const name of names) {
      const value = () => refuse("browserGlobal", `${type}.${name}()`, NO_LOCALE, fix);
      Object.defineProperty(prototype, name, { value, writable: true, configurable: true });
    }
  }
}

// ---- Fonts. The engine loads the file and says whether it worked.

export interface FontRequest {
  id: number;
  family: string;
  /** URL of the font file, as in the bundle's asset list. */
  url: string;
  weight: string;
  style: string;
  stretch: string;
  unicodeRange: string;
}
interface FontJob extends FontRequest {
  settled: boolean;
  settle: (error: string | null) => void;
}
const jobs = new Map<number, FontJob>();
const requestOf = ({ settled: _, settle: __, ...request }: FontJob): FontRequest => request;
export const pendingFonts = (): FontRequest[] => [...jobs.values()].filter((job) => !job.settled).map(requestOf);
/** The outcome of one request: null when the font is ready to draw. */
export function settleFont(id: number, error: string | null): void {
  const job = jobs.get(id);
  if (!job || job.settled) throw new Error(`There is no open font request ${id}`);
  job.settled = true;
  job.settle(error);
}

/** The text would be drawn in another font, so these count for every frame. */
const fontProblems: Diagnostic[] = [];
export const failedFonts = (): readonly Diagnostic[] => fontProblems;

class FontFace {
  readonly family: string;
  readonly weight: string;
  readonly style: string;
  readonly stretch: string;
  readonly unicodeRange: string;
  status: "unloaded" | "loading" | "loaded" | "error" = "unloaded";
  readonly loaded: Promise<FontFace>;
  readonly #url: string;
  #finish!: (error: string | null) => void;
  request: FontRequest | null = null;

  constructor(family: string, source: unknown, { weight = "normal", style = "normal", stretch = "normal", unicodeRange = "U+0-10FFFF" }: Record<string, string> = {}) {
    this.family = String(family).replace(/^(["'])(.*)\1$/, "$2");
    [this.weight, this.style, this.stretch, this.unicodeRange] = [String(weight), String(style), String(stretch), String(unicodeRange)];
    const url = typeof source === "string" ? /^\s*url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)(\s*format\([^)]*\))?\s*$/.exec(source) : null;
    if (!url) refuse("fontSource", `FontFace ${this.family}`, "only a font from one url() is supported", "Put the font file in public/ and use url() with staticFile().");
    this.#url = url[1] ?? url[2] ?? url[3] ?? "";
    this.loaded = new Promise((resolve, reject) => {
      this.#finish = (error) => {
        this.status = error === null ? "loaded" : "error";
        if (error === null) return resolve(this);
        fontProblems.push(problem("fontFailed", `font ${this.family}`, error, "Check that the file is in public/ and is a TrueType font."));
        reject(new Error(`${this.family}: ${error}`));
      };
    });
    this.loaded.catch(() => {}); // It has been reported, whether or not the project looks at it.
  }
  load(): Promise<FontFace> {
    if (this.status === "unloaded") {
      this.status = "loading";
      const { family, weight, style, stretch, unicodeRange } = this;
      const id = jobs.size + 1;
      this.request = { id, family, url: this.#url, weight, style, stretch, unicodeRange };
      jobs.set(id, { ...this.request, settled: false, settle: this.#finish });
    }
    return this.loaded;
  }
}

const faces = new Set<FontFace>();
/** Fonts that text may use, in the order in which the project added them. */
export const addedFonts = (): FontRequest[] => [...faces].filter((face) => face.status === "loaded").map((face) => face.request!);

const fontSet = {
  // A browser loads an added font when text first uses it. We cannot know that here, so it is loaded at once.
  add(face: FontFace) {
    faces.add(face);
    void face.load();
    return fontSet;
  },
  delete: (face: FontFace) => faces.delete(face),
  has: (face: FontFace) => faces.has(face),
  get ready() {
    return Promise.allSettled([...faces].map((face) => face.loaded)).then(() => fontSet);
  },
};

/** An object whose missing parts are reported instead of being undefined. */
function only(name: string, known: object, message: string, fix: string): object {
  const report = (part: string | symbol) => refuse("browserGlobal", `${name}.${String(part)}`, message, fix);
  return new Proxy(known, {
    get: (target, part) => (part in target || typeof part === "symbol" ? (Reflect.get(target, part) as unknown) : report(part)),
    set: (_, part) => report(part),
  });
}

let hostTimer: ((run: () => void, delay: number) => unknown) | null = null;
/** For a host that runs promise jobs first and timers after them. */
export function afterHostJobs(run: () => void): void {
  if (hostTimer === null) throw new Error("A host with bloodVideo.connect() must have setTimeout().");
  hostTimer(run, 0);
}

/** Fills in what the engine does not have, and replaces the clocks. */
export function installEnvironment(): void {
  const NO_BROWSER = "there is no browser page";
  const missing: Record<string, unknown> = {
    process: { env: {} },
    queueMicrotask: (run: () => void) => void Promise.resolve().then(run),
    console: Object.fromEntries(["log", "info", "debug", "warn", "error", "trace"].map((name) => [name, () => {}])),
    FontFace,
    document: only("document", { fonts: only("document.fonts", fontSet, "this part of the font list is not supported", "Use FontFace and document.fonts.add().") }, NO_BROWSER, "Return the elements from the component instead."),
  };
  for (const [name, value] of Object.entries(missing)) if (!(name in globals)) globals[name] = value;

  if (typeof globals["setTimeout"] === "function") hostTimer = globals["setTimeout"] as typeof hostTimer;
  globals["setTimeout"] = planReactWork;
  globals["clearTimeout"] = cancelReactWork;
  globals["performance"] = { now: () => 0 };

  Math.random = () => random("Math.random()");
  globals["Date"] = utcDates((feature) => clock(feature, 0));
  refuseLocales();
  // Defined, because an engine may have them as getters.
  const fixed = {
    crypto: only("crypto", randomSource, "this part of crypto is not supported", "Calculate the value before the render, and pass it in as a prop."),
    Intl: only("Intl", {}, NO_LOCALE, "Build the text yourself, or pass it in as a prop."),
  };
  for (const [name, value] of Object.entries(fixed)) Object.defineProperty(globals, name, { value, writable: true, configurable: true });
  // It has a clock and time zones of its own, and not every engine has it.
  delete globals["Temporal"];
}
