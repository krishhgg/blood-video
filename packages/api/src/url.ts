// URL and URLSearchParams, if the time follows the video: https://url.spec.whatwg.org/#api. They need no page.
import { type Address, cannotHavePort, decode, encode, FORM, hostAndPort, originOf, pathOf, read, type State, USER, write } from "./address.ts";
import { refuse } from "./problem.ts";

/** https://webidl.spec.whatwg.org/#es-USVString: half of a pair is U+FFFD. */
const textOf = (value: unknown): string => {
  if (typeof value === "symbol") throw new TypeError("Cannot convert a Symbol value to a string");
  return String(value).replace(/\p{Surrogate}/gu, "\ufffd");
};
const need = (given: number, count: number, what: string): void => {
  if (given < count) throw new TypeError(`${what} needs ${count === 1 ? "a value" : `${count} values`}`);
};

type Pair = [name: string, value: string];
/** #concept-urlencoded-parser */
const pairsIn = (text: string): Pair[] =>
  text.split("&").filter((one) => one !== "").map((one) => {
    const at = one.indexOf("=");
    return (at < 0 ? [one, ""] : [one.slice(0, at), one.slice(at + 1)]).map((part) => decode(part.replaceAll("+", " "))) as Pair;
  });
const formed = (text: string): string => encode(text, FORM).replaceAll("%20", "+");

/** https://webidl.spec.whatwg.org/#es-iterators: it reads the list as it is at each step. */
const steps = Object.create(Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())) as object, { [Symbol.toStringTag]: { value: "URLSearchParams Iterator", configurable: true } }) as object;
function walk<T>(list: () => readonly Pair[], pick: (pair: Pair) => T): IterableIterator<T> {
  let at = 0;
  const next = () => {
    const pair = list()[at];
    if (pair === undefined) return { done: true, value: undefined };
    at++;
    return { done: false, value: pick(pair) };
  };
  return Object.create(steps, { next: { value: next, writable: true, enumerable: true, configurable: true } }) as IterableIterator<T>;
}

