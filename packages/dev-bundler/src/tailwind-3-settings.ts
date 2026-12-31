// The settings of Tailwind 3, tailwind.config.*, read as text. Nothing of them runs, so only plain data can be read: texts, numbers,
// lists and objects, also through a `const` of the same file. Anything else is an error with its place.
import { SourceMap, type SourceMapPayload } from "node:module";
import * as esbuild from "esbuild";
import type { Explanation } from "./diagnostics.ts";

export type Data = string | number | boolean | null | undefined | Data[] | { [name: string]: Data };
export type Settings = { [name: string]: Data };

/** What stops the reading. `line` counts from 1 and `column` from 0, in the file as it is written. */
export class NotPlain extends Error {
  readonly detail: Explanation;
  readonly line: number;
  readonly column: number;
  constructor(detail: Explanation, line: number, column: number) {
    super(detail.message);
    this.detail = detail;
    this.line = line;
    this.column = column;
  }
}

/** Deepest nesting of lists and objects. */
const MAX_DEPTH = 100;

/** One token of what esbuild prints: a text, a number, a name, or a single sign, after spaces and comments. */
const TOKEN = /(?:\s|\/\/[^\n]*|\/\*[^]*?\*\/)*(?:("(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*'|`(?:[^`\\$]|\\[^]|\$(?!\{))*`)|((?:0[xX][\da-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?![\w$]))|([\p{ID_Start}$_][\p{ID_Continue}$]*)|(\.\.\.|=>|(?!\/[/*])\S))/uy;

interface Token {
  kind: "text" | "number" | "name" | "sign" | "end";
  text: string;
  at: number;
}

function tokensOf(code: string): Token[] {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  for (let found = TOKEN.exec(code); found !== null; found = TOKEN.exec(code)) {
    const [, text, number, name, sign] = found;
    const [kind, value] = text !== undefined ? (["text", text] as const) : number !== undefined ? (["number", number] as const) : name !== undefined ? (["name", name] as const) : (["sign", sign!] as const);
    tokens.push({ kind, text: value, at: TOKEN.lastIndex - value.length });
  }
  tokens.push({ kind: "end", text: "", at: code.length });
  return tokens;
}

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", 0: "\0", "\n": "" };
/** The value of a text in quotes, as esbuild prints it. */
const valueOf = (quoted: string) =>
  quoted.slice(1, -1).replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|([^]))/gi, (_, long?: string, four?: string, two?: string, sign?: string) => {
    const code = long ?? four ?? two;
    return code === undefined ? (ESCAPES[sign!] ?? sign!) : String.fromCodePoint(Number.parseInt(code, 16));
  });

const CSS_INSTEAD = "Write what it does as CSS in the stylesheet";
/** What a setting is that loads code, by its name at the top. */
const CODE: Record<string, string> = { plugins: "a plugin of Tailwind 3 is code, and it is not run here", presets: "a preset of Tailwind 3 is code, and it is not run here" };

class Reader {
  readonly #tokens: Token[];
  readonly #known = new Map<string, Data>();
  readonly #stop: (detail: Explanation, at: number) => NotPlain;
  /** The names of the settings that lead to the value that is read. */
  readonly #path: string[] = [];
  readonly #advice: string;
  #next = 0;

  constructor(code: string, advice: string, stop: (detail: Explanation, at: number) => NotPlain) {
    this.#tokens = tokensOf(code);
    this.#advice = advice;
    this.#stop = stop;
  }

