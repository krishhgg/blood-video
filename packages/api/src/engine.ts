// The interface between the JavaScript engine's host and a bundle. The README describes how a host uses it.
import { createElement, type ReactElement } from "react";
import { missingBrowserPart } from "./browser.ts";
import { checkInputProps, setInputProps } from "./input-props.ts";
import { type CompositionInfo, Playhead, rootComponent, Selected } from "./composition.ts";
import { openHolds, resetHolds, wasCancelled } from "./delay.ts";
import { addedFonts, beginEvaluating, dropTimers, fireLoadTimer, fireNextTimer, fireShortTimer, type FontRequest, forgetCaughtNames, frameStillWaits, hasChanges, keepForAllFrames, keepNoted, keepRandom, leaveOut, missingFonts, pendingFonts, problemsWhileLoading, reportCaughtNames, setCurrentFrame, setFrameTime, setPageSize, settleFont, undoChanges, videoTime } from "./environment.ts";
import { addNew, type Diagnostic, errorText, problem, refusalOf, stackOf, takeNoted } from "./problem.ts";
import { callPageListener, callPageListeners, type Heard, hasNewListeners, hasPageListeners } from "./page-events.ts";
import { commitCount, finishReactWork, isChanging, Mount } from "./reconciler.ts";
import { countsByItself, couldUse, find, type HostElement, LISTED, pictureOf, Scene, STAGE, writeCount } from "./tree.ts";
import { measureWith } from "./sizes.ts";
import { forgetViews, intersectionStep, isTellingViews } from "./intersection-observer.ts";
import { forgetObservers, isTelling, resizeStep } from "./resize-observer.ts";
import { isSameSnapshot } from "./snapshot.ts";
import { inputProps, tellLoaded } from "./host.ts";
import { listKey } from "./text.ts";
import { MOST_FRAMES_IN_ORDER } from "./video-time.ts";

/** `props` is a JSON object. */
export type Request = { kind: "list"; props?: string } | { kind: "frame"; composition: string; props: string; frame: number };

export type Result =
  /** Run the engine's promise jobs, settle the fonts, and call poll() again. */
  | { status: "waiting"; on: string[]; fonts: FontRequest[] }
  | { status: "compositions"; compositions: CompositionInfo[]; diagnostics: Diagnostic[] }
  /** The changes since the last frame that had this status. With an error among the diagnostics, the picture would be wrong. */
  | { status: "frame"; bytes: Uint8Array; fonts: FontRequest[]; diagnostics: Diagnostic[] }
  /** There is no picture. `stack` belongs to the thrown error, if there was one. */
  | { status: "failed"; diagnostics: Diagnostic[]; stack: string | null };

interface Mounted {
  key: string;
  mount: Mount;
  /** commitCount() before React built anything. */
  commits: number;
}

let request: Request | null = null;
let mounted: Mounted | null = null;
/** Lives longer than a mount, so that a new mount removes what the old one sent. */
const scene = new Scene();
/** Set when no later frame can be right any more. Every call then throws it. */
let broken: Error | null = null;
function check(): void {
  if (broken !== null) throw broken;
}
let selected: { id: string; props: Record<string, unknown> } | null = null;
let rootElement: ReactElement | null = null;
let thrown: { error: unknown; name?: string | null } | null = null;
const { parse } = JSON;
let diagnostics: Diagnostic[] = [];
let finished = true;
let settles = true;
/** The project has asked for fonts while it loaded. Nothing is rendered until they are settled and what waits for them has run. */
let stillLoading = false;
let loaded = false;
/** Promise jobs of a tree that is gone may still run, and must not change what the next one sees. */
let leaving = false;
/** The host has been given fonts, and has not settled any of them yet. */
let unanswered = false;
/** How often the listeners for events of the page were called in this frame. */
let calls = 0;
/** Before the last call. */
let remembered: unknown[] | null = null;
/** Only if the time follows the video: the picture after the first call, and whether everything has been rendered again since the last one. */
let pictured: unknown[] | null = null;
let isRenderedAgain = false;
/** The picture before that, and whether a listener is new. If it is, only the render before its first call can tell what it changes. */
let beforeAgain: unknown[] | null = null;
let isNewListener = false;
/** Whether that render has changed the picture by itself. */
let hasChanged = false;
/** The events of that call. */
let heardAgain: string[] = [];
/** The events of all calls. A listener that is gone after the first one, such as one with `once`, can have written to a module too. */
let heard = new Set<string>();
/** A finished frame that had listeners, while it is rendered again. `more` has the pictures since then. From its first one on, no listener is called. */
let done: { result: Extract<Result, { status: "frame" }>; picture: unknown[]; name: string; more: unknown[][] } | null = null;

