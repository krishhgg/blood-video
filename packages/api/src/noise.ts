// @remotion/noise. "Docs" is https://www.remotion.dev/docs/noise and the pages below it. They say that the noise comes from the npm package
// simplex-noise, so ours does too. Its page (https://www.npmjs.com/package/simplex-noise) says that it takes a function for its random numbers.
// Those are our own, so a seed gives another picture than in Remotion. No single value was compared.
import { createNoise2D, createNoise3D, createNoise4D } from "simplex-noise";
import { warnOnce } from "./environment.ts";
import { problem } from "./problem.ts";
import { sha256 } from "./random.ts";

/**
 * Numbers from 0 to 1 without 1: xor128() of G. Marsaglia, Xorshift RNGs, https://doi.org/10.18637/jss.v008.i14, page 5. It starts with 128 bits
 * of the seed's hash. simplex-noise asks for hundreds of numbers, and with a hash for every eight a new seed took three times as long.
 */
export function numbersOf(seed: string): () => number {
  let [x, y, z, w] = sha256(seed) as [number, number, number, number];
  return () => {
    const t = x ^ (x << 11);
    [x, y, z] = [y, z, w];
    w = w ^ (w >>> 19) ^ t ^ (t >>> 8);
    return (w >>> 0) / 0x100000000;
  };
}

/** Films ask for the same few seeds in every frame. A seed of its own for each frame must not fill the memory. */
const LIMIT = 500;

function noise<Point extends number[]>(name: string, create: (random: () => number) => (...point: Point) => number) {
  const known = new Map<string, (...point: Point) => number>();
  return (seed: string | number, ...point: Point): number => {
    if (typeof seed !== "number" && typeof seed !== "string") throw new TypeError(`${name}() needs a number or a text as its seed, but got ${String(seed)}`);
    warnOnce("@remotion/noise", (packageName) => {
      const first = `The first call was ${name}() ${packageName === null ? "" : `in the package ${packageName}, `}with the seed ${typeof seed === "string" ? JSON.stringify(seed) : seed}`;
      const message = `the noise moves in the same way as in Remotion, but it is not the same picture. It is the same in every frame and every render of ours. ${first}`;
      return problem("ownRandom", "@remotion/noise", message, "If you do not like the picture, choose other seeds.", null, "warning");
    });
    const key = `${typeof seed === "string" ? "s" : "n"}:${seed}`;
    let at = known.get(key);
    if (at === undefined) {
      at = create(numbersOf(`${name}:${key}`));
      if (known.size >= LIMIT) known.clear();
      known.set(key, at);
    }
    return at(...point);
  };
}

export const noise2D: (seed: string | number, x: number, y: number) => number = noise("noise2D", createNoise2D);
export const noise3D: (seed: string | number, x: number, y: number, z: number) => number = noise("noise3D", createNoise3D);
export const noise4D: (seed: string | number, x: number, y: number, z: number, w: number) => number = noise("noise4D", createNoise4D);
