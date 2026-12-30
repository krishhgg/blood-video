// How a noise moves: its range, its spread and its average step along each axis. No single value is kept, because ours are other ones.
// Our tests use it, and it measures an installed copy of @remotion/noise, of which only the documented functions are called:
//
//   npm install --prefix FOLDER remotion@4.0.552 @remotion/noise@4.0.552
//   node measure-noise.mjs FOLDER observed-noise.json
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SEEDS = 200;
const POINTS = 500;
/** The steps are measured at every fifth point. */
const STEPS = [0.01, 0.1, 0.5, 1];

export function measure(noise, dimensions, start) {
  let state = start;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 0x100000000;
  let [smallest, largest, sum, squares] = [Infinity, -Infinity, 0, 0];
  const steps = Array.from({ length: dimensions }, () => STEPS.map(() => 0));
  for (let index = 0; index < SEEDS; index++) {
    const seed = index % 2 === 0 ? start * SEEDS + index / 7 : `seed ${start} ${index}`; // Other seeds in each measurement.
    for (let count = 0; count < POINTS; count++) {
      const point = Array.from({ length: dimensions }, () => (next() - 0.5) * 200);
      const value = noise(seed, ...point);
      [smallest, largest, sum, squares] = [Math.min(smallest, value), Math.max(largest, value), sum + value, squares + value * value];
      if (count % 5 !== 0) continue;
      for (const [axis, sums] of steps.entries()) {
        for (const [at, step] of STEPS.entries()) sums[at] += Math.abs(noise(seed, ...point.map((one, other) => (other === axis ? one + step : one))) - value);
      }
    }
  }
  const calls = SEEDS * POINTS;
  const short = (value) => Number(value.toFixed(4));
  return { smallest: short(smallest), largest: short(largest), mean: short(sum / calls), spread: short(Math.sqrt(squares / calls)), steps: steps.map((sums) => sums.map((one) => short(one / (calls / 5)))) };
}

if (process.argv[1] === import.meta.filename) {
  const [folder, output] = process.argv.slice(2);
  const at = createRequire(join(resolve(folder), "x.js"));
  const api = await import(pathToFileURL(at.resolve("@remotion/noise")).href);
  const { version } = JSON.parse(readFileSync(join(resolve(folder), "package-lock.json"), "utf8")).packages["node_modules/@remotion/noise"];
  const found = Object.fromEntries([2, 3, 4].map((dimensions) => [`noise${dimensions}D`, [1, 2, 3].map((start) => measure(api[`noise${dimensions}D`], dimensions, start))]));
  writeFileSync(output, `${JSON.stringify({ package: `@remotion/noise ${version}`, steps: STEPS, ...found }, null, 1)}\n`);
}