/**
 * Calls the listeners for `resize`, as Remotion does once in every frame. Then it calls all of them again, which must not change anything:
 * a component in Remotion hears the event as often as its tab has rendered frames, and only one that does the same each time gives the same
 * picture. Returns false when there is nothing left to do.
 */
function sendPageEvents(mount: Mount, stage: HostElement): boolean {
  if (done !== null && done.more.length > 0) return false;
  if (calls === 0 && hasPageListeners(true)) {
    if (order !== null) {
      if (!isRenderedAgain) {
        // A video that has an error already is refused, so nothing in it has to be checked.
        isNewListener = hasNewListeners() && !order.soFar.some(({ severity }) => severity === "error");
        if (isNewListener) {
          beforeAgain = pictureOf(stage.children);
          return renderEverything(order.frame);
        }
      } else if ((hasChanged = !isSameSnapshot(beforeAgain, pictureOf(stage.children)))) reportAgain();
      isRenderedAgain = false;
    }
    calls = 1;
    for (const name of callPageListeners(true, listen)) heard.add(name);
    return true;
  }
  if (calls < 2) {
    if (!hasPageListeners(false)) {
      calls = 2;
      return false;
    }
    if (order !== null) {
      if (!isRenderedAgain) {
        beforeAgain = pictureOf(stage.children);
        return renderEverything(order.frame);
      }
      pictured = pictureOf(stage.children);
      if (!isNewListener) hasChanged = !isSameSnapshot(beforeAgain, pictured);
      isRenderedAgain = false;
    }
    calls = 2;
    if (done !== null) {
      // As often as in the first render, but the tree has been compared before. So one that turns a variable on and off leaves it as it was.
      callPageListeners(false);
      return true;
    }
    remembered = mount.snapshot();
    heardAgain = callPageListeners(false, listen);
    for (const name of heardAgain) heard.add(name);
    return true;
  }
  // Not after everything was rendered again: a component may remember how often that was.
  if (heardAgain.length > 0 && !isRenderedAgain && !isSameSnapshot(remembered, mount.snapshot(), (before, now) => videoTime?.isRestarted(before, now) ?? false)) {
    const name = listenerFor(heardAgain);
    heardAgain = [];
    heard.clear(); // One report is enough.
    hasChanged = false;
    reportChange(name, remembered === null);
  } else if (pictured !== null && heardAgain.length > 0) {
    if (!isRenderedAgain) return renderEverything(order!.frame);
    if (!order!.soFar.some(({ feature }) => feature === BESIDE) && !isSameSnapshot(pictured, pictureOf(stage.children))) {
      hasChanged = false; // Then it is the listener, which has been called before that render too.
      reportPicture(heardAgain);
    }
  }
  if (hasChanged && !isNewListener && order !== null) reportAgain();
  hasChanged = false;
  // Compared once. If the time follows the video, timers run after this. retryPutOff() looks at those that a listener has started.
  heardAgain = [];
  remembered = null;
  pictured = null;
  return false;
}
/**
 * To render everything again must not change the picture by itself. It does if a component shows what an effect has written to a ref, such as
 * the value of the last render: `useEffect(() => { last.current = frame; })`. From then on another picture says nothing about the listener.
 */
