// Writes down what the functions of an installed @remotion package return. Only its documented functions are called, and
// nothing in the package is read.
//
//   npm install --prefix FOLDER @remotion/captions@4.0.550
//   node observe-package.mjs captions FOLDER CASES.json OUTPUT.json
//
// CASES.json is a list of [function, …arguments], or a file that this script has written: then the same calls are made again.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [name, folder, input, output] = process.argv.slice(2);
if (!output) throw new Error("Usage: node observe-package.mjs PACKAGE FOLDER CASES.json OUTPUT.json");
const at = createRequire(join(resolve(folder), "x.js"));
const api = await import(pathToFileURL(at.resolve(`@remotion/${name}`)).href);

/** JSON has no undefined, NaN or infinity. */
const ODD = { "#undefined": undefined, "#NaN": NaN, "#Infinity": Infinity, "#-Infinity": -Infinity, "#-0": -0 };
const read = (value) => {
  if (typeof value === "string" && Object.hasOwn(ODD, value)) return ODD[value];
  if (Array.isArray(value)) return value.map(read);
  return value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, read(one)])) : value;
};
const write = (value) => {
  if (typeof value === "function") return "#function";
  const odd = Object.keys(ODD).find((key) => Object.is(ODD[key], value));
  if (odd !== undefined) return odd;
  if (Array.isArray(value)) return value.map(write);
  return value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, write(one)])) : value;
};
/** Of a call that failed only that, and not the message. */
const call = ([method, ...args]) => {
  try {
    return { returns: write(api[method](...read(args))) };
  } catch {
    return { throws: true };
  }
};

const given = JSON.parse(readFileSync(input, "utf8"));
const calls = Array.isArray(given) ? given : given.cases.map((one) => one.call);
const { version } = JSON.parse(readFileSync(join(resolve(folder), "package-lock.json"), "utf8")).packages[`node_modules/@remotion/${name}`];
const cases = calls.map((one) => JSON.stringify({ call: one, ...call(one) }));
writeFileSync(output, `{\n"package": ${JSON.stringify(`@remotion/${name} ${version}`)},\n"cases": [\n${cases.join(",\n")}\n]\n}\n`);
console.log(`${cases.length} calls, ${cases.filter((one) => one.endsWith('"throws":true}')).length} failed`);
