// The interface between the JavaScript engine's host and a bundle. The README describes how a host uses it.
import { createElement, type ReactElement } from "react";
import { type CompositionInfo, Playhead, rootComponent, Selected } from "./composition.ts";
import { openHolds, resetHolds, wasCancelled } from "./delay.ts";
import { addedFonts, beginEvaluating, dropTimers, failedFonts, fireLoadTimer, fireNextTimer, type FontRequest, keepNoted, pendingFonts, problemsWhileLoading, settleFont } from "./environment.ts";
import { type Diagnostic, errorText, problem, Refusal, takeNoted } from "./problem.ts";
import { commitCount, finishReactWork, Mount } from "./reconciler.ts";
import { find, LISTED, Scene, STAGE } from "./tree.ts";

export type Request = { kind: "list" } | { kind: "frame"; composition: string; /** A JSON object. */ props: string; frame: number };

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
let messageLost = false;
let selected: { id: string; props: Record<string, unknown> } | null = null;
let rootElement: ReactElement | null = null;
let thrown: { error: unknown } | null = null;
let diagnostics: Diagnostic[] = [];
let finished = true;
let settles = true;
/** The project has asked for fonts while it loaded. Nothing is rendered until they are settled and what waits for them has run. */
let stillLoading = false;
let loaded = false;
/** The host has been given fonts, and has not settled any of them yet. */
let unanswered = false;

function unmount() {
  if (!mounted) return;
  mounted.mount.render(null);
  finishReactWork();
  mounted = null;
  resetHolds(false);
  dropTimers();
  takeNoted(); // The frame is over, so what a clean-up function did changes nothing.
}

/** True for every frame, so reported with every frame. */
const lasting = () => [...problemsWhileLoading(), ...failedFonts()];

function collect() {
  for (const found of takeNoted()) {
    const text = JSON.stringify(found);
    if (!diagnostics.some((known) => JSON.stringify(known) === text)) diagnostics.push(found);
  }
}

/** Begins a request. Then run the engine's promise jobs and call poll(). */
function start(next: Request): void {
  request = next;
  diagnostics = [];
  thrown = null;
  unanswered = false;
  stillLoading ||= !loaded && pendingFonts().length > 0;
  if (stillLoading) finished = false;
  else begin(next);
}
/** Loading is over, and the first render begins. */
function begin(next: Request): void {
  stillLoading = false;
  loaded = true;
  finished = true; // Until nothing below can throw any more.
  beginEvaluating();
  const Root = rootComponent();
  if (Root === null) throw new Error("The project has not called registerRoot() yet. Run the engine's promise jobs first.");
  if (messageLost) throw new Error("A message was too large to send, so later ones would build on a tree that the host does not have. Load the bundle again.");
  finished = false;
  const key = next.kind === "list" ? "" : JSON.stringify([next.composition, next.props]);
  if (mounted?.key !== key) {
    unmount();
    resetHolds(true);
    mounted = { key, mount: new Mount((error) => (thrown ??= { error })), commits: commitCount() };
    selected = next.kind === "list" ? null : { id: next.composition, props: JSON.parse(next.props) as Record<string, unknown> };
    rootElement = createElement(Root);
  }
  diagnostics = [];
  thrown = null; // Also what a clean-up function has thrown just now.
  mounted.mount.render(createElement(Playhead.Provider, { value: next.kind === "list" ? 0 : next.frame }, createElement(Selected.Provider, { value: selected }, rootElement)));
  settles = finishReactWork();
}
function fail(...found: Diagnostic[]): Result {
  collect();
  const { error } = thrown ?? {};
  const stack = error instanceof Error ? (error.stack ?? null) : null;
  finished = true;
  unmount(); // React has dropped the tree, or its state cannot be trusted.
  return { status: "failed", diagnostics: [...lasting(), ...diagnostics, ...found], stack };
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
  settleFont(id, error);
  unanswered = false;
}

