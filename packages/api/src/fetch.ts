// fetch(), Response and Headers, as https://fetch.spec.whatwg.org describes them. The host loads each request once for the whole render,
// so all frames get the same answer. What is marked as recorded was seen in Remotion 4.0.550 with Chrome for Testing on Linux arm64.
import { openHolds } from "./delay.ts";
import { type Answer, fetching } from "./host.ts";
import { note, problem, refusal } from "./problem.ts";
import { jsonOf } from "./text.ts";

type Pair = [name: string, value: string];
interface Open {
  name: string;
  url: string;
  headers: Pair[];
  settle: (answer: Answer) => void;
}

const { parse } = JSON;
const PUBLIC = "/public/";
/** Recorded: these types belong to these endings, in capitals too. An ending that is not here had none, or nobody has looked. */
const TYPES: Record<string, string> = {
  __proto__: null as never,
  css: "text/css; charset=utf-8", csv: "text/csv; charset=utf-8", html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8", md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8", vtt: "text/vtt; charset=utf-8",
  xml: "text/xml; charset=utf-8", srt: "application/x-subrip", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", mp3: "audio/mpeg",
  wav: "audio/x-wav", mp4: "video/mp4", otf: "font/otf", ttf: "font/ttf", woff: "font/woff", woff2: "font/woff2", glb: "model/gltf-binary", wasm: "application/wasm",
};

const MOST_SHOWN = 200;
/** For people. A key can be behind a "?" or "#", and a password before an "@". */
function shown(url: string): string {
  const end = url.search(/[?#]/);
  const head = end < 0 ? url : url.slice(0, end);
  const at = url.lastIndexOf("@");
  const scheme = /^https?:\/\//i.exec(head)?.[0] ?? "";
  const rest = at < 0 ? head.slice(scheme.length) : at > head.length ? "" : `…${head.slice(at + 1)}`;
  const text = `${scheme}${rest}${end < 0 ? "" : `${url[end]}…`}`;
  return text.length > MOST_SHOWN ? `${text.slice(0, MOST_SHOWN)}…` : text;
}
const nameOf = (url: string) => `fetch(${JSON.stringify(shown(url))})`;
const LOCAL = "Check the address, or put the file into public/ and use staticFile().";

/** Also counts if the project catches the error: it would go on and draw another picture. */
function refused(code: "fetchFailed" | "apiPart", feature: string, message: string, fix: string): Promise<never> {
  const found = problem(code, feature, message, fix);
  note(found);
  return Promise.reject(refusal(found));
}
const warn = (feature: string, message: string, fix: string) => note(problem("fetchDiffers", feature, message, fix, null, "warning"));

// ---- Headers

/** Fetch Standard, "forbidden request-header". A browser leaves them out without a word. */
const FORBIDDEN = /^(accept-charset|accept-encoding|access-control-request-(headers|method|private-network)|connection|content-length|cookie2?|date|dnt|expect|host|keep-alive|origin|referer|set-cookie|te|trailer|transfer-encoding|upgrade|via|(proxy|sec)-.*)$/;
/** Fetch Standard, "CORS-safelisted response-header name": what a page may see of another server without its word. */
const SAFE = /^(cache-control|content-language|content-length|content-type|expires|last-modified|pragma)$/;

class Headers {
  readonly #all = new Map<string, string>();
  constructor(from?: unknown) {
    if (from === undefined) return;
    if (Object(from) !== from) throw new TypeError("Headers needs an object, a list of pairs or other headers");
    const pairs = typeof (from as Iterable<unknown>)[Symbol.iterator] === "function" ? [...(from as Iterable<Iterable<unknown>>)].map((pair) => [...pair]) : Object.entries(from as object);
    for (const pair of pairs) {
      if (pair.length !== 2) throw new TypeError("each header needs a name and a value");
      this.append(pair[0], pair[1]);
    }
  }
  #name(name: unknown): string {
    // RFC 9110, 5.6.2.
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(String(name))) throw new TypeError(`${JSON.stringify(String(name))} is no name of a header`);
    return String(name).toLowerCase();
  }
  #value(value: unknown): string {
    const text = String(value).replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, "");
    if (/[\0\n\r]|[^\0-\xff]/.test(text)) throw new TypeError("a header has a value that is not valid");
    return text;
  }
  append(name: unknown, value: unknown): void {
    const key = this.#name(name);
    const text = this.#value(value);
    const before = this.#all.get(key);
    this.#all.set(key, before === undefined ? text : `${before}, ${text}`);
  }
  set(name: unknown, value: unknown): void {
    this.#all.set(this.#name(name), this.#value(value));
  }
  get(name: unknown): string | null {
    return this.#all.get(this.#name(name)) ?? null;
  }
  has(name: unknown): boolean {
    return this.#all.has(this.#name(name));
  }
  delete(name: unknown): void {
    this.#all.delete(this.#name(name));
  }
  /** A page never sees one. */
  getSetCookie(): string[] {
    return [];
  }
  entries(): IterableIterator<Pair> {
    return [...this.#all].sort(([a], [b]) => (a < b ? -1 : 1))[Symbol.iterator]();
  }
  keys(): IterableIterator<string> {
    return [...this.entries()].map(([name]) => name)[Symbol.iterator]();
  }
  values(): IterableIterator<string> {
    return [...this.entries()].map(([, value]) => value)[Symbol.iterator]();
  }
  forEach(run: (value: string, name: string, all: Headers) => void, self?: unknown): void {
    for (const [name, value] of this.entries()) run.call(self, value, name, this);
  }
  [Symbol.iterator](): IterableIterator<Pair> {
    return this.entries();
  }
  get [Symbol.toStringTag](): string {
    return "Headers";
  }
}

