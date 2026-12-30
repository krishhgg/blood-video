// What a plain JavaScript engine lacks. setup.ts puts it in place before React loads.
import { isMissingPart, loadProblem, missingBrowserPart } from "./browser.ts";
import { callingPackage, takePackageLines } from "./caller.ts";
import { utcDates } from "./dates.ts";
import { checkLanguage, compareNames, dateRules, englishDate, numberRules, numberText, sortRules } from "./english.ts";
import { graphemes } from "./graphemes.ts";
import { getCanonicalLocales, structuredClone } from "./language.ts";
import { takeUndefinedNames } from "./host.ts";
import { LISTENER_FIX, observerFor, quietListeners } from "./listeners.ts";
import { addNew, CODES, type Diagnostic, errorText, note, problem, refusalOf, refuse, takeNoted } from "./problem.ts";
import { listKey } from "./text.ts";

const globals = globalThis as unknown as Record<string, unknown>;

/** True once React and the project have loaded and frames are being evaluated. */
let evaluating = false;
export const isEvaluating = (): boolean => evaluating;
let loadProblems: Diagnostic[] = [];
/** From while the project loaded, and about what packages have asked for since then. They hold for every later frame. */
export const problemsWhileLoading = (): readonly Diagnostic[] => loadProblems;
/**
 * For what a module does while it is evaluated, which can be in a frame too, but only once. Each problem is there once.
 * Without iterators, which the project could use to put in problems of its own.
 */
export function keep(found: readonly Diagnostic[]): void {
  const all: Diagnostic[] = [];
  for (let i = 0; i < loadProblems.length; i++) addNew(all, loadProblems[i]!);
  for (let i = 0; i < found.length; i++) addNew(all, found[i]!);
  loadProblems = all;
}

// ---- What a frame changes in the state that loading has left. It is undone before another frame can see it.

const changes: (() => void)[] = [];
let undoing = false;
/** Records how to undo a change. While the project loads there is nothing to undo. */
export function undoAfterFrame(undo: () => void, what = "something"): void {
  if (undoing) refuse("browserGlobal", `a change to ${what} while a frame is undone`, "it would never be undone itself", "Remove the Proxy that makes it.");
  if (evaluating) changes.push(undo);
}
/** For what a tree would keep from this frame, so that a later one would differ from the same frame rendered alone. */
export const startNextFrameFresh = (): void => undoAfterFrame(() => {});
export const hasChanges = (): boolean => changes.length > 0;
export function undoChanges(): void {
  takeNoted(); // The frame is over, so what a clean-up function did changes nothing.
  undoing = true;
  try {
    // One that throws stays, so it throws again before each later frame.
    for (; changes.length > 0; changes.pop()) changes.at(-1)!();
  } finally {
    undoing = false;
  }
  // Only a Proxy of the project can run code of the project here. It may have caught the error.
  const [late] = takeNoted();
  if (late) throw new Error(`Undoing what a frame did ran code of the project that is not allowed: ${late.feature}. Load the bundle again.`);
  askedNow.clear();
  frameTime = 0;
}

/** They all arrive here as the same request. */
const FREEZING = "Object.freeze(), Object.seal() or Object.preventExtensions()";
/** From an object, and from the protected one itself, to the protected one. */
const protectedOnes = new WeakMap<object, object>();
/** An object that a frame may write to, but only for itself. What could not be undone is refused. */
export function untilFrameEnds(name: string, target: object): object {
  const known = protectedOnes.get(target);
  if (known) return known;
  const refuseToStay = (what: string) => refuse("browserGlobal", `${what} on ${name}`, "a frame cannot make a change here that stays, because later frames would see it", "Do it at the top of a module, or keep the value in the component.");
  const undoLater = (part: string | symbol, before: PropertyDescriptor | undefined) =>
    undoAfterFrame(() => {
      // Staying silent here would let later frames see the change.
      if (!(before ? Reflect.defineProperty(target, part, before) : Reflect.deleteProperty(target, part))) throw new Error(`What a frame did to ${name}.${String(part)} cannot be undone. Load the bundle again.`);
    }, `${name}.${String(part)}`);
  const made = new Proxy(target, {
    // Also called for "=".
    defineProperty(_, part, property) {
      const before = Reflect.getOwnPropertyDescriptor(target, part);
      const isEnv = name === "process" && part === "env";
      if (isEnv && "value" in property) refuseToReplace("process.env", before?.value, property.value);
      // One that was fixed while the project loaded may still get another value, but not become read-only.
      const canUndo = property.configurable ?? before?.configurable ?? false ? true : before?.configurable === false && property.writable !== false;
      if (evaluating && !canUndo) refuseToStay("Object.defineProperty() without configurable: true");
      undoLater(part, before);
      return Reflect.defineProperty(target, part, isEnv && isObject(property.value) ? { ...property, value: untilFrameEnds("process.env", property.value) } : property);
    },
    deleteProperty(_, part) {
      undoLater(part, Reflect.getOwnPropertyDescriptor(target, part));
      return Reflect.deleteProperty(target, part);
    },
    setPrototypeOf: (_, prototype) => (evaluating ? refuseToStay("Object.setPrototypeOf()") : Reflect.setPrototypeOf(target, prototype)),
    preventExtensions: () => (evaluating ? refuseToStay(FREEZING) : Reflect.preventExtensions(target)),
  });
  protectedOnes.set(target, made).set(made, made);
  return made;
}
const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;
/** Many packages write process.env = process.env || {}, which changes nothing. */
function refuseToReplace(name: string, now: unknown, next: unknown): void {
  if (evaluating && next !== now) refuse("browserGlobal", `${name} =`, "a frame cannot put another object here", "Set single values, such as process.env.NAME, or do it at the top of a module.");
}

