// What cannot be rendered as written. The fields and the codes are described in docs/contracts/diagnostics.md.

export interface SourcePosition {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

export interface Diagnostic {
  code: string;
  severity: "error" | "warning";
  feature: string;
  message: string;
  source: SourcePosition | null;
  fix: string;
}

export const CODES = {
  reactDom: "BV1006",
  componentFailed: "BV3001",
  cancelled: "BV3002",
  apiPart: "BV3003",
  componentProp: "BV3004",
  eventHandler: "BV3005",
  elementAccess: "BV3006",
  browserGlobal: "BV3007",
  notRepeatable: "BV3008",
  neverContinued: "BV3009",
  badComposition: "BV3010",
  styleValue: "BV3011",
  rawHtml: "BV3012",
  neverSettles: "BV3013",
  timerLeft: "BV3014",
  motionComponent: "BV3016",
  ownRandom: "BV3017",
  caughtBrowserGlobal: "BV3018",
  reactRemoved: "BV3019",
  listIncomplete: "BV3032",
  timeFollows: "BV3033",
  randomRepeats: "BV3034",
  tooLate: "BV3035",
  elementSize: "BV3036",
  mayDiffer: "BV5013",
  fontSource: "BV4001",
  fontFailed: "BV4002",
  fontForgotten: "BV4003",
  fontMissing: "BV4010",
  audio: "BV7001",
  tooLarge: "BV9001",
} as const;

// Diagnostics quote the project's text, and the contract has no place for half of a surrogate pair.
// The function is taken here, before the project can put its own on String.prototype.
const { toWellFormed } = String.prototype as unknown as { toWellFormed(this: string): string };
const { apply } = Reflect;
const wellFormed = (text: string): string => apply(toWellFormed, text, []);

export function problem(code: keyof typeof CODES, feature: string, message: string, fix: string, source: SourcePosition | null = null, severity: Diagnostic["severity"] = "error"): Diagnostic {
  return { code: CODES[code], severity, feature: wellFormed(feature), message: wellFormed(message), source, fix: wellFormed(fix) };
}

const { defineProperty } = Object;
/** Also if a project has put a setter for "0" on Array.prototype or Object.prototype, which an assignment would call. */
const append = (to: Diagnostic[], found: Diagnostic): void =>
  void defineProperty(to, to.length, { __proto__: null, value: found, writable: true, enumerable: true, configurable: true } as PropertyDescriptor);

/** Without JSON, where a toJSON on Array.prototype or Object.prototype would make different problems look the same. */
export function addNew(to: Diagnostic[], found: Diagnostic): void {
  for (let i = 0; i < to.length; i++) {
    const one = to[i]!;
    const a = one.source;
    const b = found.source;
    const samePlace = a === b || (a !== null && b !== null && a.file === b.file && a.line === b.line && a.column === b.column);
    if (samePlace && one.code === found.code && one.severity === found.severity && one.feature === found.feature && one.message === found.message && one.fix === found.fix) return;
  }
  append(to, found);
}

const { exec } = RegExp.prototype;
/** What BV3007 says about JavaScript itself, languages and Node. It is the same if the time follows the video. */
const NOT_OF_PAGE = /^(?:(?:Intl|Number|BigInt|Date|String|process|structuredClone)(?![\w$])|the date )/;
/**
 * Whether one of these errors is about the page: a part of it, an element behind a ref, or a component of motion that moves. If the time
 * follows the video, there is a page. Warnings do not count, because those frames have a picture. Without iterators, as in addNew().
 */
export function needsPage(found: readonly Diagnostic[]): boolean {
  for (let i = 0; i < found.length; i++) {
    const { code, severity, feature } = found[i]!;
    if (severity !== "error") continue;
    if (code === CODES.elementAccess || code === CODES.motionComponent || (code === CODES.browserGlobal && apply(exec, NOT_OF_PAGE, [feature]) === null)) return true;
  }
  return false;
}

// Problems met while project code runs. A project can catch the error that refuse() throws, so the record is what counts.
let noted: Diagnostic[] = [];
export const note = (found: Diagnostic): void => append(noted, found);
export const notedNeedsPage = (): boolean => needsPage(noted);
export function takeNoted(): Diagnostic[] {
  const taken = noted;
  noted = [];
  return taken;
}

export const errorText = (error: unknown): string => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));

/** null also if whoever made the error has put something there that is no text, or that throws when it is read. */
export function stackOf(error: Error): string | null {
  try {
    const { stack } = error;
    return typeof stack === "string" ? stack : null;
  } catch {
    return null;
  }
}

// Which problem an error of ours stands for. A project gets hold of the error and of everything that can be reached from it, so
// nothing there says it. Only refusal() writes here, and the map has its own get and set, which a project cannot reach either.
const refusals = new WeakMap<object, Diagnostic>();
defineProperty(refusals, "get", { value: refusals.get });
defineProperty(refusals, "set", { value: refusals.set });
const PlainError = Error;

/** The error to throw for a problem that has been noted or kept. */
export function refusal(found: Diagnostic): Error {
  const error = new PlainError(`${found.feature}: ${found.message}${found.fix === "" ? "" : `. ${found.fix}`}`);
  defineProperty(error, "name", { __proto__: null, value: "Refusal", writable: true, enumerable: true, configurable: true } as PropertyDescriptor);
  refusals.set(error, found);
  return error;
}
/** The problem that this error of refusal() stands for, or null for every other value. */
export const refusalOf = (thrown: unknown): Diagnostic | null => refusals.get(thrown as object) ?? null;

// The parameters have names because passing on a rest parameter would call the iterator of Array.prototype.
export function refuse(code: keyof typeof CODES, feature: string, message: string, fix: string, source: SourcePosition | null = null): never {
  const found = problem(code, feature, message, fix, source);
  note(found);
  throw refusal(found);
}
