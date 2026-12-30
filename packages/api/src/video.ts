// OffthreadVideo, Html5Video, and Video of @remotion/media. Each says which time of its file it shows, as docs/contracts/video.md
// describes it. Nothing here opens the file. What is written here as documented is from the public pages of the three components.
import { createElement, type CSSProperties, type ReactNode, type Ref, useContext, useState } from "react";
import { problem } from "./problem.ts";
import { Sound } from "./sound.ts";
import { rememberSource, sourceOf } from "./sources.ts";
import { Clock, NO_EFFECT, report, Timed, type TimingProps, useVideoConfig } from "./timeline.ts";
import { rememberVideo } from "./video-time.ts";

interface Kind {
  name: string;
  /** Docs: what each of them is on the page. */
  tag: "canvas" | "img" | "video";
  rule: 1 | 2 | 3;
}
const MEDIA: Kind = { name: "Video", tag: "canvas", rule: 1 };
const OFFTHREAD: Kind = { name: "OffthreadVideo", tag: "img", rule: 2 };
const HTML5: Kind = { name: "Html5Video", tag: "video", rule: 3 };

/** The contract's limit for the time without a loop, in seconds. Up to it, the time is exact to less than 1 ns. */
const MOST_SECONDS = 500_000;
/** Closer than this to the end of a round, in seconds, is its end. */
const SEAM = 1e-9;
const FITS = ["contain", "cover", "fill", "none", "scale-down"];

type Given = Record<string, unknown>;

/** Followed below. */
const FOLLOWED = ["src", "trimBefore", "trimAfter", "startFrom", "endAt", "durationInFrames", "playbackRate", "loop"];
/** Only for the sound, so it does not matter for a muted clip. sound.ts reads them for the others. */
const FOR_SOUND = ["muted", "volume", "preservePitch", "toneFrequency", "audioStreamIndex", "loopBehavior", "loopVolumeCurveBehavior", "useWebAudioApi", "allowAmplificationDuringRender"];
/** How a browser loads and plays the file, or what a player and the Studio do. The renderer reads the file itself, and reports one that it cannot read. */
const FOR_LOADING = [
  "acceptableTimeShiftInSeconds", "pauseWhenBuffering", "delayRenderTimeoutInMilliseconds", "delayRenderRetries", "onError", "onAutoPlayError", "crossOrigin", "credentials", "requestInit",
  "disallowFallbackToOffthreadVideo", "fallbackOffthreadVideoProps", "maxCanvasSinkFrameSize", "effectsOutputSize", "logLevel", "preload", "playsInline",
];
const LEFT_OUT = new Set([...FOLLOWED, ...FOR_SOUND, ...FOR_LOADING, ...NO_EFFECT]);
/** Docs, html5-video: every prop of a <video> goes to the element, apart from these. */
const NOT_FORWARDED = ["autoPlay", "controls"];
/** What only Video of @remotion/media has. */
const OF_MEDIA = ["from", "freeze", "hidden", "objectFit"];

/** Props that would change the picture, with the values that do not. */
const NOT_YET: Record<string, readonly unknown[]> = {
  effects: [],
  onVideoFrame: [],
  headless: [false],
  debugOverlay: [false],
  transparent: [false],
  toneMapped: [true],
  cropLeft: [0],
  cropRight: [0],
  cropTop: [0],
  cropBottom: [0],
};

const isPositive = (value: unknown): value is number => typeof value === "number" && value > 0 && value < Infinity;