// ---- Timers. There is no real time: a timer fires when nothing else is left to do and the frame is still waiting.
// None outlives its frame, because it would then change a later one.

type Callback = (...args: unknown[]) => void;
interface Timer {
  due: number;
  every: number | null;
  /** Set to fire at once, and only once. */
  isShort: boolean;
  /** The npm package that has set it, or null for the project. */
  by: string | null;
  run: () => void;
}
const timers = new Map<number, Timer>();
let lastTimer = 0;
let now = 0;
/** Since the frame, or loading, began. Both ways to fire a timer count here, and stop at MOST_TIMERS. */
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
    timers.set(++lastTimer, { due: now + wait, every: repeat ? Math.max(wait, 1) : null, isShort: !repeat && wait < 1, by: evaluating ? callingPackage() : null, run: () => run(...args) });
    startNextFrameFresh(); // It is gone by then, but what it did or would have done is not.
    return lastTimer;
  };
}
const stopTimer = (id?: unknown) => void timers.delete(id as number);

/** Fires the timer that is due first. Returns false if there is none, or if this has gone on for too long. */
export function fireNextTimer(): boolean {
  let first: [number, Timer] | undefined;
  for (const entry of timers) if (!first || entry[1].due < first[1].due) first = entry;
  if (!first || first[1].due > LONGEST_WAIT || fired >= MOST_TIMERS) return false;
  fire(...first);
  return true;
}
function fire(id: number, timer: Timer): void {
  fired++;
  now = Math.max(now, timer.due);
  if (timer.every === null) timers.delete(id);
  else timer.due = now + timer.every;
  try {
    timer.run();
  } catch (error) {
    timers.delete(id); // Or an interval would fail again and again.
    throw error;
  }
}
/** The short timers of this round, and the place of the next one that has not had its turn. */
let round: [number, Timer][] = [];
let nextInRound = 0;
let rounds = 0;
/**
 * Remotion 4.0.550 always showed what a chain of five setTimeout(run, 0) did, each set by the one before: in 96 of 96 frames on Linux x64 and
 * 48 of 48 on macOS, with one tab and the same again with four. Nobody has recorded a longer one, so what is left then is reported.
 */
const MOST_ROUNDS = 5;
export function frameStillWaits(): void {
  round = [];
  nextInRound = 0;
  rounds = 0;
}
/** For a frame that waits for nothing any more. Returns false if no short timer is left, after the last round, or if this has gone on for too long. */
export function fireShortTimer(): boolean {
  while (fired < MOST_TIMERS) {
    while (nextInRound < round.length) {
      const next = round[nextInRound++]!;
      if (!timers.has(next[0])) continue; // Stopped by one before it.
      fire(...next);
      return true;
    }
    if (rounds === MOST_ROUNDS) return false;
    round = [...timers].filter(([, { isShort }]) => isShort);
    nextInRound = 0;
    if (round.length === 0) return false;
    rounds++;
  }
  return false;
}
/**
 * Returns what to say about the timers that are dropped. In Remotion they fire at some time while the video is made, so the picture there
 * may show what they do. A project can change its own code. In lodash and gsap it was a clean-up or a time limit, and the picture was right
 * without it.
 */
export function dropTimers(): Diagnostic[] {
  const left: Diagnostic[] = [];
  for (const { every, by } of timers.values()) {
    const name = `${every === null ? "setTimeout()" : "setInterval()"}${by === null ? "" : ` in ${by}`}`;
    const isOwn = by === null && evaluating;
    const what = "it had not fired when everything else was done, so it was stopped. It goes by real time and not by the frame";
    addNew(left, isOwn ? problem("timerLeft", name, what, TIMER_FIX) : problem("timerLeft", name, `${what}, so the picture may differ`, "Compare the picture. If it is wrong, look for an option of the package that works without a timer.", null, "warning"));
  }
  timers.clear();
  frameStillWaits();
  now = 0;
  fired = 0;
  return left;
}
const TIMER_FIX = "To show something later, compare the frame: frame >= 30 is true from second 1 on at 30 fps, with frame from useCurrentFrame(). To wait for data, call delayRender() first and continueRender() at the end. Stop a time limit with clearTimeout() once it is not needed.";

/** For something that stays wrong for as long as the bundle is loaded. */
export const keepForAllFrames = (found: Diagnostic): void => keep([found]);
/** What the project has noted while it loaded holds for every frame, even if it caught the error. */
export const keepNoted = (): void => keep(takeNoted());
/**
 * For a host whose load has failed with this error. `explained`: refusal() made it, or it comes from a missing
 * part of the browser. Then it is the last one of the diagnostics, and says who has called what threw it.
 * Project code has run and may have changed Array.prototype, so nothing here goes through an iterator or a setter.
 */