const BESIDE = 'a component beside a listener for "resize"';
function reportAgain(): void {
  tell(problem("notRepeatable", BESIDE, "it shows something else when the same frame is rendered again, such as a ref that an effect writes. To check the listener, everything is rendered again, so this picture would be wrong", "Calculate the value from useCurrentFrame(), such as frame - 1 for the last frame, or remove the listener and use width and height from useVideoConfig()."));
}
function tell(found: Diagnostic): void {
  addNew(diagnostics, found);
  if (order !== null) addNew(order.soFar, found);
}
function reportPicture(events: string[]): void {
  tell(problem("notRepeatable", listenerFor(events), "it was called again, and then the same frame gave another picture, so the picture depends on how often the event came. In Remotion that differs with the number of tabs", "Let it write the same each time, such as size = window.innerWidth, or use width and height from useVideoConfig()."));
}
function reportChange(name: string, isLarge: boolean): void {
  const what = isLarge ? "the components remember too much to check that the listener does the same each time" : "it changed something when it was called again, so the picture depends on how often the event came. In Remotion that differs with the number of tabs and the order of the frames";
  tell(problem("notRepeatable", name, what, "Let it do the same each time, such as setWidth(window.innerWidth), or remove it and use width and height from useVideoConfig()."));
}
/** What a listener has put off can only be checked if it has one simple form, see VideoTime. */
const reportUnsure = (one: Heard, what: string): void => tell(problem("notRepeatable", listenerFor([one.type]), `${one.name} puts off its work and ${what}, so it cannot be checked that it does the same each time`, "Write the size at once, such as setWidth(window.innerWidth), or use width and height from useVideoConfig(). In place of a debounce from a package, stop your own timer and start it again: clearTimeout(id); id = setTimeout(measure, 10)."));
function listen(one: Heard, run: () => void): void {
  if (videoTime === null) return run();
  const { wrong, never } = videoTime.listen(one, run);
  if (wrong !== null) reportUnsure(one, wrong);
  else if (never !== null && one.type === "resize") tell(problem("timerLeft", listenerFor([one.type]), `${one.name} stops its timer of ${never} ms and starts it again in every frame, because the event comes in every frame. So what it waits for never happens, and the picture may differ`, "Write the size at once, without a timer, or use width and height from useVideoConfig().", null, "warning"));
}
/** What is still to do for a listener whose work has run. React works after each. */
let retried: (() => void)[] = [];
/**
 * What a listener has put off must not change anything either when the event comes again. So once it has run, the listener is called again, and
 * what it puts off then runs at once. What it writes to an element or to a variable of a module is only in the picture, so everything is
 * rendered again before and after that. Returns false when there is nothing left to do.
 */
function retryPutOff(mount: Mount): boolean {
  const step = retried.shift();
  if (step !== undefined) return (step(), true);
  const ran = videoTime!.takeRun();
  if (ran === undefined) return false;
  const one = ran.by as Heard;
  if (ran.wrong !== null) return (reportUnsure(one, ran.wrong), true);
  const [stage] = find(mount.container, STAGE);
  if (stage === undefined) return true;
  const showAll = () => {
    renderEverything(stage.props["frame"] as number);
    isRenderedAgain = false; // That is for the event itself.
  };
  let [before, picture]: [unknown[] | null, unknown[]] = [null, []];
  retried = [
    showAll,
    () => {
      [before, picture] = [mount.snapshot(), pictureOf(stage.children)];
      let isThere = false;
      const { wrong, started } = videoTime!.again(ran, () => void (isThere = callPageListener(one)));
      const unsure = isThere ? wrong : "is taken away, or added again, before that has run";
      if (unsure !== null) reportUnsure(one, unsure);
      if (unsure !== null || started.length === 0) retried = [];
      else videoTime!.runNow(started[0]!);
    },
    () => {
      if (isSameSnapshot(before, mount.snapshot(), videoTime!.isRestarted)) return showAll();
      retried = [];
      reportChange(listenerFor([one.type]), before === null);
    },
    () => {
      if (!isSameSnapshot(picture, pictureOf(stage.children))) reportPicture([one.type]);
    },
  ];
  return true;
}
/**
 * What a listener writes to a variable of a module is only seen when a component runs again. So everything that reads the frame or the size of
 * the video does, and all that is not in a memo(), in the tree that stays. Math.random() gives the numbers of the first render of this frame.
 */
let toFirstRandom = () => {};
function renderEverything(frame: number): true {
  const back = keepRandom();
  toFirstRandom();
  selected = { id: selected!.id, props: { ...selected!.props } };
  render(request!, frame);
  back();
  isRenderedAgain = true;
  return true;
}
const listenerFor = (events: Iterable<string>) => `a listener for ${[...events].map((event) => `"${event}"`).join(" or ")}`;
/**
 * A listener can also change something at the top of a module, which no tree shows and which stays for all frames. So the same frame is
 * rendered once more from a fresh tree, and has to give the same picture. If it does not, two more renders without any call show which places
 * change by themselves, for example because a package counts up for every id that it makes.
 * Not if the time follows the video: there every frame builds on those before, and always in the same order.
 */