  get #now(): Token {
    return this.#tokens[this.#next]!;
  }

  #isAtEnd = () => this.#now.kind === "end";

  #take(text: string): boolean {
    const { kind, text: found } = this.#now;
    if (found !== text || kind === "text") return false;
    this.#next += 1;
    return true;
  }

  /** The next token, if it is of this kind. */
  #takeOne(kind: Token["kind"]): string | null {
    const now = this.#now;
    if (now.kind !== kind) return null;
    this.#next += 1;
    return now.text;
  }

  #refuse(what: string, at = this.#now.at): NotPlain {
    const [first] = this.#path;
    const reason = first === undefined ? undefined : CODE[first];
    if (reason !== undefined) return this.#stop({ code: "cssNeedsCompiler", feature: `${first}: ${this.#package() ?? "code"}`, message: reason, fix: `${CSS_INSTEAD}, and remove it. Or ${this.#advice}` }, at);
    const feature = this.#path.length === 0 ? "the settings of Tailwind" : this.#path.join(".");
    return this.#stop({ code: "cssNeedsCompiler", feature, message: `the settings are only read and not run, and ${what} is no plain data`, fix: `Write the values themselves: texts, numbers, lists and objects. Or ${this.#advice}` }, at);
  }

  /** The package that require() names here, or the name of the variable. */
  #package(): string | null {
    const [name, open, path] = this.#tokens.slice(this.#next, this.#next + 3);
    if (name!.kind !== "name") return null;
    return name!.text === "require" && open?.text === "(" && path?.kind === "text" ? valueOf(path.text) : (this.#imported.get(name!.text) ?? name!.text);
  }
  readonly #imported = new Map<string, string>();

  /** The object that the file exports. */
  file(): Settings {
    let found: Data;
    let isFound = false;
    while (!this.#isAtEnd()) {
      if (this.#take(";")) continue;
      const { kind, at } = this.#now;
      if (kind === "text") {
        // "use strict"
        this.#next += 1;
      } else if (this.#take("import")) {
        this.#import(at);
      } else if (this.#take("const") || this.#take("let") || this.#take("var")) {
        do this.#variable(at);
        while (this.#take(","));
      } else if ((this.#take("export") && this.#take("default")) || this.#exports()) {
        found = this.#value(0);
        isFound = true;
      } else {
        throw this.#refuse("this", at);
      }
      if (!this.#take(";") && !this.#isAtEnd()) throw this.#refuse("this");
    }
    if (!isFound || typeof found !== "object" || found === null || Array.isArray(found)) throw this.#refuse("a file without an object as its export", 0);
    return found;
  }

  #exports(): boolean {
    const start = this.#next;
    if (this.#take("module") && this.#take(".") && this.#take("exports") && this.#take("=")) return true;
    this.#next = start;
    return false;
  }

  /** An import is an error only where something uses it. */
  #import(at: number): void {
    const names: string[] = [];
    let text = this.#takeOne("text");
    for (; text === null; text = this.#takeOne("text")) {
      const name = this.#takeOne("name");
      if (name !== null) names.push(name);
      else if (this.#takeOne("sign") === null) throw this.#refuse("this", at);
    }
    const path = valueOf(text);
    for (const name of names) this.#imported.set(name, path);
  }

  #variable(at: number): void {
    const name = this.#takeOne("name");
    if (name === null || !this.#take("=")) throw this.#refuse("this", at);
    if (this.#now.text === "require" && this.#now.kind === "name") {
      const path = this.#package()!;
      const start = this.#now.at;
      this.#next += 1;
      if (!(this.#take("(") && this.#takeOne("text") !== null && this.#take(")")) || ![";", ","].includes(this.#now.text)) throw this.#refuse("a call", start);
      this.#imported.set(name, path);
      return;
    }
    this.#known.set(name, this.#value(0));
  }

  #value(depth: number): Data {
    const { kind, text, at } = this.#now;
    if (depth > MAX_DEPTH) throw this.#refuse("something as deep as this");
    const value = this.#plain(depth);
    // What follows would change it, as in `a.b`, `"a" + b`, `f()` and `a ? b : c`.
    if (this.#now.kind !== "end" && ![",", "]", "}", ";", ")"].includes(this.#now.text)) throw this.#refuse(kind === "name" && this.#now.text === "(" ? `the call of ${text}` : "a computed value", at);
    return value;
  }

  #plain(depth: number): Data {
    const { kind, text, at } = this.#now;
    if (kind === "text" || kind === "number") {
      this.#next += 1;
      return kind === "text" ? valueOf(text) : Number(text);
    }
    if (kind === "name") {
      const constants: Record<string, Data> = { true: true, false: false, null: null, undefined, Infinity };
      if (Object.hasOwn(constants, text)) {
        this.#next += 1;
        return constants[text];
      }
      if (this.#known.has(text)) {
        this.#next += 1;
        return this.#known.get(text);
      }
      if (text === "function" || text === "async" || text === "class") throw this.#refuse(text === "class" ? "a class" : "a function");
      if (this.#tokens[this.#next + 1]?.text === "=>") throw this.#refuse("a function");
      if (text === "require") throw this.#refuse("require()");
      throw this.#refuse(this.#imported.has(text) ? `${text}, which comes from "${this.#imported.get(text)}",` : text);
    }
    if (this.#take("-")) {
      if (this.#now.kind !== "number") throw this.#refuse("a computed value", at);
      this.#next += 1;
      return -Number(this.#tokens[this.#next - 1]!.text);
    }
    if (this.#take("(")) {
      const isFunction = this.#isFunction();
      if (isFunction) throw this.#refuse("a function", at);
      const inner = this.#value(depth + 1);
      if (!this.#take(")")) throw this.#refuse("a computed value", at);
      return inner;
    }
    if (this.#take("[")) return this.#list(depth);
    if (this.#take("{")) return this.#object(depth);
    throw this.#refuse(text === "/" ? "a regular expression" : text === "`" ? "a text with ${}" : "this");
  }

  /** Whether an arrow follows the bracket that is open here. */
  #isFunction(): boolean {
    let open = 1;
    let at = this.#next;
    for (; open > 0 && this.#tokens[at]!.kind !== "end"; at += 1) {
      const { kind, text } = this.#tokens[at]!;
      if (kind === "sign") open += Number("([{".includes(text)) - Number(")]}".includes(text));
    }
    return this.#tokens[at]?.text === "=>";
  }

  #list(depth: number): Data[] {
    const list: Data[] = [];
    while (!this.#take("]")) {
      if (this.#now.text === "..." && this.#now.kind === "sign") throw this.#refuse('"..."');
      list.push(this.#value(depth + 1));
      if (!this.#take(",") && this.#now.text !== "]") throw this.#refuse("this");
    }
    return list;
  }

  #object(depth: number): { [name: string]: Data } {
    const object: { [name: string]: Data } = {};
    while (!this.#take("}")) {
      const { kind, text, at } = this.#now;
      if (text === "..." && kind === "sign") throw this.#refuse('"..."');
      let name: string;
      if (this.#take("[")) {
        name = String(this.#value(depth + 1));
        if (!this.#take("]")) throw this.#refuse("a computed name", at);
      } else if (kind === "sign") {
        throw this.#refuse("this");
      } else {
        this.#next += 1;
        name = kind === "text" ? valueOf(text) : kind === "number" ? String(Number(text)) : text;
      }
      if (name === "__proto__") throw this.#refuse("__proto__", at);
      this.#path.push(name);
      if (this.#now.text === "(" || (kind === "name" && this.#now.kind === "name")) throw this.#refuse("a function", at);
      if (this.#take(":")) {
        object[name] = this.#value(depth + 1);
      } else {
        // `{ colors }`
        this.#next -= 1;
        object[name] = this.#value(depth + 1);
      }
      this.#path.pop();
      if (!this.#take(",") && this.#now.text !== "}") throw this.#refuse("this");
    }
    return object;
  }
}

/** `advice` goes on after "Or". Throws NotPlain. */
export async function readSettings(code: string, name: string, advice: string): Promise<Settings> {
  // Takes out the types, and leaves few ways to write a thing.
  const loader = /ts$/.test(name) ? "ts" : "js";
  let made: esbuild.TransformResult;
  try {
    made = await esbuild.transform(code, { loader, charset: "utf8", legalComments: "none", target: "esnext", sourcemap: "external", sourcefile: "settings", logLevel: "silent" });
  } catch (error) {
    const [first] = (error as esbuild.TransformFailure).errors ?? [];
    if (first === undefined) throw error;
    const column = Buffer.from(first.location?.lineText ?? "").subarray(0, first.location?.column).toString().length;
    throw new NotPlain({ code: "invalidCode", feature: "the settings of Tailwind", message: first.text, fix: "Fix the code at this position." }, first.location?.line ?? 1, column);
  }
  const map = new SourceMap(JSON.parse(made.map) as SourceMapPayload);
  const stop = (detail: Explanation, at: number) => {
    const lines = made.code.slice(0, at).split("\n");
    const entry = map.findEntry(lines.length - 1, lines.at(-1)!.length);
    return "originalLine" in entry ? new NotPlain(detail, entry.originalLine + 1, entry.originalColumn) : new NotPlain(detail, 1, 0);
  };
  return new Reader(made.code, advice, stop).file();
}
