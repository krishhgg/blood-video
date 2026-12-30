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
  fontSource: "BV4001",
  fontFailed: "BV4002",
  fontForgotten: "BV4003",
  fontMissing: "BV4010",
  audio: "BV7001",
  tooLarge: "BV9001",
} as const;

// Diagnostics quote the project's text, and the contract has no place for half of a surrogate pair.
const wellFormed = (text: string) => text.replace(/\p{Surrogate}/gu, "\uFFFD");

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

// Problems met while project code runs. A project can catch the error that refuse() throws, so the record is what counts.
let noted: Diagnostic[] = [];
export const note = (found: Diagnostic): void => append(noted, found);
export function takeNoted(): Diagnostic[] {
  const taken = noted;
  noted = [];
  return taken;
}

export const errorText = (error: unknown): string => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));

/** Thrown after its diagnostic has been noted. */
export class Refusal extends Error {
  override name = "Refusal";
  readonly #found: Diagnostic;
  constructor(found: Diagnostic) {
    super(`${found.feature}: ${found.message}${found.fix === "" ? "" : ` ${found.fix}`}`);
    this.#found = found;
  }
  /** What was noted for this error, or null for any other value. A project cannot make one of these with another diagnostic. */
  static found(error: unknown): Diagnostic | null {
    return typeof error === "object" && error !== null && #found in error ? error.#found : null;
  }
}

export const refusal = (found: Diagnostic): Refusal => new Refusal(found);

export function refuse(...details: Parameters<typeof problem>): never {
  const found = problem(...details);
  note(found);
  throw refusal(found);
}