export function explainFailedLoad(error: unknown): { diagnostics: readonly Diagnostic[]; explained: boolean } {
  const noted = takeNoted();
  takePackageLines(); // No promise job has run if the script itself has thrown.
  const refused = refusalOf(error);
  const stopped = loadProblem(error);
  // First here, so that the same problem from before is left out.
  const all: Diagnostic[] = [];
  if (refused !== null) addNew(all, refused);
  for (let i = 0; i < loadProblems.length; i++) addNew(all, loadProblems[i]!);
  for (let i = 0; i < noted.length; i++) addNew(all, noted[i]!);
  const diagnostics: Diagnostic[] = [];
  for (let i = refused === null ? 0 : 1; i < all.length; i++) addNew(diagnostics, all[i]!);
  if (stopped !== null) addNew(diagnostics, stopped);
  return { diagnostics, explained: stopped !== null };
}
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
    // What has thrown a refusal has recorded why.
    keep(noted.length > 0 || refusalOf(error) !== null ? noted : [missingBrowserPart(error) ?? problem("componentFailed", "a timer of the project", `it threw an error while the project loaded: ${errorText(error)}`, "")]);
    return true;
  }
}
export function beginEvaluating(): void {
  if (evaluating) return;
  keepNoted();
  keep(dropTimers());
  takePackageLines(); // If the host has not run the promise jobs yet.
  reportCaughtNames(loadProblems);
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
  globals["performance"] = { now: () => clock("performance.now()") };
}

// ---- Values that would differ from run to run.

const TIME_FROM_FRAME = "Calculate the time from the frame: frame / fps is the time in seconds, with frame from useCurrentFrame() and fps from useVideoConfig(). Pass a real date in as a prop.";
/** What to write instead. The name of a call that is not here gets the first one. */
const RANDOM_FROM_SEED = {
  "Math.random()": 'Use random("a name") from remotion, which gives the same number in every render, or pass the value in as a prop.',
  "random(null)": 'Give it a seed, such as random("a name"). Then it gives the same number in every render.',
  "crypto.randomUUID()": "Write a fixed text, or use useId() from react if an element needs an id.",
} as Record<string, string>;

/** Packages that move things by the clock on their own. With us they have no correct use of it, so for them it stays an error. */
const MOVES_BY_CLOCK = ["motion", "framer-motion", "motion-dom"];

/** In milliseconds. */
let frameTime = 0;
export const setFrameTime = (time: number): void => void (frameTime = time);

export interface Size {
  width: number;
  height: number;
}
let size: Size | null = null;
/** Null until the composition is known. */
export const setPageSize = (next: Size | null): void => void (size = next);
/** Recorded in Remotion 4.0.550: the page is as large as the composition, also with a scale. */
export const pageSize = (feature: string): Size =>
  size ?? refuse("browserGlobal", feature, "the page is as large as the composition, and it is not known yet which one is rendered", "Ask for it inside the component of the composition, or use width and height from useVideoConfig() there.");

/** What packages have asked for. */
const asked = new Set<string>();
let answered = false;
/**
 * The warning stays for all later frames, because a package may ask only once and remember that it did. An animation library starts
 * its clock once, and from then on an animation that runs by itself stands still without asking again.
 */
function answerPackage(what: string, message: string, fix: string): void {
  if (!asked.has(what)) keep([problem("notRepeatable", what, message, fix, null, "warning")]);
  asked.add(what);
  if (answered) return;
  answered = true;
  // A component may keep the answer, and a later frame must get the same random numbers as if it were rendered alone.
  const before = randomState;
  undoAfterFrame(() => {
    randomState = before;
    answered = false;
  });
}
const ITS_TIME = "Pass a date in as a prop. Set the time of an animation from useCurrentFrame(), for example with seek().";

/**
 * While a frame is evaluated this is an error in the project, which can calculate with the frame instead. A package cannot, so it gets the
 * time of the frame. While the project loads the answer is the same in every run, so a warning is enough.
 */
function clock(feature: string): number {
  if (!evaluating) {
    warnWhileLoading(feature, "while the project loads, the clock stands still at 1970-01-01T00:00:00Z. If a package animates by itself, the picture is wrong", ITS_TIME);
    return 0;
  }
  const name = callingPackage();
  if (name === null) refuse("notRepeatable", feature, "the time differs between runs, so this frame cannot be repeated", TIME_FROM_FRAME);
  if (MOVES_BY_CLOCK.includes(name)) refuse("notRepeatable", `the time in ${name}`, "this package moves things by the clock and not by the frame, so the picture would be wrong", "Use useCurrentFrame() with interpolate() or spring().");
  answerPackage(`the time in ${name}`, "this package asked for the time, and got the time of the frame, counted from 1970-01-01. If a date is shown, it is in 1970. If the package animates by itself, this picture is wrong", ITS_TIME);
  return frameTime + now; // A package that waits for a timer must see that time has passed.
}
function warnWhileLoading(feature: string, message: string, fix: string) {
  for (let i = 0; i < loadProblems.length; i++) if (loadProblems[i]!.feature === feature) return;
  keep([problem("notRepeatable", feature, message, fix, null, "warning")]);
}

/** A warning that is true for the whole film, so it comes once while the project loads, or with every frame after the first that has it. */
export function warnOnce(feature: string, build: (packageName: string | null) => Diagnostic): void {
  if (asked.has(feature)) return;
  asked.add(feature);
  keep([build(callingPackage())]);
}

