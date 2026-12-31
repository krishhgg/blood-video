// What `import … from "@remotion/media-utils"` gives a project. "Docs" is https://www.remotion.dev/docs/media-utils and the pages below it.
// "Recorded" is what version 4.0.552 returned for sounds made for the purpose: test/observed-visualize.json.
import { refuse } from "./problem.ts";

export interface MediaUtilsAudioData {
  channelWaveforms: Float32Array[];
  sampleRate: number;
  durationInSeconds: number;
  numberOfChannels: number;
  resultId: string;
  isRemote: boolean;
}

export interface VisualizeAudioOptions {
  audioData: MediaUtilsAudioData;
  frame: number;
  fps: number;
  numberOfSamples: number;
  smoothing?: boolean;
  optimizeFor?: "accuracy" | "speed";
  dataOffsetInSeconds?: number;
}

const noSamples = (name: string): never => refuse("apiPart", `${name}() of @remotion/media-utils`, "the samples of a sound file do not reach a project yet", "Calculate the values before the render and import them as JSON.");
export const useAudioData = (_src: string, _options?: { sampleRate?: number }): MediaUtilsAudioData | null => noSamples("useAudioData");
export const getAudioData = async (_src: string, _options?: { sampleRate?: number }): Promise<MediaUtilsAudioData> => noSamples("getAudioData");

/** Recorded: a sample counts in steps of 1/32767, and of 1/32768 below 0. */
const inSteps = (sample: number): number => sample * (sample < 0 ? 32768 : 32767);

/** Recorded: the steps are cut toward 0, after rounding to 32 bits, and beyond 1 or -1 they wrap around in 16 bits. */
const wholeSteps = (sample: number): number => (Math.trunc(Math.fround(inSteps(sample))) << 16) >> 16;

const peaks = new WeakMap<ArrayLike<number>, number>();
/** The loudest sample. Recorded: of the whole channel, in steps that are neither cut nor wrapped. */
function peakOf(channel: ArrayLike<number>): number {
  let peak = peaks.get(channel);
  if (peak !== undefined) return peak;
  peak = 0;
  for (let i = 0; i < channel.length; i++) {
    const size = Math.abs(inSteps(channel[i]!));
    if (!(size < Infinity)) throw new TypeError(`visualizeAudio() needs numbers as samples, but sample ${i} is ${String(channel[i])}`);
    if (size > peak) peak = size;
  }
  peaks.set(channel, peak);
  return peak;
}

/**
 * The sizes of the first half of the discrete Fourier transform. It is the textbook definition, |sum of x[n] * e^(-2 pi i k n / size)|, in the
 * order of steps of J. Cooley and J. Tukey, https://doi.org/10.1090/S0025-5718-1965-0178586-1. The size is a power of two.
 */
function spectrum(samples: Float64Array<ArrayBuffer>): number[] {
  const size = samples.length;
  let [re, im, nextRe, nextIm] = [samples, new Float64Array(size), new Float64Array(size), new Float64Array(size)];
  // Each round joins the transforms of the even and the odd samples of `groups` interleaved lists into transforms of twice the length.
  for (let length = 1, groups = size / 2; groups >= 1; length *= 2, groups /= 2) {
    for (let k = 0; k < length; k++) {
      const cos = Math.cos((Math.PI * k) / length);
      const sin = -Math.sin((Math.PI * k) / length);
      for (let group = 0; group < groups; group++) {
        const even = 2 * k * groups + group;
        const odd = even + groups;
        const turnedRe = re[odd]! * cos - im[odd]! * sin;
        const turnedIm = re[odd]! * sin + im[odd]! * cos;
        const to = k * groups + group;
        nextRe[to] = re[even]! + turnedRe;
        nextIm[to] = im[even]! + turnedIm;
        nextRe[to + size / 2] = re[even]! - turnedRe;
        nextIm[to + size / 2] = im[even]! - turnedIm;
      }
    }
    [re, im, nextRe, nextIm] = [nextRe, nextIm, re, im];
  }
  return Array.from({ length: size / 2 }, (_, k) => Math.sqrt(re[k]! ** 2 + im[k]! ** 2));
}

function barsAt(channel: ArrayLike<number>, sampleRate: number, frame: number, fps: number, count: number): number[] {
  const peak = peakOf(channel);
  if (peak === 0) return new Array<number>(count).fill(0);
  // Recorded: `count` samples on each side of the frame's place. What lies outside the sound is silent, and so is a frame that is undefined, NaN or infinite.
  const from = Math.floor((frame / fps) * sampleRate) - count;
  let bars = spectrum(Float64Array.from({ length: 2 * count }, (_, i) => wholeSteps(channel[from + i] ?? 0))).map((size) => size / count / peak);
  // Recorded: three times, each bar becomes the average of itself and its neighbours. The first and the last stay.
  for (let round = 0; round < 3; round++) bars = bars.map((bar, i) => (i === 0 || i === count - 1 ? bar : (bars[i - 1]! + bar + bars[i + 1]!) / 3));
  return bars;
}

/** Docs: the loudness of `numberOfSamples` ranges of tones at a frame, low tones first. Recorded: "speed" and "accuracy" give the same. */
export function visualizeAudio({ audioData, frame, fps, numberOfSamples, smoothing = true, dataOffsetInSeconds = 0 }: VisualizeAudioOptions): number[] {
  if (dataOffsetInSeconds !== 0) refuse("apiPart", "visualizeAudio() of @remotion/media-utils", "dataOffsetInSeconds is not supported", "Give it the whole sound and leave dataOffsetInSeconds out.");
  // Docs: a power of two. Recorded: anything else throws.
  if (!(numberOfSamples >= 1 && Number.isInteger(Math.log2(numberOfSamples)))) throw new RangeError(`visualizeAudio() needs a power of two as numberOfSamples, such as 32, but got ${String(numberOfSamples)}`);
  // Recorded: only the first channel counts.
  const channel: ArrayLike<number> | undefined = audioData?.channelWaveforms?.[0];
  if (typeof channel !== "object" || channel === null || typeof channel.length !== "number") throw new TypeError("visualizeAudio() needs audioData with a list of samples in channelWaveforms[0]. A Float32Array that went through JSON has lost its length.");
  if (!(audioData.sampleRate > 0 && fps > 0)) throw new RangeError(`visualizeAudio() needs a sampleRate and an fps above 0, but got ${String(audioData.sampleRate)} and ${String(fps)}`);
  // Recorded: a shorter sound throws, at every frame.
  if (channel.length < 2 * numberOfSamples) throw new RangeError(`visualizeAudio() needs at least ${2 * numberOfSamples} samples for numberOfSamples={${numberOfSamples}}, but the sound has ${channel.length}`);
  const bars = (at: number): number[] => barsAt(channel, audioData.sampleRate, at, fps, numberOfSamples);
  if (!smoothing) return bars(frame);
  // Docs: the average of the frame before, this one and the next. Recorded: also at both ends, where a frame outside the sound counts as silent.
  const [before, now, after] = [bars(frame - 1), bars(frame), bars(frame + 1)];
  return now.map((bar, i) => (before[i]! + bar + after[i]!) / 3);
}
