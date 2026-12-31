// What `import … from "@remotion/media-utils"` gives a project. "Docs" is https://www.remotion.dev/docs/media-utils and the pages below it.
// "Recorded" is what version 4.0.552 returned for sounds and points made for the purpose: test/observed-visualize.json and observed-waveform.json.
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

export interface VisualizeAudioWaveformOptions {
  audioData: MediaUtilsAudioData;
  frame: number;
  fps: number;
  windowInSeconds: number;
  numberOfSamples: number;
  channel?: number;
  dataOffsetInSeconds?: number;
  normalize?: boolean;
}

/** Docs: `numberOfSamples` amplitudes from the `windowInSeconds` around a frame, each between -1 and 1. */
export function visualizeAudioWaveform({ audioData, frame, fps, windowInSeconds, numberOfSamples, channel = 0, dataOffsetInSeconds = 0, normalize = false }: VisualizeAudioWaveformOptions): number[] {
  const channels = audioData?.channelWaveforms;
  if (!Array.isArray(channels)) throw new TypeError("visualizeAudioWaveform() needs audioData with lists of samples in channelWaveforms");
  // Recorded: a channel that is not there throws.
  if (typeof channel !== "number" || !(channel in channels)) throw new TypeError(`visualizeAudioWaveform() got channel ${String(channel)}, but the sound has ${channels.length}, counted from 0`);
  const samples: ArrayLike<number> = channels[channel]!;
  if (typeof samples?.length !== "number") throw new TypeError(`visualizeAudioWaveform() needs a list of samples in channelWaveforms[${channel}]. A Float32Array that went through JSON has lost its length.`);
  // These two were not recorded. Without them no window is known.
  if (!Number.isFinite(audioData.sampleRate) || !Number.isFinite(dataOffsetInSeconds)) throw new TypeError(`visualizeAudioWaveform() needs numbers, but audioData.sampleRate is ${String(audioData.sampleRate)} and dataOffsetInSeconds is ${String(dataOffsetInSeconds)}`);
  // Docs: this throws.
  if (windowInSeconds * audioData.sampleRate < numberOfSamples) throw new RangeError(`visualizeAudioWaveform() cannot make ${numberOfSamples} values of ${windowInSeconds} s with ${audioData.sampleRate} samples per second. Make windowInSeconds larger or numberOfSamples smaller.`);
  if (numberOfSamples % 1 !== 0 && Number.isFinite(numberOfSamples)) throw new RangeError(`visualizeAudioWaveform() needs a whole number as numberOfSamples, but got ${numberOfSamples}`);
  // Recorded: the first sample and the end are rounded down, after these steps in this order. In another order some windows are one sample off.
  const start = frame / fps - windowInSeconds / 2 - dataOffsetInSeconds;
  const from = Math.floor(start * audioData.sampleRate);
  const end = Math.floor((start + windowInSeconds) * audioData.sampleRate);
  // Recorded: a value has the same number of samples as every other, and what is left at the end does not count.
  const size = Math.floor((end - from) / numberOfSamples);
  const values: number[] = [];
  // Recorded: an empty list if the place or the length of the window comes out as no finite number, and if the rounding leaves less than one sample for each value.
  if (!Number.isFinite(from) || !Number.isFinite(end) || size === 0) return values;
  for (let i = 0; i < numberOfSamples; i++) {
    let sum = 0;
    // Recorded: what lies outside the sound is silent, and counts. Only the part inside is walked, because a window can be much longer.
    const last = Math.min(from + (i + 1) * size, samples.length);
    for (let at = Math.max(from + i * size, 0); at < last; at++) sum += Math.abs(samples[at]!);
    // Recorded: the average size of the samples, below 0 and above 0 in turn, whatever sign the samples have.
    values.push(i % 2 === 0 ? 0 - sum / size : sum / size);
  }
  if (!normalize) return values;
  // Docs: the largest is 1. Recorded: silence stays silence, and a value that is NaN does not count.
  const largest = values.reduce((most, value) => (Math.abs(value) > most ? Math.abs(value) : most), 0);
  return largest === 0 ? values : values.map((value) => value / largest);
}

/** Docs: a path for the `d` of a `<path>`, with a curve from each of the points to the next. */
export function createSmoothSvgPath({ points }: { points: { x: number; y: number }[] }): string {
  if (!Array.isArray(points)) throw new TypeError("createSmoothSvgPath() needs a list of points");
  points.forEach(({ x, y }, i) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError(`createSmoothSvgPath() needs finite numbers, but point ${i} is ${String(x)}, ${String(y)}`);
  });
  /**
   * Recorded, by moving one point at a time: a control point is away from its own point by 0.2 of the way between the two neighbours of
   * that point. At the ends the point itself takes the place of the neighbour that is not there.
   */
  const control = (of: number, side: 1 | -1): string => {
    const [before, point, after] = [points[Math.max(of - 1, 0)]!, points[of]!, points[Math.min(of + 1, points.length - 1)]!];
    return `${point.x + side * 0.2 * (after.x - before.x)},${point.y + side * 0.2 * (after.y - before.y)}`;
  };
  return points.map(({ x, y }, i) => (i === 0 ? `M ${x},${y}` : `C ${control(i - 1, 1)} ${control(i, -1)} ${x},${y}`)).join(" ");
}