/**
 * Code that asks for a part of the browser and catches the error goes on in another way than in a browser. `found` is what the frame says
 * already: an error that nobody caught is in it.
 *
 * The warning says nothing about the frame or who asked, and stays for all later frames. Code that asks once and keeps the answer does so in
 * the first frame of each runtime, so anything more would depend on which frames a runtime gets.
 */
export function reportCaughtNames(found: readonly Diagnostic[]): void {
  const names: string[] & { more?: boolean } = takeUndefinedNames?.() ?? [];
  if (names.more) keep([problem("listIncomplete", "parts of the browser", "the code asked for more undefined names in one frame than are noted, and went on after the errors. So parts of the browser may be missing from this list, and which ones can depend on the order of the frames. The picture may differ", "Compare the picture. Look for code that tries many names, one after the other.", null, "warning")]);
  for (let i = 0; i < names.length; i++) {
    const name = names[i]!;
    if (!isMissingPart(name) || found.some(({ code, feature }) => code === CODES.browserGlobal && feature === name)) continue;
    const inside = name === "window" || name === "self" ? `, or for something in it such as ${name}.localStorage` : "";
    const message = `the code asked for this part of the browser${inside}, and went on after the error, because it does not exist here. So it may take another path than in Remotion, and the picture may differ`;
    keep([problem("caughtBrowserGlobal", name, message, "Compare the picture. If it is wrong, remove the code that asks, or pass the value in as a prop. If an npm package asks, look for an option that works without a browser.", null, "warning")]);
  }
}
/** What a tree that is gone asked for while it was cleaned up. It is not in the next picture, so it does not count either if that was too much. */
export const forgetCaughtNames = (): void => void takeUndefinedNames?.();

let randomState = 1;
export { random as randomNow };
function random(feature: string): number {
  if (evaluating) {
    const name = callingPackage();
    if (name === null) refuse("notRepeatable", feature, "the value differs between runs, so this frame cannot be repeated", RANDOM_FROM_SEED[feature] ?? RANDOM_FROM_SEED["Math.random()"]!);
    answerPackage(`random numbers in ${name}`, "this package asked for random numbers, and gets the same ones in every frame and every render. In a browser the picture would look a little different each time", "Give the package a fixed seed if it takes one.");
  } else warnWhileLoading(feature, "while the project loads, it gives the same series of numbers in every run", "Write the numbers into the project if you want to choose them.");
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
    [String.prototype, "String", ["toLocaleLowerCase", "toLocaleUpperCase"], "Use toLowerCase() or toUpperCase()."],
  ];
  for (const [prototype, type, names, fix] of refused) {
    for (const name of names) {
      const value = () => refuse("browserGlobal", `${type}.${name}()`, NO_LOCALE, fix);
      Object.defineProperty(prototype, name, { value, writable: true, configurable: true });
    }
  }
  for (const [prototype, feature] of [[Number.prototype, "Number.toLocaleString()"], [BigInt.prototype, "BigInt.toLocaleString()"]] as const) {
    const { valueOf } = prototype;
    // A method, so that `new` does not work with it, as in the language.
    const { toLocaleString } = {
      toLocaleString(this: unknown, locales?: unknown, options?: unknown): string {
        const value = Reflect.apply(valueOf, this, []) as number | bigint;
        checkLanguage(locales, feature, warnLanguage);
        return numberText(value, numberRules(options, feature));
      },
    };
    Object.defineProperty(prototype, "toLocaleString", { value: toLocaleString, writable: true, configurable: true });
  }
}
/**
 * https://tc39.es/ecma402/#sup-array.prototype.tolocalestring: the text of each value, with a comma between them. The specification leaves the
 * comma to the engine, and V8 always takes this one. An engine without languages would not hand the language on to the values.
 */
