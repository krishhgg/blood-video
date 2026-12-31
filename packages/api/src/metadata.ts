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

/** Without a class. All its fields are its own. */
const isPlain = (value: object): boolean => [objects, null].includes(getPrototypeOf(value) as object | null);
const BOXES = [Number, String, Boolean, BigInt];

/** What a message says about a value that is wrong: a number as it is, and only the kind of anything else. A text can be a secret from `.env`. */
export const shown = (value: unknown): string => (typeof value === "number" || value == null ? String(value) : typeof value === "string" ? "a text" : isArray(value) ? "a list" : `a value of the type ${typeof value}`);
/** How to put it right. Everything from `.env` is a text. */
export const correct = (name: string, value: unknown): string => (typeof value === "string" ? `Pass a number for ${name}, for example with Number().` : `Correct ${name}.`);
/** A value of the project in a form for JSON. Every array begins with a word, so that a list and a date stay apart. */
type Packed = null | string | number | boolean | Packed[] | { [name: string]: Packed };
interface Notes {
  /** Values that arrive as something else in Remotion, and so here. */
  changed: string[];
  /** Values for which nobody has recorded what arrives, or where Remotion fails. */
  refused: string[];
}
// Recorded, metadata: dates arrive as dates, and everything else as after JSON. A Map or a Set is {}, although the documentation says that it
// may be there. A function is gone, or null in a list, as undefined is. NaN is null. An object of a class is a plain one with its fields.
function pack(value: unknown, path: string, notes: Notes, above: readonly object[] = []): Packed | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (Number.isFinite(value)) return value;
    notes.changed.push(`${path} (${value})`);
    return null;
  }
  if (typeof value !== "object") {
    if (value !== undefined) (typeof value === "bigint" ? notes.refused : notes.changed).push(`${path} (${typeof value})`);
    return undefined;
  }
  if (above.includes(value)) return void notes.refused.push(`${path} (it contains itself)`);
  const inside = [...above, value];
  if (isArray(value)) return ["list", ...Array.from(value, (item, index) => pack(item, `${path}[${index}]`, notes, inside) ?? null)];
  if (value instanceof Date) {
    if (!Number.isNaN(value.getTime())) return ["date", value.getTime()];
    return void notes.refused.push(`${path} (a date that is not valid)`);
  }
  if (!isPlain(value)) {
    // Not recorded: an object with its own toJSON(), and `new Number(5)` and the like, of which JSON takes the value out:
    // https://tc39.es/ecma262/#sec-serializejsonproperty, step 4.
    const isKnown = typeof (value as Data)["toJSON"] !== "function" && !BOXES.some((box) => value instanceof box);
    (isKnown ? notes.changed : notes.refused).push(`${path} (${value.constructor?.name ?? "object"})`);
    if (!isKnown) return undefined;
  }
  return fromEntries(entries(value).flatMap(([name, item]) => {
    const packed = pack(item, `${path}.${name}`, notes, inside);
    return packed === undefined ? [] : [[name, packed]];
  }));
}
function unpack(value: Packed): unknown {
  if (typeof value !== "object" || value === null) return value;
  if (!isArray(value)) return fromEntries(entries(value).map(([name, item]) => [name, unpack(item)]));
  return value[0] === "date" ? new Date(value[1] as number) : value.slice(1).map(unpack);
}

interface Metadata extends Numbers {
  id: string;
  defaults: Defaults;
  /** Null without calculateMetadata(), so that the component gets the input props over the defaults. */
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
  /** The object that the function got. Null if there is no function. */
  props: Data | null;
  asked: Asked;
}

/** Docs, calculate-metadata: it is there to stop requests when the props change in the Studio. In a render nothing stops them. */
const neverAborted = () => ({ aborted: false, reason: undefined, onabort: null, throwIfAborted() {}, addEventListener() {}, removeEventListener() {} });

