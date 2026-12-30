// getAudioData() and useAudioData() of @remotion/media-utils. "Docs" is https://www.remotion.dev/docs/get-audio-data and /docs/use-audio-data.
// "Recorded" is what version 4.0.552 gave in Chromium 161 on Linux x86-64 for 63 WAV files made for the purpose.
//
// A sound of ten minutes in stereo has 57.6 million samples, so they stay with the host. visualizeAudio() asks for the few that a frame needs, and
// a whole channel comes into the script only if the project itself reads it.
import { sounds } from "./host.ts";
import { note, problem, refuse } from "./problem.ts";

export interface MediaUtilsAudioData {
  channelWaveforms: Float32Array[];
  sampleRate: number;
  durationInSeconds: number;
  numberOfChannels: number;
  resultId: string;
  isRemote: boolean;
}
export interface UseAudioDataOptions {
  sampleRate?: number;
  requestInit?: object;
}

/** Samples at a place where visualizeAudio() reads them. */
export interface Samples {
  length: number;
  /** The largest result of `size` for any sample, without its sign. `size` grows with the sample on each side of 0. */
  peak(size: (sample: number) => number): number;
  read(start: number, count: number): ArrayLike<number>;
}

/** Docs: "If not provided, the default value is 48000." */
const RATE = 48000;
/** The most samples of one answer of the host. */
const PIECE = 2 ** 20;
/** The most samples that a script holds, of all files and channels together: 64 MB. An engine that runs out of memory cannot say why. */
const MOST = 16_000_000;
let held = 0;

const PACKAGE = "of @remotion/media-utils";
/** The host says why it has no answer, for example that it cannot read this kind of file. */
function ask<T>(asset: string, question: () => T): T {
  try {
    return question();
  } catch (error) {
    return refuse("audio", asset, error instanceof Error ? error.message : String(error), "");
  }
}

class Sound {
  readonly asset: string;
  readonly length: number;
  readonly data: MediaUtilsAudioData;
  /** The getter of the first channel as long as nobody has read it. */
  readonly first: () => Float32Array;
  readonly #fileRate: number;
  readonly #ranges = new Map<number, number[]>();

  constructor(asset: string, host: NonNullable<typeof sounds>) {
    const [inFile, fileRate, channels] = ask(asset, () => host.length(asset)) as [number, number, number];
    this.asset = asset;
    this.#fileRate = fileRate;
    // Recorded: rounded down, for 54 of 54 lengths and rates.
    this.length = Math.floor((inFile * RATE) / fileRate);
    const list: Float32Array[] = [];
    const getters = Array.from({ length: channels }, (_, channel) => () => this.#whole(list, channel));
    getters.forEach((get, channel) => Object.defineProperty(list, channel, { get, set: (value) => put(list, channel, value), enumerable: true, configurable: true }));
    this.first = getters[0]!;
    // Recorded: the length counts at the new rate, and a sound with one channel stays one.
    this.data = { channelWaveforms: list, sampleRate: RATE, durationInSeconds: this.length / RATE, numberOfChannels: channels, resultId: asset, isRemote: false };
  }

  range(channel: number): number[] {
    let range = this.#ranges.get(channel);
    if (range === undefined) this.#ranges.set(channel, (range = ask(this.asset, () => sounds!.range(this.asset, channel))));
    return range;
  }
  read(channel: number, start: number, count: number): Float32Array {
    const samples = new Float32Array(ask(this.asset, () => sounds!.samples(this.asset, channel, start, count)));
    // Fewer would leave a silent gap in the sound without a word.
    if (samples.length !== count) refuse("audio", this.asset, `the host gave ${samples.length} samples instead of ${count}`, "This is a bug in Blood Video. Please report it.");
    return samples;
  }

  #whole(list: Float32Array[], channel: number): Float32Array {
    if (held + this.length > MOST) {
      refuse("audio", `channelWaveforms ${PACKAGE}`, `reading channel ${channel} of ${this.asset} would load ${this.length} samples, and with those that are loaded already that is more than ${MOST}`, "visualizeAudio() does not need this. For anything else, use a shorter file.");
    }
    const all = new Float32Array(this.length);
    for (let at = 0; at < all.length; at += PIECE) all.set(this.read(channel, at, Math.min(PIECE, all.length - at)), at);
    held += this.length;
    byArray.set(all, { sound: this, channel });
    put(list, channel, all);
    return all;
  }

