// calculateMetadata of a composition. Docs, calculate-metadata: it runs a single time for a render, apart from the frames. So the host asks for
// it once, with the list, and gives the text that comes out to every worker. The README says how.
import { metadataText } from "./host.ts";
import { type Diagnostic, problem, type SourcePosition } from "./problem.ts";
import { jsonOf } from "./text.ts";

type Data = Record<string, unknown>;
export interface Numbers {
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
}
/** Docs, use-video-config: what calculateMetadata() has returned, or null. */
export interface Defaults {
  defaultCodec: string | null;
  defaultOutName: string | null;
  defaultVideoImageFormat: string | null;
  defaultPixelFormat: string | null;
  defaultProResProfile: string | null;
  defaultSampleRate: number | null;
}
export const NO_DEFAULTS: Defaults = { defaultCodec: null, defaultOutName: null, defaultVideoImageFormat: null, defaultPixelFormat: null, defaultProResProfile: null, defaultSampleRate: null };

const { entries, fromEntries, getPrototypeOf, hasOwn, prototype: objects } = Object;
const { parse } = JSON;
const { isArray } = Array;

/** A value of the project in a form for JSON. Every array begins with a letter, so a list, a date, a Map and a Set stay apart. */
type Packed = null | string | number | boolean | Packed[] | { [name: string]: Packed };
// Docs, calculate-metadata: the returned props may hold Date, Map, Set and staticFile(), which is a text here.
function pack(value: unknown, path: string, lost: string[], above: readonly object[]): Packed {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) lost.push(`${path} (${value})`);
    return Object.is(value, -0) ? ["-0"] : value;
  }
  if (typeof value !== "object") {
    // As in JSON, a list keeps the place of an undefined value.
    if (value !== undefined) lost.push(`${path} (${typeof value})`);
    return null;
  }
  if (above.includes(value)) {
    lost.push(`${path} (it contains itself)`);
    return null;
  }
  const inside = [...above, value];
  const list = (values: Iterable<unknown>, name: string) => Array.from(values, (item, index) => pack(item, `${name}[${index}]`, lost, inside));
  if (isArray(value)) return ["list", ...list(value, path)];
  if (value instanceof Date) return ["date", Number.isNaN(value.getTime()) ? null : value.getTime()];
  if (value instanceof Map) return ["map", ...list(value.keys(), `${path}.keys()`), ...list(value.values(), `${path}.values()`)];
  if (value instanceof Set) return ["set", ...list(value, path)];
  const kind = getPrototypeOf(value) as unknown;
  if (kind !== objects && kind !== null) {
    lost.push(`${path} (${value.constructor?.name ?? "object"})`);
    return null;
  }
  return fromEntries(entries(value).flatMap(([name, item]) => (item === undefined ? [] : [[name, pack(item, `${path}.${name}`, lost, inside)]])));
}
function unpack(value: Packed): unknown {
  if (typeof value !== "object" || value === null) return value;
  if (!isArray(value)) return fromEntries(entries(value).map(([name, item]) => [name, unpack(item)]));
  const [kind, ...rest] = value;
  if (kind === "-0") return -0;
  if (kind === "date") return new Date((rest[0] as number | null) ?? NaN);
  const values = rest.map(unpack);
  if (kind === "set") return new Set(values);
  if (kind === "map") return new Map(values.slice(0, values.length / 2).map((key, index) => [key, values[values.length / 2 + index]]));
  return values;
}

interface Metadata extends Numbers {
  id: string;
  defaults: Defaults;
  /** Null if calculateMetadata() has returned none, so that the component gets those that it would get without it. */
  props: Packed;
}
/** What the host has given for this render, or null. */
const given = metadataText === null ? null : (parse(metadataText) as Metadata);
/** The finished values for this composition, if calculateMetadata() has run for it. */
export const metadataFor = (id: string): Metadata | null => (given !== null && given.id === id ? given : null);
/** A new object each time. */
export const propsOf = ({ props }: Metadata): Data | null => unpack(props) as Data | null;

export interface Asked {
  id: string;
  /** Composition or Still. */
  tag: string;
  source: SourcePosition | null;
  numbers: Numbers;
  /** Null if the composition has no such function. */
  calculate: ((options: object) => unknown) | null;
  defaultProps: Data;
  inputProps: Data;
  /** From the options of the command. */
  overrides: Data;
  /** Says what is wrong with the numbers. */
  check: (numbers: Numbers, bad: (message: string, fix: string) => void) => void;
}
export interface Calculating {
  name: string;
  state: "runs" | "returned" | "threw";
  value: unknown;
  asked: Asked;
}