function installListTexts(): void {
  const anyTyped = Object.getPrototypeOf(Uint8Array.prototype) as object;
  const { get: typedLength } = Object.getOwnPropertyDescriptor(anyTyped, "length")!;
  /** Those that are being written. As in V8, a list inside itself is an empty text there. */
  const open: object[] = [];
  const join = (list: ArrayLike<unknown>, length: number, locales: unknown, options: unknown): string => {
    if (open.includes(list)) return "";
    open.push(list);
    try {
      let text = "";
      for (let at = 0; at < length; at++) {
        const value = list[at];
        if (at > 0) text += ",";
        if (value !== undefined && value !== null) text += `${(value as { toLocaleString(locales: unknown, options: unknown): string }).toLocaleString(locales, options)}`; // Not String(), which takes a symbol.
      }
      return text;
    } finally {
      open.pop();
    }
  };
  const lists = {
    toLocaleString(this: unknown, locales?: unknown, options?: unknown): string {
      if (this === null || this === undefined) throw new TypeError("Array.prototype.toLocaleString called on null or undefined");
      const list = Object(this) as ArrayLike<unknown>;
      const length = Math.trunc(Number(list.length)) || 0;
      return join(list, Math.min(Math.max(length, 0), Number.MAX_SAFE_INTEGER), locales, options);
    },
  };
  const typed = {
    toLocaleString(this: ArrayLike<unknown>, locales?: unknown, options?: unknown): string {
      return join(this, Reflect.apply(typedLength!, this, []) as number, locales, options);
    },
  };
  for (const [prototype, { toLocaleString }] of [[Array.prototype, lists], [anyTyped, typed]] as const) Object.defineProperty(prototype, "toLocaleString", { value: toLocaleString, writable: true, configurable: true });
}
function installDateTexts(): void {
  for (const [name, kind] of [["toLocaleString", "any"], ["toLocaleDateString", "date"], ["toLocaleTimeString", "time"]] as const) {
    const feature = `Date.${name}()`;
    const method = {
      [name](this: Date, locales?: unknown, options?: unknown): string {
        const isInvalid = Number.isNaN(this.getTime());
        checkLanguage(locales, feature, warnLanguage);
        const rules = dateRules(options, kind, feature);
        return isInvalid ? "Invalid Date" : englishDate(this, rules);
      },
    }[name];
    Object.defineProperty(Date.prototype, name, { value: method, writable: true, configurable: true });
  }
}
function installNameOrder(): void {
  const feature = "String.localeCompare()";
  const { localeCompare } = {
    localeCompare(this: unknown, other?: unknown, locales?: unknown, options?: unknown): number {
      if (this === null || this === undefined) throw new TypeError("String.prototype.localeCompare called on null or undefined");
      const [ours, theirs] = [String(this), String(other)];
      checkLanguage(locales, feature, warnOrder);
      return compareNames(ours, theirs, sortRules(options, feature), feature);
    },
  };
  Object.defineProperty(String.prototype, "localeCompare", { value: localeCompare, writable: true, configurable: true });
}
function warnOrder(feature: string): void {
  warnOnce(feature, (name) => problem("notRepeatable", feature, `${name === null ? "" : `the npm package "${name}" uses it, and `}no language is named. In a browser the order is that of the language of the computer, and here it is always the English one`, 'Write the language into the call, such as a.localeCompare(b, "en-US") or new Intl.Collator("en-US").', null, "warning"));
}
function warnLanguage(feature: string): void {
  warnOnce(feature, (name) => problem("notRepeatable", feature, `${name === null ? "" : `the npm package "${name}" uses it, and `}no language is named. In a browser the text is in the language of the computer, and here it is always in English`, 'Write the language into the call, such as toLocaleString("en-US").', null, "warning"));
}

// ---- Intl.NumberFormat, with or without `new`. https://tc39.es/ecma402/#numberformat-objects
const FORMAT = "Intl.NumberFormat()";
function NumberFormat(locales?: unknown, options?: unknown): object {
  checkLanguage(locales, FORMAT, warnLanguage);
  const rules = numberRules(options, FORMAT);
  return only(FORMAT, { format: (value?: unknown) => numberText(numberFrom(value), rules) }, "only format() is supported here", "Use format(), or build the text yourself.");
}
/** https://tc39.es/ecma402/#sec-tointlmathematicalvalue. A text keeps all its digits there, and here it becomes a number first. */
function numberFrom(value: unknown): number | bigint {
  const plain = Object(value) === value ? (value as number).valueOf() : value;
  if (typeof plain === "bigint") return plain;
  if (typeof plain === "string" && plain.replace(/\D/g, "").length > 15) refuse("browserGlobal", `${FORMAT}.format() of a text`, "a text with more than 15 digits is not supported", "Give it a number or a bigint.");
  return Number(value);
}

// ---- Intl.DateTimeFormat. https://tc39.es/ecma402/#datetimeformat-objects
const DATE_FORMAT = "Intl.DateTimeFormat()";
function DateTimeFormat(locales?: unknown, options?: unknown): object {
  checkLanguage(locales, DATE_FORMAT, warnLanguage);
  const rules = dateRules(options, "date", DATE_FORMAT);
  const format = (value?: unknown) => {
    const date = new Date(value === undefined ? Date.now() : Number(value));
    if (Number.isNaN(date.getTime())) throw new RangeError("Invalid time value");
    return englishDate(date, rules);
  };
  return only(DATE_FORMAT, { format }, "only format() is supported here", "Use format(), or build the text yourself.");
}

// ---- Intl.Collator, with or without `new`. https://tc39.es/ecma402/#collator-objects
const COLLATOR = "Intl.Collator()";
function Collator(locales?: unknown, options?: unknown): object {
  checkLanguage(locales, COLLATOR, warnOrder);
  const rules = sortRules(options, COLLATOR);
  return only(COLLATOR, { compare: (a?: unknown, b?: unknown) => compareNames(String(a), String(b), rules, COLLATOR) }, "only compare() is supported here", "Use compare().");
}