function poll(): Result {
  if (!finished && request && stillLoading) {
    keepNoted();
    const fonts = pendingFonts();
    if (fonts.length === 0 && !fireLoadTimer()) begin(request);
    return waiting(["the project, which is still loading", ...fonts.map(fontName)], fonts);
  }
  if (finished || !request || !mounted) throw new Error("There is no open request. Call start() first.");
  const before = commitCount();
  settles &&= finishReactWork();
  collect();
  if (!settles) return fail(problem("neverSettles", "component", "it changes its own state without end", "Check the effects that set state."));
  if (thrown) {
    const { error } = thrown;
    if (error instanceof Refusal || wasCancelled()) return fail();
    return fail(problem("componentFailed", "component", `it threw an error: ${errorText(error)}`, ""));
  }
  if (wasCancelled()) return fail();

  const tops = find(mounted.mount.container, request.kind === "list" ? LISTED : STAGE);
  const wanted = request.kind === "frame" ? request.frame : 0;
  // While a component is loading, React commits nothing, keeps the last frame, or shows the fallback of a <Suspense>.
  const isLoading = commitCount() === mounted.commits || mounted.mount.isWaiting() || (request.kind === "frame" && tops.some((stage) => stage.props["frame"] !== wanted));
  const fonts = pendingFonts();
  const on = [...openHolds(), ...fonts.map(fontName), ...(isLoading ? ["a component that is loading"] : [])];
  // Whatever React has just done may have started a promise.
  if (commitCount() !== before) return waiting(on, fonts);
  if (on.length > 0) {
    try {
      if (fonts.length > 0 || fireNextTimer()) return waiting(on, fonts);
    } catch (error) {
      thrown = { error };
      return poll();
    }
    return fail(...on.map((name) => problem("neverContinued", name, "the frame waits for this, and nothing is left that could finish it within 30 seconds or 2000 timers", "Call continueRender() with the handle, also after an error.")));
  }

  if (request.kind === "list") {
    const compositions = tops.map((top) => top.props["info"] as CompositionInfo);
    finished = true;
    diagnostics.push(...dropTimers());
    return { status: "compositions", compositions, diagnostics: [...lasting(), ...diagnostics, ...repeated(compositions)] };
  }
  const [stage] = tops;
  const { composition, frame } = request;
  const named = `composition "${composition}"`;
  if (!stage) return fail(problem("badComposition", named, "the project has no composition with this id", "Check the id. Upper and lower case matter."));
  if (tops.length > 1) return fail(problem("badComposition", named, "more than one composition has this id", "Give each one its own id."));
  const { durationInFrames } = stage.props["info"] as CompositionInfo;
  if (!(Number.isInteger(frame) && frame >= 0 && frame < durationInFrames)) return fail(problem("badComposition", named, `it has no frame ${frame}`, `Use a frame from 0 to ${durationInFrames - 1}.`));

  const { bytes, problems } = scene.message(frame, stage);
  if (bytes === null) {
    messageLost = true;
    return fail(problem("tooLarge", named, `the changes in frame ${frame} do not fit in one message`, "Use fewer elements."));
  }
  finished = true;
  diagnostics.push(...dropTimers());
  // After a caught error React keeps what was shown instead, so the next frame starts from a fresh tree.
  if (mounted.mount.caught || diagnostics.some(({ severity }) => severity === "error")) unmount();
  return { status: "frame", bytes, fonts: addedFonts(), diagnostics: [...lasting(), ...diagnostics, ...problems] };
}

const repeated = (compositions: CompositionInfo[]) =>
  [...new Set(compositions.map(({ id }) => id).filter((id, index, ids) => ids.indexOf(id) !== index))].map((id) => problem("badComposition", `composition "${id}"`, "more than one composition has this id", "Give each one its own id."));

export const engine = { version: 0, fireLoadTimer, start, poll, settleFont: settle } as const;
export type Engine = typeof engine;