/** Docs, calculate-metadata: it is there to stop requests when the props change in the Studio. In a render nothing stops them. */
const neverAborted = () => ({ aborted: false, reason: undefined, onabort: null, throwIfAborted() {}, addEventListener() {}, removeEventListener() {} });

/** Calls the function of the project, if there is one. The value is there after some promise jobs. */
export function calculate(asked: Asked): Calculating {
  const { tag, id, calculate: run } = asked;
  if (run === null) return { name: `<${tag} id="${id}">`, state: "returned", value: {}, asked };
  const running: Calculating = { name: `calculateMetadata() of <${tag} id="${id}">`, state: "runs", value: undefined, asked };
  // Not in the frames either, if it changes what it gets here.
  const copy = (): Data => unpack(pack(asked.defaultProps, "defaultProps", [], [])) as Data;
  void (async () => {
    try {
      running.value = await run({ defaultProps: copy(), props: { ...copy(), ...asked.inputProps }, abortSignal: neverAborted(), compositionId: id, isRendering: true });
      running.state = "returned";
    } catch (error) {
      running.value = error;
      running.state = "threw";
    }
  })();
  return running;
}

/** The finished numbers and the text for the workers. The text is null if something is wrong. */
export function finishMetadata({ name, value, asked }: Calculating): { numbers: Numbers; text: string | null; diagnostics: Diagnostic[] } {
  const { id, tag, source, check, overrides } = asked;
  const diagnostics: Diagnostic[] = [];
  const bad = (message: string, fix: string) => void diagnostics.push(problem("badComposition", name, message, fix, source));
  const numbers = { ...asked.numbers };
  const defaults = { ...NO_DEFAULTS };
  let props: Packed = null;
  if (typeof value !== "object" || value === null || isArray(value)) {
    bad(`it must return an object, but returned ${value === null ? "null" : isArray(value) ? "a list" : typeof value}`, "Return {} if nothing is to change.");
    return { numbers, text: null, diagnostics };
  }
  for (const [field, given] of entries(value)) {
    // Docs, calculate-metadata: every field is optional.
    if (given === undefined) continue;
    if (field === "props") {
      const lost: string[] = [];
      if (typeof given !== "object" || given === null || isArray(given)) bad("its props are no object", "Return the props as an object.");
      else props = pack(given, "props", lost, []);
      if (lost.length > 0) bad(`these values cannot be passed to a render: ${lost.join(", ")}`, "Use only JSON values, dates, Map and Set in the returned props.");
    } else if (hasOwn(numbers, field)) {
      if (tag === "Still" && (field === "fps" || field === "durationInFrames") && given !== 1) bad(`it returned ${field}: ${String(given)}, but a still has one frame at 1 fps`, `Leave ${field} out, or use a <Composition>.`);
      else numbers[field as keyof Numbers] = given as number;
    } else if (hasOwn(defaults, field)) {
      if (field === "defaultSampleRate" ? typeof given !== "number" || !(given > 0) || given === Infinity : typeof given !== "string") bad(`its ${field} is not valid: ${String(given)}`, `Correct ${field}, or leave it out.`);
      else {
        (defaults as unknown as Data)[field] = given;
        diagnostics.push(problem("componentProp", `${name}: ${field}`, "useVideoConfig() gives it to the project, but the render command does not follow it", "Give the format and the name of the file with the command.", source, "warning"));
      }
    } else {
      diagnostics.push(problem("componentProp", `${name}: ${field}`, "this field is not known, so it has no effect", "Correct its name, or remove it. Values for the component belong in props.", source, "warning"));
    }
  }
  // Docs, calculate-metadata: "Override parameters such as --width will be given priority".
  for (const [field, given] of entries(overrides)) {
    if (!hasOwn(numbers, field)) throw new TypeError(`${field} cannot be overridden`);
    numbers[field as keyof Numbers] = given as number;
  }
  check(numbers, bad);
  const works = !diagnostics.some(({ severity }) => severity === "error");
  return { numbers, text: works ? jsonOf({ id, ...numbers, defaults, props } satisfies Metadata) : null, diagnostics };
}