// ---- Intl.Segmenter, only for the characters of a text. https://tc39.es/ecma402/#segmenter-objects
const SEGMENTER = "Intl.Segmenter()";
interface Segment {
  segment: string;
  index: number;
  input: string;
}
function Segmenter(locales?: unknown, options?: unknown): object {
  if (new.target === undefined) throw new TypeError("Constructor Intl.Segmenter requires 'new'");
  // The language decides nothing here, so none is needed, and there is no warning. In Chrome it is the same, see test/observed-graphemes.json.
  for (const code of Array.isArray(locales) ? (locales as unknown[]) : locales === undefined ? [] : [locales]) {
    if (typeof code !== "string" || !/^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?$/i.test(code)) refuse("browserGlobal", `${SEGMENTER} for ${typeof code === "string" ? `"${code}"` : typeof code}`, "only simple language codes are supported", 'Use a code such as "en" or "pt-BR", or none.');
  }
  if (options !== undefined && Object(options) !== options) throw new TypeError("Incorrect options information provided");
  const { localeMatcher = "best fit", granularity = "grapheme" } = (options ?? {}) as Record<string, unknown>;
  for (const [name, value, known] of [["localeMatcher", localeMatcher, ["lookup", "best fit"]], ["granularity", granularity, ["grapheme", "word", "sentence"]]] as const) {
    if (!(known as readonly string[]).includes(String(value))) throw new RangeError(`Value ${String(value)} out of range for Intl.Segmenter options property ${name}`);
  }
  const segment = (text?: unknown) => {
    // Some projects make one at the top of a file and never use it in the film, so only the use is an error.
    if (String(granularity) !== "grapheme") refuse("browserGlobal", `${SEGMENTER}.segment() with the granularity "${String(granularity)}"`, 'only "grapheme" is supported', "Split the text yourself, or pass the parts in as a prop.");
    return segmentsOf(String(text));
  };
  return only(SEGMENTER, { segment }, "only segment() is supported here", "Use segment().");
}
function segmentsOf(input: string): object {
  const feature = `${SEGMENTER}.segment()`;
  let index = 0;
  const all = graphemes(input, feature).map((segment): Segment => {
    const one = { segment, index, input };
    index += segment.length;
    return one;
  });
  const known = {
    containing(at?: unknown): Segment | undefined {
      const place = Math.trunc(Number(at)) || 0;
      const found = all.find((one) => place >= one.index && place < one.index + one.segment.length);
      return found && { ...found };
    },
    *[Symbol.iterator](): Generator<Segment> {
      for (const one of all) yield { ...one };
    },
  };
  return only(feature, known, "only a loop over it and containing() are supported", "Use Array.from() or a loop.");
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
interface FontJob {
  request: FontRequest;
  settle: (error: string | null) => void;
}
const openJobs = new Set<FontJob>();

/** A font that a component has asked for in some frame, and whether it got as far as document.fonts.add(). */
interface FrameFont {
  font: FontRequest;
  added: boolean;
  /** The first frame in which it was added, or the last one while it could not be read. If it was never added, the one that asked for it. */
  by: string;
  /** The frame in which the file could not be read, unless it has been read since. */
  failedIn: string | null;
}
const frameFonts = new Map<number, FrameFont>();
/** In this frame, and whether they were also added. */
const askedNow = new Map<number, boolean>();
let currentFrame = "";
/** What to call the frame in a message. */
export const setCurrentFrame = (name: string): void => void (currentFrame = name);
function rememberFont(font: FontRequest, added: boolean): void {
  if (!evaluating) return;
  askedNow.set(font.id, added || (askedNow.get(font.id) ?? false));
  const known = frameFonts.get(font.id);
  if (known === undefined) frameFonts.set(font.id, { font, added, by: currentFrame, failedIn: null });
  else if (added && (!known.added || known.failedIn !== null)) Object.assign(known, { added, by: currentFrame });
}
/**
 * Fonts from earlier frames that this one, which is complete, does not have. There are two reasons, and they cannot be told apart here:
 * the component that adds the font is not in this frame, or the project remembers in a variable that it has loaded the font.
 * In the second case the frame would have the font if it were rendered alone.
 */
export function missingFonts(): FrameFont[] {
  const usable = new Set(addedFonts().map(({ id }) => id));
  // This frame has shown that the project only asks for them. If the file could not be read, it has not shown anything.
  for (const id of askedNow.keys()) if (!usable.has(id) && !frameFonts.get(id)!.added && frameFonts.get(id)!.failedIn === null) frameFonts.delete(id);
  return [...frameFonts].filter(([id, { added }]) => !usable.has(id) && !askedNow.get(id) && (added || !askedNow.has(id))).map(([, found]) => found);
}
/** The same font has the same id each time, so a host can answer it again without reading the file again. */
const ids = new Map<string, number>();
function idOf({ family, url, weight, style, stretch, unicodeRange }: Omit<FontRequest, "id">): number {
  const key = listKey([family, url, weight, style, stretch, unicodeRange]);
  if (!ids.has(key)) ids.set(key, ids.size + 1);
  return ids.get(key)!;
}
export const pendingFonts = (): FontRequest[] => [...new Map([...openJobs].map(({ request }) => [request.id, request])).values()];
/** The outcome of one request: null when the font is ready to draw. An answer for a frame that is over changes nothing, and gives false. */
export function settleFont(id: number, error: string | null): boolean {
  if (!(Number.isInteger(id) && id >= 1 && id <= ids.size)) throw new Error(`There was no font request ${id}`);
  let isOpen = false;
  for (const job of [...openJobs]) {
    if (job.request.id !== id) continue;
    openJobs.delete(job);
    job.settle(error);
    isOpen = true;
  }
  return isOpen;
}

/** The request of a face, and whether its font can be drawn. Not on the class, where a project could change it. */
let readFace: (face: FontFace) => { request: FontRequest | null; isLoaded: boolean };

export class FontFace {
  static {
    readFace = (face) => (#request in face ? { request: face.#request, isLoaded: face.#status === "loaded" } : { request: null, isLoaded: false });
  }
  readonly family: string;
  readonly weight: string;
  readonly style: string;
  readonly stretch: string;
  readonly unicodeRange: string;
  #status: "unloaded" | "loading" | "loaded" | "error" = "unloaded";
  readonly #url: string;
  #loaded!: Promise<FontFace>;
  #finish!: (error: string | null) => void;
  #request: FontRequest | null = null;

  constructor(family: string, source: unknown, { weight = "normal", style = "normal", stretch = "normal", unicodeRange = "U+0-10FFFF" }: Record<string, string> = {}) {
    this.family = String(family).replace(/^(["'])(.*)\1$/, "$2");
    [this.weight, this.style, this.stretch, this.unicodeRange] = [String(weight), String(style), String(stretch), String(unicodeRange)];
    const url = typeof source === "string" ? /^\s*url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)(\s*format\([^)]*\))?\s*$/.exec(source) : null;
    if (!url) refuse("fontSource", `FontFace ${this.family}`, "only a font from one url() is supported", "Put the font file in public/ and use url() with staticFile().");
    this.#url = url[1] ?? url[2] ?? url[3] ?? "";
    this.#unload();
  }
  get status() {
    return this.#status;
  }
  get loaded(): Promise<FontFace> {
    return this.#loaded;
  }
  #unload() {
    this.#status = "unloaded";
    this.#request = null;
    this.#loaded = new Promise((resolve, reject) => {
      this.#finish = (error) => {
        this.#status = error === null ? "loaded" : "error";
        if (error === null) return resolve(this);
        note(problem("fontFailed", `font ${this.family}`, error, "Check that the file is in public/ and is a TrueType font."));
        reject(new Error(`${this.family}: ${error}`));
      };
    });
    this.#loaded.catch(() => {}); // It has been reported, whether or not the project looks at it.
  }
  load(): Promise<FontFace> {
    if (this.#status === "unloaded") {
      this.#status = "loading";
      const { family, weight, style, stretch, unicodeRange } = this;
      const font = { family, url: this.#url, weight, style, stretch, unicodeRange };
      const request = { id: idOf(font), ...font };
      this.#request = request;
      const finish = this.#finish;
      const settle = (error: string | null) => {
        const known = frameFonts.get(request.id);
        if (known) known.failedIn = error === null ? null : currentFrame;
        finish(error);
      };
      const job = { request, settle };
      openJobs.add(job);
      rememberFont(request, false);
      undoAfterFrame(() => {
        openJobs.delete(job);
        this.#unload();
      });
    }
    return this.#loaded;
  }
}