// ---- Response

interface Made {
  name: string;
  status: number;
  statusText: string;
  /** Null for a file of the project. */
  url: string | null;
  redirected: boolean;
  headers: Headers;
  /** Null if there is none, as after HEAD. */
  body: number | null;
  /** Why nobody may read the body. */
  isMissing: boolean;
}
/** Only this file can make a Response, because nobody else has it. */
const OURS = {};

class Response {
  readonly #made: Made;
  #isUsed = false;
  constructor(key?: unknown, made?: Made) {
    if (key !== OURS) {
      const found = problem("apiPart", "new Response()", "a project cannot make a Response itself yet", "Use the value directly.");
      note(found);
      throw refusal(found);
    }
    this.#made = made!;
  }
  get ok(): boolean {
    return this.#made.status >= 200 && this.#made.status <= 299;
  }
  get status(): number {
    return this.#made.status;
  }
  get statusText(): string {
    return this.#made.statusText;
  }
  get headers(): Headers {
    return this.#made.headers;
  }
  get redirected(): boolean {
    return this.#made.redirected;
  }
  get type(): string {
    return this.#made.url === null ? "basic" : "cors";
  }
  get url(): string {
    const { url, name } = this.#made;
    if (url !== null) return url;
    const found = problem("apiPart", `the url of ${name}`, "it has the port of a server that does not exist here", "Use the address that you gave to fetch().");
    note(found);
    throw refusal(found);
  }
  get bodyUsed(): boolean {
    return this.#isUsed;
  }
  async #read(asText: boolean): Promise<string | ArrayBuffer> {
    const { name, body, isMissing } = this.#made;
    if (this.#isUsed) throw new TypeError(`the body of ${name} has already been read`);
    // Recorded: a JSON text with the folder on the computer in it, so a project that does not look at `ok` gets an object and no error.
    if (isMissing) return refused("fetchFailed", name, "the project reads the content of a file that is not in public/", "Check the name, also upper and lower case, or look at `ok` before reading.");
    this.#isUsed = body !== null;
    if (body === null) return asText ? "" : new ArrayBuffer(0);
    return fetching!.body(body, asText);
  }
  text(): Promise<string> {
    return this.#read(true) as Promise<string>;
  }
  async json(): Promise<unknown> {
    return parse(await this.text());
  }
  arrayBuffer(): Promise<ArrayBuffer> {
    return this.#read(false) as Promise<ArrayBuffer>;
  }
  async bytes(): Promise<Uint8Array> {
    return new Uint8Array(await this.arrayBuffer());
  }
  clone(): Response {
    if (this.#isUsed) throw new TypeError(`the body of ${this.#made.name} has already been read, so it cannot be copied`);
    return new Response(OURS, { ...this.#made, headers: new Headers(this.#made.headers) });
  }
  blob(): Promise<never> {
    return refused("apiPart", "blob() of a Response", "it is not supported yet", "Use text(), json() or arrayBuffer().");
  }
  formData(): Promise<never> {
    return refused("apiPart", "formData() of a Response", "it is not supported yet", "Use text(), json() or arrayBuffer().");
  }
  get body(): null {
    if (this.#made.body === null) return null;
    const found = problem("apiPart", "the body of a Response as a stream", "it is not supported yet", "Use text(), json() or arrayBuffer().");
    note(found);
    throw refusal(found);
  }
  get [Symbol.toStringTag](): string {
    return "Response";
  }
}
for (const one of [Headers, Response]) Object.freeze(one.prototype);

// ---- fetch()

let open: Open[] = [];
let isCalculating = false;
/** Nothing is drawn while calculateMetadata() runs, and Remotion waits for its promise. So no delayRender() is needed there. */
export const setCalculating = (now: boolean): void => void (isCalculating = now);

/** Sends all requests of this moment together, so that the host can load them side by side. */
function send(): void {
  const all = open;
  open = [];
  // Asked only now, because a component may call delayRender() just after fetch().
  if (!isCalculating && openHolds().length === 0) {
    for (const { name } of all) warn(name, "nothing holds the frame while this loads. In Remotion the picture may be taken before the answer is there, and here every frame has it", "Call delayRender() before fetch(), and continueRender() when the data is in the state.");
  }
  let answers: Answer[];
  try {
    answers = parse(fetching!.ask(jsonOf(all.map(({ url, headers }) => ({ url, headers })))));
    if (answers.length !== all.length) throw new Error(`the host gave ${answers.length} answers for ${all.length} requests`);
  } catch (error) {
    const failed = error instanceof Error ? error.message : String(error);
    answers = all.map(() => ({ failed }));
  }
  // In the order of the calls, and never in that of the network.
  all.forEach(({ settle }, at) => settle(answers[at]!));
}
function ask(name: string, url: string, headers: Pair[]): Promise<Answer> {
  return new Promise((settle) => {
    if (open.push({ name, url, headers, settle }) === 1) void Promise.resolve().then(send);
  });
}

/** What the project may ask for. Null for what cannot change the picture here. */
function optionProblem(options: Record<string, unknown>, isOwn: boolean): [what: string, why: string] | null {
  const { method = "GET", body, redirect = "follow", mode = "cors", integrity = "", signal } = options;
  const verb = String(method).toUpperCase();
  if (body !== undefined && body !== null) return ["body", "sending something is not supported yet"];
  if (verb !== "GET" && !(verb === "HEAD" && isOwn)) return [`method ${JSON.stringify(String(method))}`, isOwn ? "only GET and HEAD are supported" : "only GET is supported for an address on the web"];
  if (redirect !== "follow") return [`redirect ${JSON.stringify(redirect)}`, 'only "follow" is supported'];
  if (mode !== "cors" && !(mode === "same-origin" && isOwn)) return [`mode ${JSON.stringify(mode)}`, 'only "cors" is supported'];
  if (integrity !== "") return ["integrity", "it is not supported yet"];
  if (signal !== undefined && signal !== null && typeof (signal as { aborted?: unknown }).aborted !== "boolean") throw new TypeError("the signal of fetch() must be an AbortSignal");
  return null;
}

/** The path without "." and "..", which may be written with "%2e": https://url.spec.whatwg.org/#path-state */
function withoutDots(path: string): string {
  const kept: string[] = [];
  const parts = path.replace(/^(\.?\/)+/, "").split("/");
  for (const [i, part] of parts.entries()) {
    const plain = part.replace(/%2e/gi, ".");
    if (plain === "..") kept.pop();
    else if (plain !== ".") kept.push(part);
    if (i === parts.length - 1 && (plain === "." || plain === "..")) kept.push("");
  }
  return `/${kept.join("/")}`;
}
/**
 * Recorded with the page at "/": "public/a.json" and "/public/a.json" are the same file. Null for any other address of the project, also for
 * one that leads out of public/. As in a browser, line ends count for nothing, and "\\" is "/". There, "%2F" and "%5C" stay part of a name. But
 * no file has a "/" in its name, and with "%5C" as "/" the path must not lead out either, because a host may read it so.
 */
function ownPath(url: string): string | null {
  const written = url.replace(/[\t\n\r]/g, "").replace(/[?#].*$/s, "").replaceAll("\\", "/");
  if (/^(\/\/|[a-z][a-z\d+.-]*:)/i.test(written) || /%2f/i.test(written)) return null;
  const path = withoutDots(written);
  return path.startsWith(PUBLIC) && withoutDots(written.replace(/%5c/gi, "/")).startsWith(PUBLIC) ? path : null;
}

function answerOwn(name: string, path: string, isHead: boolean, answer: Answer): Response | Promise<never> {
  if ("failed" in answer) return refused("fetchFailed", name, answer.failed, "Check the file in public/.");
  const isMissing = answer.status === 404;
  if (isMissing) warn(name, "this file is not in public/, so the project gets the status 404", "Check the name, also upper and lower case.");
  const headers = new Headers(answer.headers);
  const type = isMissing ? "application/json" : TYPES[/\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? ""];
  if (type !== undefined) headers.set("content-type", type);
  const body = isHead ? null : answer.body;
  return new Response(OURS, { name, status: answer.status, statusText: isMissing ? "Not Found" : "OK", url: null, redirected: false, headers, body, isMissing: isMissing && !isHead });
}

function answerWeb(name: string, answer: Answer): Response | Promise<never> {
  // As in a browser, the project gets a TypeError with this text (recorded).
  if ("failed" in answer) {
    note(problem("fetchFailed", name, answer.failed, LOCAL));
    return Promise.reject(new TypeError("Failed to fetch"));
  }
  const all = new Headers(answer.headers);
  const allowed = all.get("access-control-allow-origin");
  // The page of a render is on a port of the own computer.
  if (allowed !== "*" && !/^http:\/\/localhost(:\d+)?$/.test(allowed ?? "")) {
    warn(name, "this server does not let other pages read its answer: the header access-control-allow-origin is missing or names another page. In Remotion this call fails, and here the project gets the answer", "Put the file into public/ and use staticFile(), or ask a server that allows it.");
  }
  const { status } = answer;
  if (status >= 400) warn(name, `the server answered with the status ${status}, and the project gets this same answer each time it asks in this render`, "Check the address.");
  const exposed = (all.get("access-control-expose-headers") ?? "").toLowerCase().split(",").map((one) => one.trim());
  const seen = [...all].filter(([header]) => SAFE.test(header) || exposed.includes("*") || exposed.includes(header));
  return new Response(OURS, { name, status, statusText: answer.statusText ?? "", url: answer.url, redirected: answer.redirected === true, headers: new Headers(seen), body: answer.body, isMissing: false });
}

async function fetch(input: unknown, options?: unknown): Promise<Response> {
  if (Object(input) === input && !(typeof (input as { href?: unknown }).href === "string")) return refused("apiPart", "fetch() with an object", "only a text or a URL is supported as the address", "Pass the address as a text.");
  // https://url.spec.whatwg.org/#concept-basic-url-parser, the first step: "C0 control or space" at both ends counts for nothing.
  const url = String(input).replace(/^[\0-\x20]+|[\0-\x20]+$/g, "");
  const name = nameOf(url);
  const given = (options ?? {}) as Record<string, unknown>;
  if (Object(given) !== given) throw new TypeError("the options of fetch() must be an object");
  const isWeb = /^https?:/i.test(url);
  const path = isWeb ? null : ownPath(url);
  if (!isWeb && path === null) return refused("fetchFailed", name, "this is no file in public/ and no address on the web", "Use staticFile() for a file in public/, or write the whole address with https://.");
  const wrong = optionProblem(given, path !== null);
  if (wrong !== null) return refused("apiPart", `${name} with ${wrong[0]}`, wrong[1], "Load the data before the render, and pass it in as a prop.");
  const headers = [...new Headers(given["headers"] ?? undefined)].filter(([header]) => !FORBIDDEN.test(header));
  const signal = given["signal"] as { aborted: boolean; reason?: unknown } | null | undefined;
  if (signal?.aborted) throw signal.reason;
  const isHead = String(given["method"] ?? "GET").toUpperCase() === "HEAD";
  const answer = await ask(name, path ?? url, path === null ? headers : []);
  return path === null ? answerWeb(name, answer) : answerOwn(name, path, isHead, answer);
}

/** Without a host that loads files, all three are missing, and a project that uses one gets the usual error. */
export function installFetch(): void {
  if (fetching === null) return;
  for (const [name, value] of Object.entries({ fetch, Headers, Response })) Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