function renderAgain(result: Extract<Result, { status: "frame" }>, stage: HostElement): Result {
  done = { result, picture: pictureOf(stage.children), name: listenerFor(heard), more: [] };
  return renderFresh();
}
function renderFresh(): Result {
  unmount();
  finished = false;
  return waiting([], []);
}
/** `picture` is null if there was none this time. */
function compareAgain(picture: unknown[] | null): Result {
  const { result, picture: before, name, more } = done!;
  const isSame = more.length === 0 && isSameSnapshot(before, picture);
  if (picture !== null && !isSame && more.length < 2) {
    more.push(picture);
    return renderFresh();
  }
  done = null;
  finished = true;
  if (!isSame) {
    if (picture !== null && countsByItself(before, more[0]!, more[1]!, picture)) {
      result.diagnostics.push(problem("notRepeatable", name, "this frame has other numbers in its ids each time it is made, also without the listener, so the picture depends on the frames before. Something counts on at the top of a module, such as a function that makes ids", "Compare the picture. Use useId() from react for ids.", null, "warning"));
    } else {
      keepForAllFrames(problem("notRepeatable", name, "after it was called, the same frame gave another picture, so the picture depends on the frames before. In Remotion that differs with the number of tabs and the order of the frames", "Do not let it write to a variable at the top of a module. Keep the value in the component with useState(), or use width and height from useVideoConfig(), also to decide which elements are there. If something else counts on there, such as a package that makes ids, remove the listener."));
    }
  }
  unmount();
  return { ...result, diagnostics: [...problemsWhileLoading(), ...result.diagnostics] };
}

/**
 * If the time follows the video, frame n is what frames 0 to n have led to. So each one is rendered in turn, and `frame` is where we are.
 * `soFar` is what was noted on the way. A frame answers with all of it, so the answer does not depend on which frames were asked for.
 */
let order: { frame: number; isBetween: boolean; soFar: Diagnostic[] } | null = null;
let forgetList: (() => void) | null = null;

function unmount() {
  if (!mounted) return;
  mounted.mount.render(null);
  finishReactWork();
  thrown = null; // An error can hold elements. Whoever needs it has read it before.
  mounted = null;
  scene.leaveTree();
  forget();
  leaving = true;
  forgetList?.();
  forgetList = null;
}
/** Puts everything that the environment owns back to where loading has left it. */
function forget() {
  resetHolds();
  dropTimers();
  videoTime?.endWait();
  forgetObservers();
  forgetViews();
  try {
    undoChanges();
  } catch (error) {
    throw (broken = error as Error);
  }
}

// Frames that can come in any order have no sizes: what a component keeps from one would be there in the next.
measureWith(() => {
  if (order === null || !mounted) return null;
  const [stage] = find(mounted.mount.container, STAGE);
  if (!stage) return null;
  const { frame } = order;
  return { frame, version: commitCount() + writeCount(), isChanging: isChanging(), fonts: addedFonts(), children: stage.children, changes: () => scene.message(frame, stage) };
});

/** Loading is not over before it has ended its own holds and there is something to render. */
const fireLoad = (): boolean => fireLoadTimer(openHolds().length > 0 || rootComponent() === null);

function collect() {
  for (const found of takeNoted()) {
    addNew(diagnostics, found);
    if (order !== null) addNew(order.soFar, found);
  }
}