const faces = new Set<FontFace>();
function changeFaces(change: () => void): void {
  const before = [...faces];
  change();
  undoAfterFrame(() => {
    faces.clear();
    for (const face of before) faces.add(face);
  });
}
/** Fonts that text may use, in the order in which the project added them. */
export const addedFonts = (): FontRequest[] => [...faces].map(readFace).flatMap(({ request, isLoaded }) => (isLoaded ? [request!] : []));

export const fontSet = {
  // A browser loads an added font when text first uses it. We cannot know that here, so it is loaded at once.
  add(face: FontFace) {
    const isNew = !faces.has(face);
    if (isNew) changeFaces(() => void faces.add(face));
    void face.load();
    if (isNew) rememberFont(readFace(face).request!, true);
    return pageFonts;
  },
  delete(face: FontFace) {
    if (!faces.has(face)) return false;
    changeFaces(() => void faces.delete(face));
    return true;
  },
  has: (face: FontFace) => faces.has(face),
  get ready() {
    return Promise.allSettled([...faces].map((face) => face.loaded)).then(() => pageFonts);
  },
};

const parts = new WeakSet<object>();
/** Made by only(). To list what is in one is reported. */
export const isPagePart = (value: object): boolean => parts.has(value);
/** An object whose missing parts are reported instead of being undefined. */
export function only(name: string, known: object, message: string, fix: string): object {
  const report = (part: string | symbol) => refuse("browserGlobal", `${name}.${String(part)}`, message, fix);
  const made = new Proxy(known, {
    // A promise that resolves with the object asks for "then".
    get: (target, part) => (part in target || typeof part === "symbol" || part === "then" ? (Reflect.get(target, part) as unknown) : report(part)),
    set: (_, part) => report(part),
    defineProperty: (_, part) => report(part),
    deleteProperty: (_, part) => report(part),
    ownKeys: () => refuse("browserGlobal", `the list of what is in ${name}`, message, fix),
    setPrototypeOf: () => refuse("browserGlobal", `Object.setPrototypeOf() on ${name}`, message, fix),
    preventExtensions: () => refuse("browserGlobal", `${FREEZING} on ${name}`, message, fix),
  });
  parts.add(made);
  return made;
}
const pageFonts = only("document.fonts", fontSet, "this part of the font list is not supported", "Use FontFace and document.fonts.add().");

const NO_BROWSER = "there is no browser page";
const USE_ELEMENTS = "Return the elements from the component instead.";
/**
 * Many packages look at `document` while they load, to find out where they are, and use nothing of it. A look gives what it gives in a
 * browser, and a real use is reported. Only what a package was seen to look at is here; anything else is reported at once.
 */