let follow: (params: URLSearchParams, tell: (query: string) => void) => void;
let replace: (params: URLSearchParams, query: string | null) => void;
export class URLSearchParams {
  #list: Pair[] = [];
  /** Writes the query of the URL that this belongs to. */
  #tell: ((query: string) => void) | null = null;
  constructor(init: unknown = "") {
    if (Object(init) !== init) {
      const text = textOf(init);
      this.#list = pairsIn(text.startsWith("?") ? text.slice(1) : text);
      return;
    }
    const way = (init as Iterable<unknown>)[Symbol.iterator] as unknown;
    if (way !== undefined && way !== null) {
      for (const one of init as Iterable<unknown>) {
        if (Object(one) !== one) throw new TypeError("a part of the list is not a list");
        const pair = [...(one as Iterable<unknown>)].map(textOf);
        if (pair.length !== 2) throw new TypeError("each part of the list needs a name and a value");
        this.#list.push(pair as Pair);
      }
      return;
    }
    // https://webidl.spec.whatwg.org/#es-record
    const all = new Map<string, string>();
    for (const name of Reflect.ownKeys(init as object)) if (Reflect.getOwnPropertyDescriptor(init as object, name)?.enumerable) all.set(textOf(name), textOf((init as Record<string | symbol, unknown>)[name]));
    this.#list = [...all];
  }
  static {
    follow = (params, tell) => void (params.#tell = tell);
    replace = (params, query) => void (params.#list = pairsIn(query ?? ""));
  }
  get size(): number {
    return this.#list.length;
  }
  append(name: unknown, value: unknown): void {
    need(arguments.length, 2, "append()");
    this.#list.push([textOf(name), textOf(value)]);
    this.#changed();
  }
  delete(name: unknown, value: unknown = undefined): void {
    need(arguments.length, 1, "delete()");
    const is = this.#isOne(name, value);
    this.#list = this.#list.filter((pair) => !is(pair));
    this.#changed();
  }
  get(name: unknown): string | null {
    need(arguments.length, 1, "get()");
    return this.#list.find(this.#isOne(name, undefined))?.[1] ?? null;
  }
  getAll(name: unknown): string[] {
    need(arguments.length, 1, "getAll()");
    return this.#list.filter(this.#isOne(name, undefined)).map(([, value]) => value);
  }
  has(name: unknown, value: unknown = undefined): boolean {
    need(arguments.length, 1, "has()");
    return this.#list.some(this.#isOne(name, value));
  }
  set(name: unknown, value: unknown): void {
    need(arguments.length, 2, "set()");
    const pair: Pair = [textOf(name), textOf(value)];
    const at = this.#list.findIndex(([one]) => one === pair[0]);
    if (at < 0) this.#list.push(pair);
    else this.#list = [...this.#list.slice(0, at), pair, ...this.#list.slice(at + 1).filter(([one]) => one !== pair[0])];
    this.#changed();
  }
  /** By the numbers of the units, and equal names stay in their order. */
  sort(): void {
    this.#list = this.#list.toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    this.#changed();
  }
  forEach(run: (value: string, name: string, all: URLSearchParams) => void, self: unknown = undefined): void {
    if (typeof run !== "function") throw new TypeError("forEach() needs a function");
    for (const [name, value] of this) Reflect.apply(run, self, [value, name, this]);
  }
  entries(): IterableIterator<Pair> {
    return walk(() => this.#list, ([name, value]) => [name, value]);
  }
  keys(): IterableIterator<string> {
    return walk(() => this.#list, ([name]) => name);
  }
  values(): IterableIterator<string> {
    return walk(() => this.#list, ([, value]) => value);
  }
  declare [Symbol.iterator]: () => IterableIterator<Pair>;
  /** #concept-urlencoded-serializer */
  toString(): string {
    return this.#list.map((pair) => pair.map(formed).join("=")).join("&");
  }
  #isOne(name: unknown, value: unknown): (pair: Pair) => boolean {
    const [wanted, other] = [textOf(name), value === undefined ? null : textOf(value)];
    return (pair) => pair[0] === wanted && (other === null || pair[1] === other);
  }
  #changed(): void {
    this.#tell?.(this.toString());
  }
}

/** #api-url-parser. Null for a failure. */
function addressOf(url: unknown, base: unknown): Address | null {
  const [text, around] = [textOf(url), base === undefined ? null : textOf(base)];
  if (around === null) return read(text, null);
  const known = read(around, null);
  return known && read(text, known);
}
export class URL {
  #url: Address;
  readonly #params = new URLSearchParams();
  constructor(url: unknown, base: unknown = undefined) {
    need(arguments.length, 1, "new URL()");
    const found = addressOf(url, base);
    if (found === null) throw new TypeError("Failed to construct 'URL': Invalid URL");
    this.#url = found;
    replace(this.#params, found.query);
    follow(this.#params, (query) => void (this.#url.query = query === "" ? null : query));
  }
  static parse(url: unknown, base: unknown = undefined): URL | null {
    need(arguments.length, 1, "URL.parse()");
    const found = addressOf(url, base);
    return found && new URL(write(found));
  }
  static canParse(url: unknown, base: unknown = undefined): boolean {
    need(arguments.length, 1, "URL.canParse()");
    return addressOf(url, base) !== null;
  }
  static createObjectURL(_: unknown): never {
    return refuse("browserGlobal", "URL.createObjectURL()", "there is no page that could keep the file", "Put the file in public/ and use staticFile().");
  }
  static revokeObjectURL(_: unknown): never {
    return refuse("browserGlobal", "URL.revokeObjectURL()", "there is no page that could keep the file", "Put the file in public/ and use staticFile().");
  }
  get href(): string {
    return write(this.#url);
  }
  set href(value: unknown) {
    const found = read(textOf(value), null);
    if (found === null) throw new TypeError("Failed to set the 'href' property on 'URL': Invalid URL");
    this.#url = found;
    replace(this.#params, found.query);
  }
  get origin(): string {
    return originOf(this.#url);
  }
  get protocol(): string {
    return `${this.#url.scheme}:`;
  }
  set protocol(value: unknown) {
    this.#change(`${textOf(value)}:`, "scheme");
  }
  get username(): string {
    return this.#url.username;
  }
  set username(value: unknown) {
    const text = textOf(value);
    if (!cannotHavePort(this.#url)) this.#url.username = encode(text, USER);
  }
  get password(): string {
    return this.#url.password;
  }
  set password(value: unknown) {
    const text = textOf(value);
    if (!cannotHavePort(this.#url)) this.#url.password = encode(text, USER);
  }
  get host(): string {
    return hostAndPort(this.#url);
  }
  set host(value: unknown) {
    const text = textOf(value);
    if (typeof this.#url.path !== "string") this.#change(text, "host");
  }
  get hostname(): string {
    return this.#url.host ?? "";
  }
  set hostname(value: unknown) {
    const text = textOf(value);
    if (typeof this.#url.path !== "string") this.#change(text, "hostname");
  }
  get port(): string {
    return String(this.#url.port ?? "");
  }
  set port(value: unknown) {
    const text = textOf(value);
    if (cannotHavePort(this.#url)) return;
    if (text === "") this.#url.port = null;
    else this.#change(text, "port");
  }
  get pathname(): string {
    return pathOf(this.#url);
  }
  set pathname(value: unknown) {
    const text = textOf(value);
    if (typeof this.#url.path === "string") return;
    this.#url.path = [];
    this.#change(text, "path");
  }
  get search(): string {
    return this.#url.query ? `?${this.#url.query}` : "";
  }
  set search(value: unknown) {
    const given = textOf(value);
    const text = given.replace(/[\t\n\r]/g, "");
    if (given === "" || text === "?") this.#url.query = null; // The standard keeps the "?" for "?", Chrome does not.
    else this.#change(text.startsWith("?") ? text.slice(1) : text, "query");
    replace(this.#params, this.#url.query);
  }
  get searchParams(): URLSearchParams {
    return this.#params;
  }
  get hash(): string {
    return this.#url.fragment ? `#${this.#url.fragment}` : "";
  }
  set hash(value: unknown) {
    const text = textOf(value);
    if (text === "") this.#url.fragment = null;
    else this.#change(text.startsWith("#") ? text.slice(1) : text, "fragment");
  }
  toString(): string {
    return write(this.#url);
  }
  toJSON(): string {
    return write(this.#url);
  }
  /** What the text is wrong for stays as it is. A failure tells nobody, as in a browser. */
  #change(text: string, from: State): void {
    read(text, null, this.#url, from);
  }
}

/** https://webidl.spec.whatwg.org/#js-attributes and #js-operations: all of them are listed. */
for (const [one, name] of [[URL, "URL"], [URLSearchParams, "URLSearchParams"]] as const) {
  const parts = one.prototype as object;
  for (const key of Object.getOwnPropertyNames(parts)) if (key !== "constructor") Object.defineProperty(parts, key, { enumerable: true });
  Object.defineProperty(parts, Symbol.toStringTag, { value: name, configurable: true });
}
Object.defineProperty(URLSearchParams.prototype, Symbol.iterator, { value: URLSearchParams.prototype.entries, writable: true, configurable: true });
for (const name of ["parse", "canParse", "createObjectURL", "revokeObjectURL"]) Object.defineProperty(URL, name, { enumerable: true });
