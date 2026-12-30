// Audio, Html5Audio, and Audio of @remotion/media. They draw nothing. Each one that is heard becomes a record in the message, as
// docs/contracts/scene-ops.md describes it. The mixer knows nothing about components, so everything that differs between them is here.
import { createElement, type ReactNode, useContext } from "react";
import { problem } from "./problem.ts";
import { sourceOf } from "./sources.ts";
import type { Heard } from "./heard.ts";
import { frameOfRound } from "./sound-round.ts";
import { Clock, report, Timed, type TimingProps, useVideoConfig } from "./timeline.ts";
import { SOUND } from "./tree.ts";
import type { SoundRecord } from "./wire.ts";

/** The largest frame that a record can name. */
const MOST_FRAMES = 4294967295;
const isFrame = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= MOST_FRAMES;

type Given = Record<string, unknown>;

function Sound({ given, isHtml5 }: { given: Given; isHtml5: boolean }): ReactNode {
  const { at, start, frozen, end, shownFrom = 0 } = useContext(Clock) ?? outside();
  const { durationInFrames: shownFor, fps } = useVideoConfig();
  const source = sourceOf(given);
  const { src, muted, loop, volume, playbackRate, preservePitch, toneFrequency, audioStreamIndex, durationInFrames } = given;
  if (typeof src !== "string" || src === "") return report(problem("audio", "Audio", 'it needs a "src"', "Give it the address of a sound file.", source));
  // Recorded: a sound in a frozen Sequence is silent, in both components.
  if (muted || frozen) return null;

  const problems: ReactNode[] = [];
  const stop = (prop: string, message: string, fix: string) => void problems.push(report(problem("soundSetting", `<Audio ${prop}>`, message, fix, source), prop));

  // Docs, trimming and html5-audio: all of these count frames of the file at normal speed, in the composition's frame rate.
  const [before, after] = [given["trimBefore"] ?? given["startFrom"] ?? 0, given["trimAfter"] ?? given["endAt"]];
  const isOld = given["startFrom"] != null || given["endAt"] != null;
  if (isOld && !isHtml5) stop("startFrom", "this component does not have startFrom and endAt", "Use trimBefore and trimAfter.");
  else if (isOld && (given["trimBefore"] != null || given["trimAfter"] != null)) stop("startFrom", "startFrom and endAt cannot be used together with trimBefore and trimAfter", "Use only trimBefore and trimAfter.");
  let trimStart = 0;
  if (isFrame(before)) trimStart = before;
  else stop("trimBefore", `it must be a number of frames from 0, but it is ${String(before)}`, "Check the value.");
  let trimEnd = Infinity;
  if (after != null && after !== Infinity) {
    if (isFrame(after) && after > trimStart) trimEnd = after;
    else stop(isOld ? "endAt" : "trimAfter", `it must be a number of frames above the ${trimStart} that are cut from the start, but it is ${String(after)}`, "Check both values.");
  }
  // Docs, media/audio: counted from trimBefore, and the shorter range wins.
  if (durationInFrames != null && durationInFrames !== Infinity) {
    if (isFrame(durationInFrames) && durationInFrames > 0 && trimStart + durationInFrames <= MOST_FRAMES) trimEnd = Math.min(trimEnd, trimStart + durationInFrames);
    else stop("durationInFrames", `it must be a number of frames above 0, but it is ${String(durationInFrames)}`, "Check the value.");
  }

  let rate = 1;
  if (typeof playbackRate === "function") stop("playbackRate", "a speed that changes is not supported", "Give it one number for the whole sound.");
  else if (playbackRate != null) {
    if (typeof playbackRate === "number" && playbackRate > 0 && playbackRate < Infinity) rate = playbackRate;
    else stop("playbackRate", `it must be a number above 0, but it is ${String(playbackRate)}`, "Check the value.");
  }
  // A number that changes from frame to frame is found by the render command, which has the records of all frames.
  // Docs: Html5Audio keeps the pitch unless told otherwise, and Audio of @remotion/media does not.
  if (rate !== 1 && (isHtml5 ? preservePitch !== false : preservePitch === true)) stop("preservePitch", "another speed with the same pitch is not supported", "Set preservePitch={false}. The pitch then changes with the speed.");
  if (toneFrequency != null && toneFrequency !== 1) stop("toneFrequency", "another pitch is not supported", "Remove it, and change the pitch in the sound file.");
  if (audioStreamIndex != null && audioStreamIndex !== 0) stop("audioStreamIndex", "only the first sound of a file can be used", "Remove it, and make a file with only this sound.");

  // Recorded: a sound that begins between two frames is heard from the next one, and misses what came before it. A begin that only
  // rounding keeps off a frame counts as being on it. See Timed. `missed` comes from the begin, so that it is the same in each frame.
  const firstFrame = Math.ceil(start - 1e-6);
  const localFrame = Math.max(0, Math.round(at - firstFrame));
  const missed = Math.max(0, firstFrame - start) * rate;
  if (missed > 1e-6) {
    if (loop) stop("loop", "a sound that repeats has to begin on a whole frame", "Use whole numbers for the begin of the <Sequence> around it.");
    else trimStart += missed;
  }
  // Recorded: Audio of @remotion/media ends between two frames, and Html5Audio after the last one.
  if (!isHtml5 && !loop && end !== undefined && Math.abs(end - Math.round(end)) > 1e-6) trimEnd = Math.min(trimEnd, trimStart + (end - firstFrame) * rate);
  if (!loop && localFrame * rate >= trimEnd - trimStart) return problems.length > 0 ? problems : null;

  // The whole file can be in such an address, and it would be in the message of every frame.
  const asset = /^data:/i.test(src) ? "data:" : src;
  const behavior = (isHtml5 ? null : given["loopBehavior"]) ?? given["loopVolumeCurveBehavior"] ?? "repeat";
  if (behavior !== "repeat" && behavior !== "extend") stop("loopBehavior", `it must be "repeat" or "extend", but it is ${String(behavior)}`, "Check the value.");
  let gain: unknown = volume ?? 1;
  if (typeof gain === "function") {
    // Recorded: it counts from the first frame that is heard, also where useCurrentFrame() does not. A begin between two frames counts.
    let frame = Math.max(0, at - shownFrom);
    if (loop && behavior === "repeat") {
      const extend = 'Set loopVolumeCurveBehavior="extend". The function then gets the frame since the sound began.';
      if (rate !== 1 && (trimStart !== 0 || trimEnd !== Infinity || shownFrom !== start)) {
        // Nobody has recorded which frame it gets there. A wrong one would change the volume without a word.
        stop("volume", "a function for the volume of a sound that repeats with another speed is not supported yet if it has a trim or is first heard in the middle", extend);
        frame = NaN;
      } else {
        const found = frameOfRound(asset, localFrame, { fps, rate, trimStart, trimEnd });
        // Recorded: a first round that begins in the middle counts from where it is first heard, and the next one from its start.
        // The frame of the round is that of the sound only in the first round. For a later one that was not recorded.
        if ("frame" in found && (found.frame <= frame || found.frame === localFrame)) frame = Math.min(frame, found.frame);
        else {
          if ("frame" in found) stop("volume", "a function for the volume of a sound that is first heard in the middle of a later round is not supported yet", extend);
          else if ("problem" in found) problems.push(report({ ...found.problem, severity: "error", source }, "file"));
          else stop("volume", `a function for the volume of a sound that repeats gets the frame of the round, and ${found.why}`, extend);
          frame = NaN;
        }
      }
    }
    // Without a frame there is a report, and the function is not called.
    gain = Number.isNaN(frame) ? 1 : (gain as (frame: number) => unknown)(frame);
  }
  if (!(typeof gain === "number" && gain >= 0 && gain < Infinity)) {
    stop("volume", `it must be a number from 0, but it is ${String(gain)}`, "Check the value.");
    gain = 1;
  }

  const record: SoundRecord = {
    source,
    asset,
    localFrame,
    volume: gain as number,
    // Recorded with Remotion 4.0.550: a file with one channel is 3 dB quieter in Html5Audio.
    monoVolume: isHtml5 ? 0.7071 : 1,
    playbackRate: rate,
    looped: !!loop,
    trimStart,
    trimEnd: trimEnd === Infinity ? null : trimEnd,
  };
  // Recorded: with the same start, trim and length. A sound that is one frame later or ends earlier is another one.
  const key = `${isHtml5} ${Math.round((at - localFrame) * 1000)} ${trimStart} ${trimEnd} ${shownFor} ${rate} ${!!loop} ${src}`;
  const heard: Heard = { record, key, keepsLast: !isHtml5 };
  return [createElement(SOUND, { key: "sound", heard }), ...problems];
}

function outside(): never {
  throw new Error("<Audio> only works inside the component of a <Composition>.");
}

/** Docs, html5-audio: this is what `Audio` of the package `remotion` was called later. */
export function Html5Audio(props: object): ReactNode {
  // Recorded: `from` does nothing here, and the docs do not list it.
  return createElement(Sound, { given: props as Given, isHtml5: true });
}

/** `Audio` of the package `@remotion/media`. */
export function MediaAudio(props: object): ReactNode {
  const { from, freeze, hidden } = props as TimingProps;
  const sound = createElement(Sound, { given: props as Given, isHtml5: false });
  if (from === undefined && freeze == null && !hidden) return sound;
  return createElement(Timed, { timing: { ...(from !== undefined && { from }), ...(freeze != null && { freeze }), ...(hidden && { hidden }) } }, sound);
}