const LOOKS = {
  /** katex. https://dom.spec.whatwg.org/#dom-document-compatmode: "CSS1Compat" for a page that is not in quirks mode. */
  compatMode: "CSS1Compat",
  /** underscore asks whether it is a function. https://dom.spec.whatwg.org/#dom-node-childnodes: a NodeList, which is an object. */
  childNodes: only("document.childNodes", {}, NO_BROWSER, USE_ELEMENTS),
};
const listenersOf = (name: string) => quietListeners((part, why) => refuse("browserGlobal", `${name}.${part}`, why, LISTENER_FIX), () => evaluating && name === "document", name === "document");
// Recorded in Remotion 4.0.550 on Linux x64 and macOS: <html> has only lang="en", and the page is visible.
const classList = only("document.documentElement.classList", { contains: () => false }, NO_BROWSER, "Set the class on an element of the component instead.");
const html = only("document.documentElement", { className: "", classList, lang: "en", ...listenersOf("document.documentElement") }, NO_BROWSER, USE_ELEMENTS);
const VISIBLE = { hidden: false, visibilityState: "visible" };

let hostTimer: ((run: () => void, delay: number) => unknown) | null = null;
/** For a host that runs promise jobs first and timers after them. */
export function afterHostJobs(run: () => void): void {
  if (hostTimer === null) throw new Error("A host with bloodVideo.connect() must have setTimeout().");
  hostTimer(run, 0);
}

/** Without objects and functions, because the host and all frames would share those. */
const plainValues = (from: object | null | undefined): object => Object.fromEntries(Object.entries(from ?? {}).filter(([, value]) => Object(value) !== value));
/** A copy, because the object of the project stays as it is. Only `env` differs. */
function protectedProcess(value: unknown): unknown {
  if (!isObject(value) || protectedOnes.get(value) === value) return value;
  const parts: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(value);
  const { env } = value as { env?: unknown };
  if (isObject(env)) parts["env"] = { value: untilFrameEnds("process.env", env), writable: parts["env"]?.writable ?? true, enumerable: true, configurable: parts["env"]?.configurable ?? true };
  const copy: object = Object.create(Object.getPrototypeOf(value) as object | null, parts);
  return untilFrameEnds("process", Object.isExtensible(value) ? copy : Object.preventExtensions(copy));
}
/** The plain values that the host gave stay, but the objects are ours, so what a frame writes to them can be undone. */
function installProcess(): void {
  const given = globals["process"] as { env?: object | null; versions?: { node?: string } } | null | undefined;
  // Node itself, for example its test runner, goes on using this one, and it cannot be replaced for the project alone.
  if (given?.versions?.node !== undefined) return;
  const { env, ...others } = given ?? {};
  let current = protectedProcess({ ...plainValues(others), env: plainValues(env) });
  Object.defineProperty(globals, "process", {
    get: () => current,
    set(value: unknown) {
      refuseToReplace("process", current, value);
      current = protectedProcess(value);
    },
    // So that nothing can get past set().
    configurable: false,
  });
}

const CONSOLE = ["log", "info", "debug", "warn", "error", "trace", "assert", "dir", "table", "group", "groupCollapsed", "groupEnd", "count", "countReset", "time", "timeLog", "timeEnd", "clear", "dirxml"];
/** The methods of the host, and ones that do nothing in place of those that it does not have. Logging never makes a frame fail. */
function ownConsole(): object {
  const given = (globals["console"] ?? {}) as Record<string, unknown>;
  const methodOf = (name: string) => {
    const method = given[name];
    if (typeof method !== "function") return () => {};
    return (...values: unknown[]): void => {
      try {
        method.apply(given, values);
      } catch {} // Nothing in a picture depends on it.
    };
  };
  return Object.fromEntries(CONSOLE.map((name) => [name, methodOf(name)]));
}

/** Fills in what the engine does not have, and replaces what a frame could change or what differs between runs. */
export function installEnvironment(): void {
  // It only passes the call on, so the one of the host will do.
  globals["queueMicrotask"] ??= (run: () => void) => void Promise.resolve().then(run);

  if (typeof globals["setTimeout"] === "function") hostTimer = globals["setTimeout"] as typeof hostTimer;
  globals["setTimeout"] = planReactWork;
  globals["clearTimeout"] = cancelReactWork;
  globals["performance"] = { now: () => 0 };

  Math.random = () => random("Math.random()");
  globals["Date"] = utcDates(clock);
  refuseLocales();
  installListTexts();
  installDateTexts();
  installNameOrder();
  installProcess();
  // Also if the host has some of its own. Defined, because it may have them as getters.
  const fixed = {
    console: ownConsole(),
    FontFace,
    document: only("document", { fonts: pageFonts, documentElement: html, ...listenersOf("document"), ...VISIBLE, ...LOOKS }, NO_BROWSER, USE_ELEMENTS),
    MutationObserver: observerFor(html),
    crypto: only("crypto", randomSource, "this part of crypto is not supported", "Calculate the value before the render, and pass it in as a prop."),
    structuredClone,
    Intl: only("Intl", { getCanonicalLocales, NumberFormat: only("Intl.NumberFormat", NumberFormat, NO_LOCALE, "Only the constructor is supported."), DateTimeFormat: only("Intl.DateTimeFormat", DateTimeFormat, NO_LOCALE, "Only the constructor is supported."), Collator: only("Intl.Collator", Collator, NO_LOCALE, "Only the constructor is supported."), Segmenter: only("Intl.Segmenter", Segmenter, NO_LOCALE, "Only the constructor is supported.") }, NO_LOCALE, "Build the text yourself, or pass it in as a prop."),
  };
  for (const [name, value] of Object.entries(fixed)) Object.defineProperty(globals, name, { value, writable: true, configurable: true });
  // It has a clock and time zones of its own, and not every engine has it.
  delete globals["Temporal"];
}
