// Which frame of its round a sound that repeats is in. The mixer computes the rounds in the same way, by docs/contracts/audio-timeline.md.
import { soundLength } from "./host.ts";

/** What the host says about a file that has no length. Its code and texts are those that the mixer would give. */
export interface FileProblem {
  code: string;
  feature: string;
  message: string;
  fix: string;
}
type Answer = { frame: number } | { problem: FileProblem } | { why: string };

const { abs, ceil, floor, max, min, round } = Math;
const { parse } = JSON;
const isText = (value: unknown): value is string => typeof value === "string";

/** Samples of the file in one frame. A rate such as 29.97 stands for 30000 / 1001, as for the renderer. */
function perFrame(fps: number, fileRate: number): number {
  const exact = (ceil(fps) * 1000) / 1001;
  return fileRate / (fps !== floor(fps) && abs(exact - fps) < 0.0005 ? exact : fps);
}

/** The trims are in frames of the file at normal speed. `trimEnd` can be Infinity. */
export interface Rounds {
  fps: number;
  rate: number;
  trimStart: number;
  trimEnd: number;
}
const inLoop = (message: string, fix: string, prop = "loop") => ({ problem: { code: "BV7003", feature: `<Audio ${prop}>`, message, fix } });

/**
 * In frames of the film, also at another speed, and with its fraction. Recorded: in a file of 31.25 frames, frame 32 is 0.75, and at
 * twice the speed frame 16 is 0.375. The host is asked only here, so a project without such a sound does not need the file for its
 * pictures.
 */
export function frameOfRound(asset: string, frame: number, { fps, rate, trimStart, trimEnd }: Rounds): Answer {
  if (soundLength === null) return { why: "this host does not say how long a sound file is" };
  let given: unknown;
  try {
    given = soundLength(asset);
  } catch (error) {
    const text = String((error as Error | null)?.message);
    try {
      const { code, feature, message, fix } = parse(text) as FileProblem;
      if (isText(code) && isText(feature) && isText(message) && isText(fix)) return { problem: { code, feature, message, fix } };
    } catch {
      // It is no report, so the text itself is the reason.
    }
    return { why: `the length of its file is not known: ${text}` };
  }
  const [samples, fileRate] = given as [number, number];
  const step = perFrame(fps, fileRate);
  // The same words as in the mixer. Recorded: a round is as long as the trims say, with silence after the end of the file. Where the
  // next one begins was not recorded.
  if (trimEnd !== Infinity && round(trimEnd * step) > samples) {
    return inLoop("a round of the loop ends behind the end of the sound file, which is not supported", "Give trimAfter (or durationInFrames) at most the length of the file, or remove it.", "trimAfter");
  }
  const length = min(samples, trimEnd * step) - trimStart * step;
  if (!(length >= 1)) return inLoop("a round of the loop is shorter than one sample", trimStart > 0 ? "Give trimBefore less than the length of the file." : "Check the sound file. It has no samples.");
  const speed = step * rate;
  // A round begins at the nearest sample. A frame that only rounding keeps off that sample is on it.
  const way = frame * speed + 1e-6;
  let k = floor(way / length);
  if (round((k + 1) * length) <= way) k++;
  else if (k > 0 && round(k * length) > way) k--;
  const exact = max(0, frame - (k * length) / speed);
  return { frame: abs(exact - round(exact)) < 1e-9 ? round(exact) : exact };
}
