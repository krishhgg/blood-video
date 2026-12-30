// Writes the sound files of these films: node tools/end-to-end/sound/make-sounds.mjs
// ffmpeg makes the MP3 files from the others.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const wave = (hertz, i, rate) => Math.sin((2 * Math.PI * hertz * i) / rate);

/** 16-bit PCM. `at` gives the samples of all channels at one place, from -1 to 1. */
function wav(name, rate, count, at) {
  const samples = Array.from({ length: count }, (_, i) => at(i)).flat();
  const channels = samples.length / count;
  const file = Buffer.alloc(44 + samples.length * 2);
  file.write("RIFF", 0);
  file.writeUInt32LE(file.length - 8, 4);
  file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(channels, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * channels * 2, 28);
  file.writeUInt16LE(channels * 2, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36);
  file.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => file.writeInt16LE(Math.round(s * 32767), 44 + i * 2));
  writeFileSync(join(import.meta.dirname, "public", name), file);
}

// 10 ms that begin loud, another tone on each side.
wav("click.wav", 48000, 480, (i) => [1000, 1700].map((hertz) => 0.8 * Math.cos((2 * Math.PI * hertz * i) / 48000) * Math.exp(-i / 100)));
// Tones that rise and fall, so that every place in the file is another one.
wav("music.wav", 48000, 24000, (i) => [300, 450].map((hertz) => 0.5 * wave(hertz, i + i ** 2 / 40000, 48000) + 0.3 * wave(3 * hertz + 70, i, 48000)));
wav("tone.wav", 44100, 22050, (i) => [0.5 * wave(440, i, 44100)]);

for (const name of ["click", "music", "tone"]) {
  const file = join(import.meta.dirname, "public", name);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", `${file}.wav`, "-c:a", "libmp3lame", "-b:a", "192k", "-map_metadata", "-1", `${file}.mp3`]);
}