function Clip({ given, kind }: { given: Given; kind: Kind }): ReactNode {
  const clock = useContext(Clock);
  const source = sourceOf(given);
  const { src, trimBefore, trimAfter, startFrom, endAt, durationInFrames, playbackRate, loop, muted } = given;
  // In a box, because useState would call a function.
  const [first] = useState(() => ({ rate: playbackRate ?? 1 }));
  const problems: ReactNode[] = [];
  const stop = (prop: string, message: string, fix: string) => void problems.push(report(problem("componentProp", `<${kind.name} ${prop}>`, message, fix, source), `${prop} ${problems.length}`));

  if (typeof src !== "string" || src === "") stop("src", 'it needs a "src"', "Give it the address of a video file.");
  const attributes: Given = { src };
  for (const [name, value] of Object.entries(given)) {
    if (name in NOT_YET) {
      if (value != null && !NOT_YET[name]!.includes(value) && !(Array.isArray(value) && value.length === 0)) stop(name, "this prop is not supported yet", "Remove it.");
    } else if ((OF_MEDIA.includes(name) && kind === MEDIA) || (NOT_FORWARDED.includes(name) && kind === HTML5)) continue;
    else if (name === "from" && value !== undefined) stop(name, "this component does not have it", "Put the clip into a <Sequence from={…}>.");
    else if (!LEFT_OUT.has(name)) attributes[name] = value;
  }

  let rate = 1;
  // Another number than in an earlier frame of this worker. The time in the file is that of one speed from the start on.
  if (typeof playbackRate === "function" || !Object.is(playbackRate ?? 1, first.rate)) stop("playbackRate", "a speed that changes is not supported", "Give it one number for the whole clip.");
  else if (isPositive(playbackRate)) rate = playbackRate;
  else if (playbackRate != null) stop("playbackRate", `it must be a number above 0, but it is ${String(playbackRate)}`, "Check the value.");

  // Docs, trimming: all of these count frames of the file at normal speed, in the composition's frame rate. startFrom and endAt are the old names.
  if (startFrom != null || endAt != null) {
    if (kind === MEDIA) stop("startFrom", "this component does not have startFrom and endAt", "Use trimBefore and durationInFrames.");
    else if (trimBefore != null || trimAfter != null) stop("startFrom", "startFrom and endAt cannot be used together with trimBefore and trimAfter", "Use only trimBefore and durationInFrames.");
  }
  const [cut, until] = [trimBefore ?? startFrom ?? 0, trimAfter ?? endAt ?? Infinity];
  let before = 0;
  if (cut === 0 || isPositive(cut)) before = cut;
  else stop("trimBefore", `it must be a number of frames from 0, but it is ${String(cut)}`, "Check the value.");
  let length = Infinity;
  if (until !== Infinity) {
    if (!(isPositive(until) && until > before)) stop("trimAfter", `it must be a number of frames above the ${before} that are cut from the start, but it is ${String(until)}`, "Check both values.");
    // Documented only for a clip that is shown once.
    else if (loop) stop("trimAfter", "it is not supported together with loop", `Use durationInFrames={${until - before}} instead.`);
    else length = until - before;
  }
  if (isPositive(durationInFrames)) length = Math.min(length, durationInFrames); // Docs, media/video: the shorter range is used.
  else if (durationInFrames != null && durationInFrames !== Infinity) stop("durationInFrames", `it must be a number of frames above 0, but it is ${String(durationInFrames)}`, "Check the value.");

  if (loop && kind === OFFTHREAD) stop("loop", "this component does not have it", "Use Video of @remotion/media, or put the clip into a <Loop>.");

  let fit = 0;
  const timing: TimingProps = {};
  if (kind === MEDIA) {
    const { from, freeze, hidden, objectFit = "contain" } = given as TimingProps & { objectFit?: unknown };
    fit = FITS.indexOf(objectFit as string) + 1;
    if (fit === 0) stop("objectFit", `it must be one of ${FITS.join(", ")}, but it is ${String(objectFit)}`, "Check the value.");
    // The documentation does not say whether the frame counts before or after the trim and the speed.
    if (freeze != null && (before > 0 || rate !== 1 || loop)) stop("freeze", "it is not supported together with trimBefore, playbackRate or loop", "Put the clip into a <Sequence freeze={…}>.");
    Object.assign(timing, from !== undefined && { from }, freeze != null && { freeze }, hidden && { hidden });
  }
  // Not recorded: what the original shows there, the first picture or nothing. Without a freeze nobody gets to a frame before 0.
  const own = clock ? clock.at - clock.start : 0;
  if (clock?.frozen && !timing.hidden && own < Math.min(0, timing.from ?? 0) - 1e-6) {
    const fix = "Freeze the Sequence at a frame from 0, or take the clip out of it.";
    problems.push(report(problem("componentProp", `<${kind.name}>`, `it is in a Sequence that is frozen at frame ${own}, and what a clip shows before frame 0 is not known`, fix, source), "frozen"));
  }
  if (problems.length > 0) return problems;
  if (!loop && length < Infinity) timing.durationInFrames = length / rate;

  const picture = createElement(Picture, { key: "picture", given, kind, attributes, rate, before, length, repeats: !!loop, fit });
  // Until there is a mixer for it, the render command says that the sound of this clip is missing.
  const sound = muted ? null : createElement(Sound, { key: "sound", given, isHtml5: kind !== MEDIA, name: kind.name });
  // Always in this form. React would make the element of the page anew if `muted` or a time changed it.
  return createElement(Timed, { timing }, [sound, picture]);
}

