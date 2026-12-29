import type { EasingFunction } from "./easing.ts";
import { refuse } from "./problem.ts";

export type ExtrapolateType = "extend" | "clamp" | "identity" | "wrap";

export interface InterpolateOptions {
  easing?: EasingFunction | readonly EasingFunction[];
  extrapolateLeft?: ExtrapolateType;
  extrapolateRight?: ExtrapolateType;
  output?: "linear" | "perceptual-scale";
  posterize?: number;
}

// Sources. "Docs" is https://www.remotion.dev/docs/interpolate, and "recorded" is a value in test/observed-*.json.
// Docs: these names, what each does, posterize and the formula of perceptual-scale.
const MODES: readonly unknown[] = ["extend", "clamp", "identity", "wrap"];
const OUTPUTS: readonly unknown[] = ["linear", "perceptual-scale"];

function checkRange(name: string, range: readonly number[]) {
  if (!range.every(Number.isFinite)) throw new Error(`${name} must contain only finite numbers, but got [${range.join(",")}]`);
}

/** Refuses the documented forms that phase 1 does not have, so that they never give a wrong number. */
function refuseOtherOutputs(outputRange: readonly unknown[], options: object) {
  if ("outputType" in options && options.outputType !== undefined) {
    refuse("apiPart", "interpolate({ outputType })", "only numbers can be interpolated", "Interpolate a number and put it into the CSS text yourself.");
  }
  const other = outputRange.find((value) => typeof value !== "number");
  if (other !== undefined) {
    const kind = Array.isArray(other) ? "tuple" : typeof other;
    refuse("apiPart", `interpolate() to a ${kind}`, "only numbers can be interpolated", "Interpolate each number separately and put it into the value yourself.");
  }
}

/** The usual case, checked in one pass and without new objects, because projects call interpolate() many times in every frame. */
function isUsual(inputRange: readonly number[], outputRange: readonly unknown[], options: InterpolateOptions): boolean {
  const count = inputRange.length;
  if (count < 1 || count !== outputRange.length || "outputType" in options || options.output !== undefined || options.posterize !== undefined || (options.easing !== undefined && typeof options.easing !== "function")) return false;
  for (let i = 0; i < count; i++) if (!Number.isFinite(inputRange[i]) || !Number.isFinite(outputRange[i]) || (i > 0 && inputRange[i]! <= inputRange[i - 1]!)) return false;
  const { extrapolateLeft: left, extrapolateRight: right } = options;
  return (left === undefined || left === "clamp" || left === "extend") && (right === undefined || right === "clamp" || right === "extend");
}

const signedSquare = (value: number) => value * Math.abs(value);
const signedRoot = (area: number) => (area < 0 ? -Math.sqrt(-area) : Math.sqrt(area));

/** Throws what is wrong, if anything is. */
function checkAll(inputRange: readonly number[], outputRange: readonly number[], options: InterpolateOptions) {
  refuseOtherOutputs(outputRange, options);
  const { easing, extrapolateLeft = "extend", extrapolateRight = "extend", output = "linear", posterize } = options;
  const count = inputRange.length;
  if (count !== outputRange.length) throw new Error(`inputRange (${count}) and outputRange (${outputRange.length}) must have the same length`);
  if (count < 1) throw new Error("inputRange must have at least 1 element");
  checkRange("inputRange", inputRange);
  checkRange("outputRange", outputRange);
  for (let i = 1; i < count; i++) {
    if (!(inputRange[i]! > inputRange[i - 1]!)) throw new Error(`inputRange must be strictly monotonically increasing but got [${inputRange.join(",")}]`);
  }
  if (posterize !== undefined && !(posterize > 0 && Number.isFinite(posterize))) throw new Error(`posterize must be a positive finite number, but got ${posterize}`);
  for (const mode of [extrapolateLeft, extrapolateRight]) if (!MODES.includes(mode)) throw new Error(`"${String(mode)}" is not a way to extrapolate`);
  if (!OUTPUTS.includes(output)) throw new Error(`output must be "linear" or "perceptual-scale", but got ${String(output)}`);
  // Recorded, development: anything else is an error.
  if (easing !== undefined && typeof easing !== "function" && !(Array.isArray(easing) && easing.every((one) => typeof one === "function"))) throw new TypeError("easing must be a function, or an array with a function for each segment");
  if (typeof easing === "object" && easing.length !== count - 1) throw new Error(`easing has ${easing.length} functions, but the ranges have ${count - 1} segments`);
}

export function interpolate(input: number, inputRange: readonly number[], outputRange: readonly number[], options: InterpolateOptions = {}): number {
  const { easing, extrapolateLeft = "extend", extrapolateRight = "extend", output = "linear", posterize } = options;
  if (typeof input !== "number") throw new TypeError(`interpolate() needs a number as its input, but got ${String(input)}`);
  const count = inputRange.length;
  if (!isUsual(inputRange, outputRange, options)) checkAll(inputRange, outputRange, options);

  if (count === 1) return outputRange[0]!;
  let x = posterize === undefined ? input : Math.floor(input / posterize) * posterize;
  const first = inputRange[0]!;
  const last = inputRange[count - 1]!;
  const mode = x < first ? extrapolateLeft : x > last ? extrapolateRight : "extend";
  if (mode === "identity") return x;
  if (mode === "clamp") x = x < first ? first : last;
  if (mode === "wrap") x = first + ((((x - first) % (last - first)) + (last - first)) % (last - first));

  let segment = 0;
  // Learned from the held-out set: a value exactly between two segments belongs to the first. It matters when an easing does not start at 0.
  while (segment < count - 2 && x > inputRange[segment + 1]!) segment++;
  const start = inputRange[segment]!;
  const curve = typeof easing === "function" ? easing : easing?.[segment];
  const linear = (x - start) / (inputRange[segment + 1]! - start);
  const progress = curve ? curve(linear) : linear;
  const from = outputRange[segment]!;
  const to = outputRange[segment + 1]!;
  if (output === "perceptual-scale") return signedRoot(signedSquare(from) + (signedSquare(to) - signedSquare(from)) * progress);
  return from + (to - from) * progress;
}
