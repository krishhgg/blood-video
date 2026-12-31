// random() with a seed. The numbers are SHA-256 of the seed, from FIPS 180-4 (https://csrc.nist.gov/pubs/fips/180-4/upd1/final), and nothing else.
// They are not the numbers that Remotion gives, and nothing here was compared with those. So the first use gives a warning.
import { randomNow, warnOnce } from "./environment.ts";
import { problem } from "./problem.ts";

/** FIPS 180-4, 4.2.2: from the cube roots of the first 64 primes. */
const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
/** FIPS 180-4, 5.3.3: from the square roots of the first 8 primes. */
const START = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19] as const;

/** As UTF-8. Half of a surrogate pair becomes U+FFFD, as in a browser's TextEncoder. */
function utf8(text: string): number[] {
  const bytes: number[] = [];
  for (const letter of text) {
    let code = letter.codePointAt(0)!;
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return bytes;
}

/** The hash as eight signed 32-bit numbers. */
export function sha256(text: string): number[] {
  const bytes = utf8(text);
  const length = bytes.length;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push(0, 0, 0, Math.floor(length / 0x20000000), (length >>> 21) & 255, (length >>> 13) & 255, (length >>> 5) & 255, (length << 3) & 255);
  let [h0, h1, h2, h3, h4, h5, h6, h7] = START.map((part) => part | 0) as [number, number, number, number, number, number, number, number];
  const w = new Int32Array(64);
  for (let block = 0; block < bytes.length; block += 64) {
    let [a, b, c, d, e, f, g, h] = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (let t = 0; t < 64; t++) {
      if (t < 16) {
        const at = block + t * 4;
        w[t] = (bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!;
      } else {
        const x = w[t - 15]!;
        const y = w[t - 2]!;
        w[t] = (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) + w[t - 7]! + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[t - 16]!;
      }
      const one = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[t]! + w[t]!) | 0;
      const two = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + one) | 0;
      d = c;
      c = b;
      b = a;
      a = (one + two) | 0;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7];
}

/** Most films ask for the same seeds in every frame. A new one takes about 30 µs in our engine, and a known one less than 1 µs. */
const known = new Map<string, number>();
const MOST_KNOWN = 10_000;
/** Of a seed that is kept, and of one in a message. */
const LONGEST_SEED = 200;

/** At least 0 and below 1, and always the same for the same seed. Docs, random: a seed is a number, a text, or null for another number each time. */
export function random(seed: number | string | null): number {
  if (seed === null) return randomNow("random(null)");
  if (typeof seed !== "number" && typeof seed !== "string") throw new TypeError(`random() needs a number or a text as its seed, but got ${String(seed)}`);
  warnOnce("random()", (name) => {
    // The bundle does not know its source files, so the seed has to do for finding the first place.
    const first = `The first call was ${name === null ? "" : `in the package ${name}, `}with the seed ${typeof seed !== "string" ? seed : seed.length > LONGEST_SEED ? `${JSON.stringify(seed.slice(0, LONGEST_SEED))} and ${seed.length - LONGEST_SEED} characters more` : JSON.stringify(seed)}`;
    const message = `the numbers for a seed are the same in every frame and every render, but they are not the ones that Remotion gives, so the picture may differ. Look at everything that is placed, sized, coloured or chosen with random(). ${first}`;
    return problem("ownRandom", "random()", message, "If you do not like the picture, choose other seeds.", null, "warning");
  });
  const input = `${typeof seed === "string" ? "s" : "n"}:${seed}`;
  let value = known.get(input);
  if (value === undefined) {
    const [high, low] = sha256(input) as [number, number];
    value = ((high >>> 0) * 0x200000 + (low >>> 11)) / 0x20000000000000; // The first 53 bits, divided by 2 ** 53.
    if (known.size >= MOST_KNOWN) known.clear();
    if (input.length <= LONGEST_SEED) known.set(input, value);
  }
  return value;
}