/** Begins a request. Then run the engine's promise jobs and call poll(). */
function start(given: Request): void {
  check();
  const next = copyOf(given);
  // Before anything changes. Only the list may leave them out.
  if (next.kind !== "list" || next.props !== undefined) checkInputProps(next.props);
  request = next;
  diagnostics = [];
  thrown = null;
  unanswered = false;
  done = null;
  stillLoading ||= !loaded && pendingFonts().length > 0;
  if (order !== null && (next.kind === "list" || mounted?.key !== keyOf(next) || next.frame <= order.frame)) {
    throw new Error("The time follows the video, so the frames of one composition have to come in order. Load the bundle again to go back.");
  }
  if (mounted && mounted.key !== keyOf(next)) unmount();
  if (stillLoading || leaving) finished = false;
  else begin(next);
}
/** Reads each field once. A getter could give the check one value and the frame another. */
function copyOf(given: Request): Request {
  if (given.kind === "list") {
    const { props } = given;
    return props === undefined ? { kind: "list" } : { kind: "list", props };
  }
  const { composition, props, frame } = given;
  return { kind: "frame", composition, props, frame };
}
// Not as JSON. With a toJSON on Array.prototype, every composition would have the same key, and one would be shown for another.
const keyOf = (one: Request) => (one.kind === "list" ? listKey([one.props ?? "{}"]) : listKey([one.composition, one.props]));
function callsBegin(): void {
  isNewListener = false;
  hasChanged = false;
  retried = [];
  calls = 0;
  heardAgain = [];
  heard = new Set();
  remembered = null;
  pictured = null;
  isRenderedAgain = false;
}
/** Nothing from before can disturb the frame any more, so its render begins. */
function begin(next: Request): void {
  const first = !loaded;
  stillLoading = false;
  loaded = true;
  finished = true; // Until nothing below can throw any more.
  if (order === null) callsBegin(); // In order, poll() still has to finish the last frame, which has heard them.
  beginEvaluating();
  if (first) tellLoaded?.();
  else forgetCaughtNames();
  setFrameTime(0); // Until a composition sets its own.
  const Root = rootComponent();
  if (Root === null) throw new Error("The project has not called registerRoot() yet. Run the engine's promise jobs first.");
  finished = false;
  const isNew = !mounted;
  if (!mounted) {
    if (videoTime !== null) {
      if (next.kind === "list") forgetList = leaveOut();
      else {
        order = { frame: 0, isBetween: false, soFar: [] };
        videoTime.goTo(0, 1);
      }
    }
    resetHolds();
    setPageSize(null);
    if (inputProps === null) setInputProps(next.props ?? "{}");
    mounted = { key: keyOf(next), mount: new Mount((error, name) => (thrown ??= { error, name })), commits: commitCount() };
    selected = next.kind === "list" ? null : { id: next.composition, props: parse(next.props) as Record<string, unknown> };
    rootElement = createElement(Root);
  }
  diagnostics = [];
  thrown = null; // Also what a clean-up function has thrown just now.
  settles = true;
  // Of a video that goes on in order, poll() sees that the last frame is at rest, and goes on from there.
  if (order === null || isNew) {
    toFirstRandom = keepRandom();
    render(next, next.kind === "list" ? 0 : (order?.frame ?? next.frame));
  }
}
function render(next: Request, frame: number): void {
  setCurrentFrame(next.kind === "list" ? "the list of compositions" : `frame ${frame} of composition "${next.composition}"`);
  mounted!.mount.render(createElement(Playhead.Provider, { value: frame }, createElement(Selected.Provider, { value: selected }, rootElement)));
  settles = finishReactWork();
}
/** Calls something that runs code of the project. An error counts like one in a component. */
function runs(call: () => boolean): boolean {
  try {
    return call();
  } catch (error) {
    thrown ??= { error };
    return true;
  }
}
/** First the sizes, and only when they are at rest, what is in view. https://html.spec.whatwg.org/multipage/webappapis.html#update-the-rendering */
const observerStep = (frame: number): boolean => (!isTellingViews() && resizeStep(frame)) || intersectionStep(frame);
function fail(...found: Diagnostic[]): Result {
  collect();
  if (done !== null) return compareAgain(null);
  const error = thrown?.error;
  const stack = error instanceof Error ? stackOf(error) : null;
  finished = true;
  reportCaughtNames([...diagnostics, ...found]);
  const earlier = order?.soFar ?? [];
  if (order !== null) {
    broken = new Error("An earlier frame has failed, and later ones would need it. Load the bundle again.");
    order = null;
    for (const one of diagnostics.splice(0)) addNew(earlier, one);
  }
  unmount(); // React has dropped the tree, or its state cannot be trusted.
  return { status: "failed", diagnostics: [...problemsWhileLoading(), ...earlier, ...diagnostics, ...found], stack };
}

/**
 * The next request starts from a fresh tree if this one could show in it. After a caught error React keeps what was shown instead.
 * A tree that stays would not set a timer, add a font or open a hold again, but the next frame does if it is rendered alone.
 */
function leaveIfChanged({ caught }: Mount): void {
  if (caught || hasChanges() || diagnostics.some(({ severity }) => severity === "error")) unmount();
}

const fontName = ({ family, weight, style }: FontRequest) => `font ${family} ${weight} ${style}`;
function waiting(on: string[], fonts: FontRequest[]): Result {
  // The host must settle the fonts before it polls again. If it never does, asking again would go on forever.
  if (fonts.length > 0 && unanswered) {
    return fail(...fonts.map((font) => problem("fontFailed", fontName(font), `the renderer was asked for ${font.url} and gave no answer`, "This is a fault in the renderer and not in the project. Please report it.")));
  }
  unanswered = fonts.length > 0;
  return { status: "waiting", on, fonts };
}
function settle(id: number, error: string | null): void {
  check();
  // A late answer for a font that nobody waits for any more is not the one that poll() needs.
  if (settleFont(id, error)) unanswered = false;
}