interface PictureProps {
  given: Given;
  kind: Kind;
  attributes: Given;
  rate: number;
  before: number;
  /** Frames of the file that are shown, or of one round. Infinity if the project did not say. */
  length: number;
  repeats: boolean;
  fit: number;
}

/** The operations and their order are those of the contract, because each of them rounds. */
function Picture({ given, kind, attributes, rate, before, length, repeats, fit }: PictureProps): ReactNode {
  const { at, start } = useContext(Clock)!;
  const { fps } = useVideoConfig();
  const source = sourceOf(given);
  // Timed lets a clip begin on a frame that rounding puts just before it.
  const passed = Math.max(0, at - start) * rate;
  if (!((before + passed) / fps <= MOST_SECONDS)) {
    return report(problem("componentProp", `<${kind.name}>`, `this frame would be more than ${MOST_SECONDS} seconds into the clip`, "Check trimBefore, playbackRate and the length of the composition.", source));
  }
  const inFrames = repeats && length < Infinity;
  let position = before + passed;
  if (inFrames) {
    const rest = passed % length;
    position = before + ((length - rest) / fps < SEAM ? 0 : rest);
  }
  const time = position / fps;
  const roundFrom = repeats ? before / fps : 0;
  const roundLength = inFrames ? length / fps : 0;
  if (inFrames && !(roundLength > SEAM && time < roundFrom + roundLength)) {
    return report(problem("componentProp", `<${kind.name} durationInFrames>`, `a round of ${length} frames is too short`, "Check the value.", source));
  }
  const element = createElement(kind.tag, attributes);
  rememberSource(element.props, source);
  rememberVideo(element.props, { time, rule: kind.rule, loop: inFrames ? 1 : repeats ? 2 : 0, roundFrom, roundLength, fit, fps: kind === HTML5 ? fps : 0 });
  return element;
}

export interface VideoProps {
  src: string;
  style?: CSSProperties;
  className?: string;
  ref?: Ref<unknown>;
  muted?: boolean;
  trimBefore?: number;
  trimAfter?: number;
  durationInFrames?: number;
  playbackRate?: number;
  [prop: string]: unknown;
}

export const OffthreadVideo = (props: VideoProps): ReactNode => createElement(Clip, { given: props, kind: OFFTHREAD });
/** Docs, html5-video: this is what `Video` of the package `remotion` was called later. */
export const Html5Video = (props: VideoProps): ReactNode => createElement(Clip, { given: props, kind: HTML5 });
/** `Video` of the package `@remotion/media`. */
export const MediaVideo = (props: VideoProps): ReactNode => createElement(Clip, { given: props, kind: MEDIA });