/** Calls the function of the project, if there is one. The value is there after some promise jobs. */
export function calculate(asked: Asked): Calculating {
  const { tag, id, calculate: run } = asked;
  if (run === null) return { name: `<${tag} id="${id}">`, state: "returned", value: {}, props: null, asked };
  // Only JSON values and dates, because the list has checked them.
  const defaults = pack(asked.defaultProps, "defaultProps", { changed: [], refused: [] })!;
  const copy = () => unpack(defaults) as Data;
  const props = { ...copy(), ...asked.inputProps };
  const running: Calculating = { name: `calculateMetadata() of <${tag} id="${id}">`, state: "runs", value: undefined, props, asked };
  void (async () => {
    try {
      running.value = await run({ defaultProps: copy(), props, abortSignal: neverAborted(), compositionId: id, isRendering: true });
      running.state = "returned";
    } catch (error) {
      running.value = error;
      running.state = "threw";
    }
  })();
  return running;
}

/** The finished numbers and the text for the workers. The text is null if something is wrong. */
export function finishMetadata({ name, value, props: got, asked }: Calculating): { numbers: Numbers; text: string | null; diagnostics: Diagnostic[] } {
  const { id, source, check, overrides } = asked;
  const diagnostics: Diagnostic[] = [];
  const bad = (message: string, fix: string) => void diagnostics.push(problem("badComposition", name, message, fix, source));
  const numbers = { ...asked.numbers };
  const defaults = { ...NO_DEFAULTS };
  // Recorded, metadata: if it returns no props, what it has changed in those that it got arrives.
  let props: unknown = got;
  // Recorded, metadata: null and undefined change nothing, as {} does.
  const result = value ?? {};
  if (typeof result !== "object" || isArray(result)) {
    bad(`it must return an object, but returned ${isArray(result) ? "a list" : typeof result}`, "Return {} if nothing is to change.");
    return { numbers, text: null, diagnostics };
  }
  // Its fields may come from the class, as a getter does, and entries() does not see those. Nobody has recorded what Remotion takes of them.
  if (!isPlain(result)) {
    bad(`it must return a plain object, but returned one with a class or prototype of its own (${result.constructor?.name ?? "object"})`, "Return an object literal with the fields.");
    return { numbers, text: null, diagnostics };
  }
  for (const [field, given] of entries(result)) {
    // Docs, calculate-metadata: every field is optional. Recorded, metadata: null is as if the field were not there.
    if (given === undefined || given === null) continue;
    if (field === "props") {
      if (typeof given !== "object" || isArray(given)) bad("its props are no object", "Return the props as an object.");
      else props = given;
    } else if (hasOwn(numbers, field)) {
      // Recorded, metadata: also the length and the rate of a <Still>.
      numbers[field as keyof Numbers] = given as number;
    } else if (hasOwn(defaults, field)) {
      if (field === "defaultSampleRate" ? typeof given !== "number" || !(given > 0) || given === Infinity : typeof given !== "string") bad(`its ${field} is not valid: ${shown(given)}`, field === "defaultSampleRate" && typeof given === "string" ? correct(field, given) : `Correct ${field}, or leave it out.`);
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
  const notes: Notes = { changed: [], refused: [] };
  const packed = pack(props, "props", notes) ?? null;
  if (notes.refused.length > 0) bad(`these values cannot be passed to a render: ${notes.refused.join(", ")}`, "Use only JSON values and dates in the props.");
  if (notes.changed.length > 0) {
    const what = "these values do not reach the component as they are, and it is the same in Remotion. A Map or a Set is an empty object there, a function is missing, and an object of a class has only its fields";
    diagnostics.push(problem("componentProp", `${name}: props`, `${what}: ${notes.changed.join(", ")}`, "Use only JSON values and dates in the props.", source, "warning"));
  }
  const works = !diagnostics.some(({ severity }) => severity === "error");
  return { numbers, text: works ? jsonOf({ id, ...numbers, defaults, props: packed } satisfies Metadata) : null, diagnostics };
}