/** To be called when the host has run all promise jobs and, if the last answer listed fonts, has settled at least one of them. */
function poll(): Result {
  check();
  videoTime?.leaveWait();
  if (!finished && request && leaving) {
    // The host has run the promise jobs that were left.
    leaving = false;
    forget();
    begin(request);
    return waiting([], []);
  }
  if (!finished && request && stillLoading) {
    keepNoted();
    const fonts = pendingFonts();
    if (fonts.length === 0 && !fireLoad()) begin(request);
    return waiting(["the project, which is still loading", ...fonts.map(fontName)], fonts);
  }
  if (finished || !request || !mounted) throw new Error("There is no open request. Call start() first.");
  if (order !== null && videoTime!.isAnimating && thrown === null) {
    const { isBetween } = order;
    runs(() => (isBetween ? videoTime!.before() : videoTime!.at()));
    return waiting([], []);
  }
  if (order !== null && (isTelling() || isTellingViews()) && thrown === null) {
    const { frame } = order;
    runs(() => observerStep(frame));
    return waiting([], []);
  }
  const before = commitCount();
  settles &&= finishReactWork();
  collect();
  if (!settles) return fail(problem("neverSettles", "component", "it changes its own state without end", "Check the effects that set state."));
  if (thrown) {
    const { error, name } = thrown;
    if (refusalOf(error) !== null || wasCancelled()) return fail();
    return fail(missingBrowserPart(error) ?? problem("componentFailed", "component", `it threw an error: ${errorText(error)}`, name ? `It happened in a component named ${name}.` : ""));
  }
  if (wasCancelled()) return fail();
  if (order !== null) {
    const tooMuch = videoTime!.tooMuch();
    if (tooMuch !== null) return fail(tooMuch);
    const { mount } = mounted;
    if (runs(() => retryPutOff(mount))) return waiting([], pendingFonts());
    if (order.isBetween) {
      if (!runs(() => videoTime!.before())) {
        order.isBetween = false;
        toFirstRandom = keepRandom();
        render(request, order.frame);
      }
      return waiting([], pendingFonts());
    }
  }

  const tops = find(mounted.mount.container, request.kind === "list" ? LISTED : STAGE);
  const wanted = request.kind === "frame" ? (order?.frame ?? request.frame) : 0;
  // While a component is loading, React commits nothing, keeps the last frame, or shows the fallback of a <Suspense>.
  const isLoading = commitCount() === mounted.commits || mounted.mount.isWaiting() || (request.kind === "frame" && tops.some((stage) => stage.props["frame"] !== wanted));
  const fonts = pendingFonts();
  const on = [...openHolds(), ...fonts.map(fontName), ...(isLoading ? ["a component that is loading"] : [])];
  // Whatever React has just done may have started a promise.
  if (commitCount() !== before) return waiting(on, fonts);
  if (on.length > 0) frameStillWaits();
  // What the frame waits for may be the call of an observer. With a font or a component on its way, there is no layout to look at yet.
  if (order !== null && on.length > 0 && fonts.length === 0 && !isLoading) {
    const { frame } = order;
    if (runs(() => observerStep(frame))) return waiting(on, []);
  }
  try {
    const goesOn = () => {
      if (videoTime !== null) return on.length > 0 && (fonts.length > 0 || videoTime.early());
      return on.length === 0 ? fireShortTimer() : fonts.length > 0 || fireNextTimer();
    };
    if (goesOn()) return waiting(on, fonts);
  } catch (error) {
    thrown = { error };
    return poll();
  }
  if (on.length > 0) {
    return fail(...on.map((name) => problem("neverContinued", name, "the frame waits for this, and nothing is left that could finish it within 30 seconds or 2000 timers", "Call continueRender() with the handle, also after an error.")));
  }

  if (request.kind === "list") {
    const compositions = tops.map((top) => top.props["info"] as CompositionInfo);
    finished = true;
    for (const found of mounted.mount.removedProblems()) addNew(diagnostics, found);
    diagnostics.push(...dropTimers());
    reportCaughtNames(diagnostics);
    leaveIfChanged(mounted.mount);
    return { status: "compositions", compositions, diagnostics: [...problemsWhileLoading(), ...diagnostics, ...repeated(compositions)] };
  }
  const [stage] = tops;
  const { composition, frame } = request;
  const named = `composition "${composition}"`;
  if (!stage) return fail(problem("badComposition", named, "the project has no composition with this id", "Check the id. Upper and lower case matter."));
  if (tops.length > 1) return fail(problem("badComposition", named, "more than one composition has this id", "Give each one its own id."));
  const { durationInFrames, fps } = stage.props["info"] as CompositionInfo;
  if (!(Number.isInteger(frame) && frame >= 0 && frame < durationInFrames)) return fail(problem("badComposition", named, `it has no frame ${frame}`, `Use a frame from 0 to ${durationInFrames - 1}.`));

  try {
    // Before the clock goes on, so that every frame hears them, whichever frames are asked for.
    if (sendPageEvents(mounted.mount, stage)) return waiting([], []);
  } catch (error) {
    thrown = { error };
    return poll();
  }
  if (done !== null) return compareAgain(pictureOf(stage.children));
  if (order !== null) {
    if (frame >= MOST_FRAMES_IN_ORDER) return fail(problem("tooLate", named, `frame ${frame} would need all frames before it, because the time follows the video, and that works only for the first ${MOST_FRAMES_IN_ORDER}`, "Make the video shorter. If the project does not use the time, render it without this."));
    videoTime!.endWait();
    if (runs(() => videoTime!.at())) return waiting([], pendingFonts());
    const now = order.frame;
    if (runs(() => observerStep(now))) return waiting([], pendingFonts());
    if (order.frame < frame && !(Number.isFinite(fps) && fps > 0)) {
      // Nothing of the project runs in it, and there is no time to go through. It shows only what is wrong with it.
      order.frame = frame;
      render(request, frame);
      return waiting([], []);
    }
    if (order.frame < frame) {
      videoTime!.goTo(++order.frame, fps);
      callsBegin();
      order.isBetween = true;
      return waiting([], []);
    }
  }

  const { bytes, problems } = scene.message(frame, stage);
  if (bytes === null) {
    broken = new Error("A message was too large to send, so later ones would build on a tree that the host does not have. Load the bundle again.");
    return fail(problem("tooLarge", named, `the changes in frame ${frame} do not fit in one message`, "Use fewer elements."));
  }
  finished = true;
  if (order !== null) {
    // In the order in which they came, also if this is the first frame that anybody asked for.
    diagnostics = [];
    for (const found of order.soFar) addNew(diagnostics, found);
  }
  const fontsToUse = addedFonts();
  for (const { font, added, by, failedIn } of missingFonts()) {
    if (!couldUse(stage, [font.family])) continue;
    if (order !== null && failedIn === null) continue; // The frames before are always the same ones.
    const what = failedIn !== null ? `this font could not be read in ${failedIn}, and no component asked for it again in this frame` : `a component ${added ? "added" : "asked for"} this font in ${by} but not in this frame`;
    diagnostics.push(problem("fontForgotten", `font ${font.family}`, `${what}, which could use it, so the text could depend on the frames before`, `${failedIn !== null ? "Check that the file is in public/ and is a TrueType font. " : ""}Load the font at the top of a module, outside the components.`));
  }
  for (const found of [...mounted.mount.motionProblems(), ...mounted.mount.removedProblems()]) addNew(diagnostics, found);
  if (order === null) diagnostics.push(...dropTimers());
  reportCaughtNames(diagnostics);
  if (order === null) {
    if (heard.size > 0) return renderAgain({ status: "frame", bytes, fonts: fontsToUse, diagnostics: [...diagnostics, ...problems] }, stage);
    leaveIfChanged(mounted.mount);
  }
  return { status: "frame", bytes, fonts: fontsToUse, diagnostics: [...problemsWhileLoading(), ...diagnostics, ...problems] };
}

const repeated = (compositions: CompositionInfo[]) =>
  [...new Set(compositions.map(({ id }) => id).filter((id, index, ids) => ids.indexOf(id) !== index))].map((id) => problem("badComposition", `composition "${id}"`, "more than one composition has this id", "Give each one its own id."));

export const engine = { version: 0, fireLoadTimer: () => (check(), fireLoad()), start, poll, settleFont: settle } as const;
export type Engine = typeof engine;
