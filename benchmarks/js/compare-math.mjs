// Compares our Math results with V8's, bit by bit. First: out/bench frames ../../pkg/js/fixtures/math-sweep.js 37 out/math.bin
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
let handler;
globalThis.bloodVideo = { onFrame: (fn) => (handler = fn) };
(0, eval)(readFileSync("../../pkg/js/fixtures/math-sweep.js", "utf8"));

const { names, COUNT, input, reset } = globalThis.mathSweep;
const file = readFileSync("out/math.bin");
const ours = new BigUint64Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const asDouble = new Float64Array(1);
const asBits = new BigInt64Array(asDouble.buffer);
/** Position on the number line, so that neighbouring doubles differ by 1. */
const ordinal = (bits) => {
  asBits[0] = BigInt.asIntN(64, bits);
  return asBits[0] < 0n ? -(asBits[0] & 0x7fffffffffffffffn) : asBits[0];
};
const isNaNBits = (bits) => (bits & 0x7fffffffffffffffn) > 0x7ff0000000000000n;

console.log(`V8 ${process.versions.v8}, ${process.arch}, ${COUNT} inputs per function\n`);
console.log("| function | results that differ | largest difference (ulp) | example |\n| --- | ---: | ---: | --- |");
for (const [index, name] of names.entries()) {
  const theirs = new BigUint64Array(handler(index).buffer);
  let count = 0;
  let largest = 0n;
  let example = "";
  reset();
  for (let i = 0; i < COUNT; i++) {
    const x = input(i, 0);
    const y = input(i, 1);
    const a = ours[index * COUNT + i];
    const b = theirs[i];
    if (a === b || (isNaNBits(a) && isNaNBits(b))) continue;
    count++;
    const apart = isNaNBits(a) || isNaNBits(b) ? 1n << 64n : ordinal(a) - ordinal(b);
    const size = apart < 0n ? -apart : apart;
    if (size > largest) {
      largest = size;
      example = `${name}(${x}${index >= 19 ? `, ${y}` : ""})`;
    }
  }
  console.log(`| ${name} | ${count} (${((100 * count) / COUNT).toFixed(2)}%) | ${largest} | ${example} |`);
}
