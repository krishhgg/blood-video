// Compares the sound of a finished video with the samples that should be in it.
import { execFileSync } from "node:child_process";

export const RATE = 48000;
/** 20 ms. */
const WINDOW = 960;
/** How far the wave of a window may be off, as a part of its own loudness. Opus changes every wave a little. */
const MAX_ERROR = 0.1;
/** A window below this loudness counts as silent, and must stay below it. It is 40 dB below full level. */
const SILENT = 0.01;

/** The codec for each kind of file, the length of its packets, and the most that they begin before 0, in seconds. AAC of a Mac begins 2112 samples before. */
const CODECS = { webm: { codec: "opus", step: 0.02, before: 0.02 }, mp4: { codec: "aac", step: 1024 / RATE, before: 0.0441 } };

/** The samples of the only sound track, left and right in turn. Fails unless it is Opus, or AAC in MP4, with two channels and has no gap. */
export function soundOf(video) {
  const { codec, step, before } = CODECS[video.endsWith(".mp4") ? "mp4" : "webm"];
  const ask = ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_name,sample_rate,channels:packet=pts_time", "-of", "json", video];
  const { streams, packets } = JSON.parse(execFileSync("ffprobe", ask, { encoding: "utf8", maxBuffer: 1 << 28 }));
  const [is, wanted] = [streams.map((s) => `${s.codec_name} ${s.sample_rate} ${s.channels}`).join(", "), `${codec} ${RATE} 2`];
  if (is !== wanted) throw new Error(`the sound is "${is}", not "${wanted}"`);
  const gap = gapIn(packets.map((p) => Number(p.pts_time)), step, before);
  if (gap !== undefined) throw new Error(gap);
  const bytes = execFileSync("ffmpeg", ["-v", "error", "-i", video, "-map", "0:a", "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

/** ffmpeg writes the samples of all packets one after the other, whatever their times say. So the times are looked at here. */
export function gapIn(times, step = 0.02, before = 0.02) {
  // The first packet begins before 0, by what the decoder throws away. WebM has whole milliseconds.
  if (!(times[0] <= 0 && times[0] > -before)) return `the sound begins at ${times[0]} s`;
  const at = times.findIndex((t, i) => Math.abs(t - times[0] - i * step) > 0.0011);
  return at < 0 ? undefined : `packet ${at} of the sound is at ${times[at]} s, and not ${Math.round(step * 1000)} ms after the one before`;
}

const loudness = (sum) => Math.sqrt(sum / WINDOW);

/** What is wrong with `found`. Both have left and right in turn. */
export function soundProblems(found, wanted) {
  const problems = [];
  if (found.length !== wanted.length) problems.push(`the sound has ${found.length / 2} samples, not ${wanted.length / 2}`);
  for (const [side, name] of ["left", "right"].entries()) {
    const wrong = [];
    for (let start = 0; start + WINDOW <= wanted.length / 2; start += WINDOW) {
      let [own, right, off] = [0, 0, 0];
      for (let i = start; i < start + WINDOW; i++) {
        const [f, w] = [found[i * 2 + side] ?? 0, wanted[i * 2 + side]];
        own += f * f;
        right += w * w;
        off += (f - w) ** 2;
      }
      const isRight = loudness(right) < SILENT ? loudness(own) < SILENT : Math.sqrt(off / right) <= MAX_ERROR;
      if (!isRight) wrong.push(`${(start / RATE).toFixed(2)} s: ${loudness(right) < SILENT ? `loudness ${loudness(own).toFixed(3)} where it is silent` : `off by ${(Math.sqrt(off / right) * 100).toFixed(1)}%`}`);
    }
    if (wrong.length > 0) problems.push(`${name}: ${wrong.length} parts of 20 ms are wrong, the first at ${wrong.slice(0, 3).join(", ")}`);
  }
  return problems;
}