  /**
   * The bars of loud sounds are another picture if the rate was changed: a sample beyond 1 wraps around, and near 1 the smallest difference between
   * two filters decides. A file with 48,000 samples a second has none: recorded for three loud sounds, each cut at full volume in two ways.
   * The text is the same in every frame, so the report has it once.
   */
  warn(channel: number): void {
    if (this.#fileRate === RATE) return;
    const [low, high] = this.range(channel) as [number, number];
    if (low >= -1 && high <= 1) return;
    note(problem("audio", `visualizeAudio() ${PACKAGE}`, `${this.asset} has ${this.#fileRate} samples a second and is so loud that some go beyond full volume when they are changed to ${RATE}. Its bars can differ visibly from Remotion's`, `Save the file with ${RATE} samples a second.`, null, "warning"));
  }
}
const put = (list: Float32Array[], channel: number, value: Float32Array): void => void Object.defineProperty(list, channel, { value, writable: true, enumerable: true, configurable: true });

/** Docs: a file is loaded once. */
const known = new Map<string, Sound>();
const byList = new WeakMap<object, Sound>();
/** The channels that were read as a whole. A project can put them into a list of its own, for example to draw the second one. */
const byArray = new WeakMap<object, { sound: Sound; channel: number }>();

function load(name: string, src: string, options: UseAudioDataOptions | undefined): MediaUtilsAudioData {
  const feature = `${name}() ${PACKAGE}`;
  if (typeof src !== "string") throw new TypeError(`${name}() needs the address of a sound, but got ${String(src)}`);
  const rate = options?.sampleRate ?? RATE;
  if (rate !== RATE) refuse("apiPart", feature, `sampleRate is ${String(rate)}, and only ${RATE} is supported`, "Leave sampleRate out.");
  // A file of the project needs no fetch(), so requestInit has nothing to do.
  if (!/^\/(?!\/)/.test(src)) refuse("apiPart", feature, "the sound is no file of the project, and a render does not load anything from the network", "Put the file into public/ and use staticFile().");
  if (sounds === null) return refuse("apiPart", feature, "the samples of a sound file do not reach a project yet", "Calculate the values before the render and import them as JSON.");
  let sound = known.get(src);
  if (sound === undefined) {
    sound = new Sound(src, sounds);
    known.set(src, sound);
    byList.set(sound.data.channelWaveforms, sound);
  }
  // A copy, so that a project that writes into one does not change what the next caller gets. The channels are shared.
  return { ...sound.data };
}

export const getAudioData = async (src: string, options?: UseAudioDataOptions): Promise<MediaUtilsAudioData> => load("getAudioData", src, options);

/** Docs: null until the data is loaded. The host answers at once, so it is there in the first render and nothing has to hold the frame. */
export const useAudioData = (src: string, options?: UseAudioDataOptions): MediaUtilsAudioData | null => load("useAudioData", src, options);

/** The sound of a list whose first channel nobody has read as a whole. */
function unread(list: Float32Array[] | undefined): Sound | null {
  const sound = typeof list === "object" && list !== null ? byList.get(list) : undefined;
  return sound !== undefined && Object.getOwnPropertyDescriptor(list, 0)?.get === sound.first ? sound : null;
}

/** The first channel of a file that nobody has read as a whole. After that the project may have written into it, and its list counts. */
export function unreadSamples(list: Float32Array[] | undefined): Samples | null {
  const sound = unread(list);
  if (sound === null) return null;
  return {
    length: sound.length,
    peak: (size) => Math.max(...sound.range(0).map((sample) => Math.abs(size(sample)))),
    read: (start, count) => sound.read(0, start, count),
  };
}

/** To be called when bars are drawn from the first channel of this list. */
export function drawsFrom(list: Float32Array[]): void {
  const sound = unread(list);
  if (sound !== null) return sound.warn(0);
  const from = byArray.get(list[0]!);
  from?.sound.warn(from.channel);
}
