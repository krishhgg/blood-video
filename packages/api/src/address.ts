// Reads and writes addresses, for URL and URLSearchParams: https://url.spec.whatwg.org/. The states and their order are those of its section 4.4,
// but a part that no character can end early is taken in one step. A host with letters outside of ASCII is an error with its name if it
// needs the tables of UTS 46.
import { refuse } from "./problem.ts";
import { TextDecoder, TextEncoder } from "./text-coding.ts";

export interface Address {
  scheme: string;
  username: string;
  password: string;
  /** As it is written. Null for none, and "" for an empty one. */
  host: string | null;
  port: number | null;
  /** A text is an opaque path, as in `data:`. */
  path: string[] | string;
  query: string | null;
  fragment: string | null;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });

// #percent-encoded-bytes: what each set takes.
const CONTROLS = /[^\x20-\x7e]/gu;
const FRAGMENT = /[^\x21\x23-\x3b\x3d\x3f-\x5f\x61-\x7e]/gu;
/** Chrome writes "'" as "%27" for every scheme, not only for the special ones. */
const QUERY = /[^\x21\x24-\x26\x28-\x3b\x3d\x3f-\x7e]/gu;
const PATH = /[^\x21\x24-\x3b\x3d\x40-\x5d\x5f\x61-\x7a\x7e]/gu;
export const USER = /[^\x21\x24-\x26\x28-\x2e\x30-\x39\x41-\x5a\x5f\x61-\x7a\x7e]/gu;
export const FORM = /[^*\-._0-9A-Za-z]/gu;
/** `text` has no half pairs. */
export const encode = (text: string, set: RegExp): string =>
  text.replace(set, (one) => {
    let all = "";
    for (const byte of encoder.encode(one)) all += `%${byte < 16 ? "0" : ""}${byte.toString(16).toUpperCase()}`;
    return all;
  });
/** #string-percent-decode, and then UTF-8 without a mark for the order of bytes. */
export function decode(text: string): string {
  if (!text.includes("%")) return text;
  const given = encoder.encode(text);
  const bytes = new Uint8Array(given.length);
  const digit = (byte: number | undefined) => (byte === undefined ? -1 : byte >= 0x30 && byte <= 0x39 ? byte - 0x30 : (byte | 32) >= 0x61 && (byte | 32) <= 0x66 ? (byte | 32) - 0x57 : -1);
  let size = 0;
  for (let at = 0; at < given.length; at++) {
    const [high, low] = given[at] === 0x25 ? [digit(given[at + 1]), digit(given[at + 2])] : [-1, -1];
    const isEncoded = high >= 0 && low >= 0;
    bytes[size++] = isEncoded ? high * 16 + low : given[at]!;
    if (isEncoded) at += 2;
  }
  return decoder.decode(bytes.subarray(0, size));
}

/** #special-scheme, with the port that is left out. */
const SPECIAL = new Map<string, number | null>([["ftp", 21], ["file", null], ["http", 80], ["https", 443], ["ws", 80], ["wss", 443]]);
export const isSpecial = (url: Address): boolean => SPECIAL.has(url.scheme);
const hasCredentials = (url: Address): boolean => url.username !== "" || url.password !== "";
/** #cannot-have-a-username-password-port */
export const cannotHavePort = (url: Address): boolean => url.host === null || url.host === "" || url.scheme === "file";
/** #shorten-a-urls-path */
function shorten(url: Address): void {
  (url.path as string[]).pop();
}

/** #concept-ipv4 number parser. Null for a failure. */
function numberIn(text: string): number | null {
  if (text === "") return null;
  if (/^0x/i.test(text)) return /^0x[\da-f]*$/i.test(text) ? (text.length === 2 ? 0 : parseInt(text, 16)) : null;
  if (text.length > 1 && text.startsWith("0")) return /^[0-7]+$/.test(text) ? parseInt(text, 8) : null;
  return /^\d+$/.test(text) ? Number(text) : null;
}
/** #ends-in-a-number-checker */
function endsInNumber(domain: string): boolean {
  const parts = domain.split(".");
  if (parts.at(-1) === "") {
    if (parts.length === 1) return false;
    parts.pop();
  }
  const last = parts.at(-1)!;
  return /^\d+$/.test(last) || numberIn(last) !== null;
}
/** #concept-ipv4-parser and #concept-ipv4-serializer */
function ipv4(domain: string): string | null {
  const parts = domain.split(".");
  if (parts.at(-1) === "" && parts.length > 1) parts.pop();
  if (parts.length > 4) return null;
  const numbers: number[] = [];
  for (const part of parts) {
    const number = numberIn(part);
    if (number === null) return null;
    numbers.push(number);
  }
  const last = numbers.pop()!;
  if (numbers.some((number) => number > 255) || last >= 256 ** (4 - numbers.length)) return null;
  const all = numbers.reduce((sum, number, at) => sum + number * 256 ** (3 - at), last);
  return [3, 2, 1, 0].map((at) => Math.floor(all / 256 ** at) % 256).join(".");
}
/** #concept-ipv6-parser */
function ipv6(text: string): string | null {
  const address = [0, 0, 0, 0, 0, 0, 0, 0];
  let piece = 0;
  let compress: number | null = null;
  let at = 0;
  if (text[at] === ":") {
    if (text[at + 1] !== ":") return null;
    at += 2;
    compress = ++piece;
  }
  while (at < text.length) {
    if (piece === 8) return null;
    if (text[at] === ":") {
      if (compress !== null) return null;
      at++;
      compress = ++piece;
      continue;
    }
    const [digits] = /^[\da-f]{0,4}/i.exec(text.slice(at, at + 4))!;
    if (text[at + digits.length] === ".") {
      if (digits === "" || piece > 6) return null;
      const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text.slice(at))?.slice(1);
      if (parts === undefined || parts.some((part) => Number(part) > 255 )) return null;
      if (parts.some((part) => part.length > 1 && part.startsWith("0"))) unsure(`[${text}]`, "with a zero before a number");
      const [a, b, c, d] = parts.map(Number) as [number, number, number, number];
      address[piece++] = a * 256 + b;
      address[piece++] = c * 256 + d;
      break;
    }
    at += digits.length;
    if (text[at] === ":") {
      at++;
      if (at === text.length) return null;
    } else if (at < text.length) return null;
    address[piece++] = digits === "" ? 0 : parseInt(digits, 16);
  }
  if (compress !== null) {
    const zeros = Array.from({ length: 8 - piece }, () => 0);
    return `[${writeIpv6([...address.slice(0, compress), ...zeros, ...address.slice(compress, piece)])}]`;
  }
  return piece === 8 ? `[${writeIpv6(address)}]` : null;
}
/** #concept-ipv6-serializer: the first of the longest rows of zeros is left out, if it is longer than one. */
function writeIpv6(address: readonly number[]): string {
  let [from, size] = [-1, 1];
  for (let at = 0; at < 8; at++) {
    let end = at;
    while (address[end] === 0) end++;
    if (end - at > size) [from, size] = [at, end - at];
    at = Math.max(at, end);
  }
  const written = (pieces: readonly number[]) => pieces.map((piece) => piece.toString(16)).join(":");
  return from < 0 ? written(address) : `${written(address.slice(0, from))}::${written(address.slice(from + size))}`;
}

/** Where Chrome does not follow the standard, and we do not know its rule. */
const unsure = (text: string, how: string): never => refuse("browserGlobal", `URL of ${JSON.stringify(text.slice(0, 80))}`, `it is not certain what a browser makes of it ${how}`, "Write the whole address.");
const NO_HOST_CHARACTER = /[\0\t\n\r #/:<>?@[\\\]^|]/;
const NO_DOMAIN_CHARACTER = /[\0-\x1f#%/:<>?@[\\\]^|\x7f]/;
/**
 * Letters that https://www.unicode.org/reports/tr46/ takes as they are, and that no letter beside them changes: small ones of Western Europe
 * and of Cyrillic, Hiragana, Katakana, Chinese and Korean ones. All others need the tables of that standard.
 */
const PLAIN_LETTERS = /^[\0-\x7f\xe0-\xf6\xf8-\xff\u0430-\u045f\u3041-\u3096\u30a1-\u30fa\u30fc\u4e00-\u9fff\uac00-\ud7a3]*$/;
/** A part of a name as it is written in an address. Null if that is not certain. */
function labelOf(label: string): string | null {
  if (label.startsWith("xn--")) {
    const read = fromPunycode(label.slice(4));
    return read !== null && /[^\0-\x7f]/.test(read) && labelOf(read) === label ? label : null;
  }
  if (!/[^\0-\x7f]/.test(label)) return label;
  const written = PLAIN_LETTERS.test(label) ? `xn--${toPunycode(label)}` : "";
  return written === "" || written.length > 63 ? null : written;
}
// https://www.rfc-editor.org/rfc/rfc3492, sections 5 and 6.
const [BASE, T_MIN, T_MAX, SKEW, DAMP, FIRST_BIAS, FIRST] = [36, 1, 26, 38, 700, 72, 128];
const DIGITS = "abcdefghijklmnopqrstuvwxyz0123456789";
function biasAfter(delta: number, count: number, isFirst: boolean): number {
  let left = Math.floor(delta / (isFirst ? DAMP : 2));
  left += Math.floor(left / count);
  let k = 0;
  for (; left > ((BASE - T_MIN) * T_MAX) / 2; k += BASE) left = Math.floor(left / (BASE - T_MIN));
  return k + Math.floor(((BASE - T_MIN + 1) * left) / (left + SKEW));
}
const threshold = (k: number, bias: number) => Math.min(Math.max(k - bias, T_MIN), T_MAX);
function toPunycode(label: string): string {
  const codes = [...label].map((one) => one.codePointAt(0)!);
  const plain = codes.filter((code) => code < FIRST);
  let written = String.fromCodePoint(...plain) + (plain.length > 0 ? "-" : "");
  let [done, bias, delta, last] = [plain.length, FIRST_BIAS, 0, FIRST];
  for (; done < codes.length; delta++, last++) {
    const next = Math.min(...codes.filter((code) => code >= last));
    delta += (next - last) * (done + 1);
    last = next;
    for (const code of codes) {
      if (code < last) delta++;
      if (code !== last) continue;
      let left = delta;
      for (let k = BASE; ; k += BASE) {
        const t = threshold(k, bias);
        if (left < t) break;
        written += DIGITS[t + ((left - t) % (BASE - t))];
        left = Math.floor((left - t) / (BASE - t));
      }
      written += DIGITS[left];
      bias = biasAfter(delta, done + 1, done === plain.length);
      delta = 0;
      done++;
    }
  }
  return written;
}
/** Null for a failure. */
function fromPunycode(text: string): string | null {
  const cut = Math.max(text.lastIndexOf("-"), 0);
  const codes = [...text.slice(0, cut)].map((one) => one.codePointAt(0)!);
  let [at, bias, sum, last] = [cut > 0 ? cut + 1 : 0, FIRST_BIAS, 0, FIRST];
  while (at < text.length) {
    const before = sum;
    for (let [k, weight] = [BASE, 1]; ; k += BASE) {
      const digit = at < text.length ? DIGITS.indexOf(text[at++]!) : -1;
      if (digit < 0) return null;
      sum += digit * weight;
      const t = threshold(k, bias);
      if (digit < t) break;
      weight *= BASE - t;
    }
    if (sum > 2 ** 31) return null;
    bias = biasAfter(sum - before, codes.length + 1, before === 0);
    last += Math.floor(sum / (codes.length + 1));
    sum %= codes.length + 1;
    if (last > 0x10ffff) return null;
    codes.splice(sum++, 0, last);
  }
  return String.fromCodePoint(...codes);
}

/** #concept-host-parser. Null for a failure. */
function hostOf(text: string, isOpaque: boolean): string | null {
  if (text.startsWith("[")) return text.endsWith("]") ? ipv6(text.slice(1, -1)) : null;
  if (isOpaque) return NO_HOST_CHARACTER.test(text) ? null : encode(text, CONTROLS);
  let domain = decode(text).toLowerCase();
  if (domain.includes("\ufffd")) return null; // UTS 46 forbids it.
  if (/[^\0-\x7f]|(^|\.)xn--/.test(domain)) {
    const written = domain.split(".").map(labelOf);
    if (written.includes(null) || /[ *]/.test(domain)) refuse("browserGlobal", `URL with the host ${JSON.stringify(text)}`, "a name with these letters is not supported", "Use a name with letters from a to z, or with Cyrillic, Japanese, Chinese or Korean letters or those of Western Europe.");
    domain = written.join(".");
  }
  if (domain === "" || NO_DOMAIN_CHARACTER.test(domain)) return null;
  return endsInNumber(domain) ? ipv4(domain) : domain.replaceAll(" ", "%20").replaceAll("*", "%2A");
}

export type State = "scheme" | "host" | "hostname" | "port" | "path" | "query" | "fragment";
type Inner = State | "none" | "file" | "fileSlash" | "fileHost" | "relative" | "relativeSlash" | "slashes" | "authority" | "pathStart";
const PORT_END = 65_535;

/**
 * #concept-basic-url-parser. With `url`, it changes that one from the state `from` on, as the setters do. Null for a failure.
 * `given` has no half pairs.
 */
export function read(given: string, base: Address | null, url?: Address, from?: State): Address | null {
  const isWhole = url === undefined;
  const text = (isWhole ? given.replace(/^[\0-\x20]+|[\0-\x20]+$/g, "") : given).replace(isWhole && /^[\t\n\r]*data:/i.test(given) ? /$^/ : /[\t\n\r]/g, ""); // Chrome keeps them in "data:".
  const to: Address = url ?? { scheme: "", username: "", password: "", host: null, port: null, path: [], query: null, fragment: null };
  const rest = (at: number) => text.slice(at);
  const isSlash = (one: string | undefined) => one === "/" || (one === "\\" && isSpecial(to));
  let state: Inner = from === "path" ? "pathStart" : (from ?? "scheme");
  let at = 0;
  const query = () => {
    const end = isWhole ? text.indexOf("#", at) : -1;
    to.query = encode(end < 0 ? rest(at) : text.slice(at, end), QUERY);
    if (end >= 0) to.fragment = encode(rest(end + 1), FRAGMENT);
    return to;
  };
  /** After a part: nothing, or a query or a fragment. */
  const tail = () => {
    if (text[at] === "?") return at++, query();
    if (text[at] === "#") to.fragment = encode(rest(at + 1), FRAGMENT);
    return to;
  };
  const takeFrom = (other: Address, ...names: ("username" | "password" | "host" | "port" | "path" | "query")[]) => {
    for (const name of names) (to as unknown as Record<string, unknown>)[name] = name === "path" ? [...other.path] : other[name];
  };
  for (;;) {
    switch (state) {
      case "scheme": {
        if (!isWhole && /^[^:]*[\t\n\r]/.test(given)) return null; // As Chrome does it.
        const [, found] = /^([a-z][a-z\d+\-.]*):/i.exec(text) ?? [];
        if (found === undefined) {
          if (!isWhole) return null;
          state = "none";
          break;
        }
        const scheme = found.toLowerCase();
        if (!isWhole) {
          if (SPECIAL.has(to.scheme) !== SPECIAL.has(scheme) || ((hasCredentials(to) || to.port !== null) && scheme === "file") || (to.scheme === "file" && to.host === "")) return to;
          to.scheme = scheme;
          if (to.port === SPECIAL.get(scheme)) to.port = null;
          return to;
        }
        to.scheme = scheme;
        at = found.length + 1;
        if (scheme === "file") state = "file";
        else if (isSpecial(to)) state = base?.scheme === scheme && !rest(at).startsWith("//") ? "relative" : "slashes";
        else if (text[at] === "/") [state, at] = text[at + 1] === "/" ? ["authority", at + 2] : ["path", at + 1];
        else {
          // #cannot-be-a-base-url-path-state
          const end = /[?#]/.exec(rest(at))?.index;
          const path = end === undefined ? rest(at) : text.slice(at, at + end);
          to.path = encode(path, CONTROLS);
          at += path.length;
          return tail();
        }
        break;
      }
      case "none":
        if (base === null || (typeof base.path === "string" && text[0] !== "#")) return null;
        if (typeof base.path === "string") {
          [to.scheme, to.path, to.query] = [base.scheme, base.path, base.query];
          return tail();
        }
        if (!isSpecial(base) && (text.includes("\\") || text.startsWith("///"))) unsure(given, "relative to an address that does not begin with http or the like");
        state = base.scheme === "file" ? "file" : "relative";
        break;
      case "relative":
        to.scheme = base!.scheme;
        if (isSlash(text[at])) {
          at++;
          state = "relativeSlash";
          break;
        }
        takeFrom(base!, "username", "password", "host", "port", "path", "query");
        if (at === text.length || text[at] === "?" || text[at] === "#") return tail();
        to.query = null;
        shorten(to);
        state = "path";
        break;
      case "relativeSlash":
        if (isSpecial(to) && isSlash(text[at])) state = "slashes";
        else if (text[at] === "/") [state, at] = ["authority", at + 1];
        else {
          takeFrom(base!, "username", "password", "host", "port");
          state = "path";
        }
        break;
      case "slashes":
        while (text[at] === "/" || text[at] === "\\") at++;
        state = "authority";
        break;
      case "authority": {
        const end = at + /^[^/?#\\]*/.exec(isSpecial(to) ? rest(at) : rest(at).replaceAll("\\", "."))![0].length;
        const all = text.slice(at, end);
        const sign = all.lastIndexOf("@");
        if (sign >= 0) {
          if (sign === all.length - 1) return null;
          const [name, colon, word] = [/^[^:]*/.exec(all.slice(0, sign))![0], all.slice(0, sign).indexOf(":"), all.slice(0, sign)];
          to.username = encode(name, USER);
          if (colon >= 0) to.password = encode(word.slice(colon + 1), USER);
        }
        at += sign + 1;
        state = "host";
        break;
      }
      case "host":
      case "hostname": {
        if (!isWhole && to.scheme === "file") {
          state = "fileHost";
          break;
        }
        let end = at;
        for (let isInside = false; end < text.length && text[end] !== "?" && text[end] !== "#" && !isSlash(text[end]) && (text[end] !== ":" || isInside); end++) {
          if (text[end] === "[") isInside = true;
          if (text[end] === "]") isInside = false;
        }
        const name = text.slice(at, end);
        const hasPort = text[end] === ":";
        if (name === "" && (hasPort || isSpecial(to))) return null;
        if (hasPort && from === "hostname") return null;
        if (name === "" && !isWhole && (hasCredentials(to) || to.port !== null)) return null;
        const host = name === "" ? "" : hostOf(name, !isSpecial(to));
        if (host === null) return null;
        at = end;
        if (!isWhole && hasPort && rest(at).includes("]")) unsure(given, "as a host");
        to.host = host;
        if (hasPort) at++;
        else if (!isWhole) return to;
        state = hasPort ? "port" : "pathStart";
        break;
      }
      case "port": {
        const [digits] = /^\d*/.exec(rest(at))!;
        at += digits.length;
        if (isWhole && at < text.length && text[at] !== "?" && text[at] !== "#" && !isSlash(text[at])) return null;
        if (digits !== "") {
          if (Number(digits) > PORT_END) return null;
          to.port = Number(digits) === SPECIAL.get(to.scheme) ? null : Number(digits);
        }
        if (!isWhole) return digits === "" ? null : to;
        state = "pathStart";
        break;
      }
      case "file": {
        to.scheme = "file";
        to.host = "";
        if (isSlash(text[at])) {
          at++;
          state = "fileSlash";
          break;
        }
        state = "path";
        if (base?.scheme !== "file") break;
        takeFrom(base, "host", "path", "query");
        if (at === text.length || text[at] === "?" || text[at] === "#") return tail();
        to.query = null;
        shorten(to);
        break;
      }
      case "fileSlash":
        if (isSlash(text[at])) {
          at++;
          state = "fileHost";
          break;
        }
        if (base?.scheme === "file") to.host = base.host;
        state = "path";
        break;
      case "fileHost": {
        const [name] = /^[^/\\?#]*/.exec(rest(at))!;
        if (!isWhole && (name.includes(":") || name.toLowerCase() === "localhost")) unsure(given, "as the host of a file");
        const host = name === "" ? "" : hostOf(name, false);
        if (host === null) return null;
        to.host = host; // Chrome keeps "localhost".
        if (!isWhole) return to;
        at += name.length;
        if ((name === "" || base?.scheme === "file" || at < text.length) && !isSlash(text[at])) unsure(given, "without a path");
        state = "pathStart";
        break;
      }
      case "pathStart":
        if (isSpecial(to)) {
          if (isSlash(text[at])) at++;
        } else if (isWhole && (text[at] === "?" || text[at] === "#")) return tail();
        else if (at === text.length) {
          if (!isWhole && to.host === null) (to.path as string[]).push("");
          return to;
        } else if (text[at] === "/") at++;
        state = "path";
        break;
      case "path": {
        if (!isSpecial(to) && /(^|\/)(\.|%2e){1,2}\\/i.test(rest(at))) unsure(given, "with a backslash after dots");
        const path = to.path as string[];
        for (;;) {
          let end = at;
          while (end < text.length && !isSlash(text[end]) && !(isWhole && (text[end] === "?" || text[end] === "#"))) end++;
          const isLast = !isSlash(text[end]);
          const part = encode(text.slice(at, end), PATH);
          const dots = part.replace(/%2e/gi, ".");
          if (dots === "..") shorten(to);
          if (dots === ".." || dots === ".") {
            if (isLast) path.push("");
          } else path.push(part);
          at = end + 1;
          if (!isLast) continue;
          at = end;
          if (to.scheme === "file" && path.length > 1 && path[0] === "") unsure(given, "with so many slashes");
          return tail();
        }
      }
      case "query":
        return query();
      case "fragment":
        to.fragment = encode(rest(at), FRAGMENT);
        return to;
    }
  }
}

/** #url-path-serializer */
export const pathOf = ({ path }: Address): string => (typeof path === "string" ? path : path.map((part) => `/${part}`).join(""));
/** With the port. */
export const hostAndPort = ({ host, port }: Address): string => (host ?? "") + (port === null ? "" : `:${port}`);
/** #concept-url-serializer */
export function write(url: Address): string {
  const { scheme, username, password, host, path, query, fragment } = url;
  const user = hasCredentials(url) ? `${username}${password === "" ? "" : `:${password}`}@` : "";
  const start = host !== null ? `//${user}${hostAndPort(url)}` : typeof path !== "string" && path.length > 1 && path[0] === "" ? "/." : "";
  return `${scheme}:${start}${pathOf(url)}${query === null ? "" : `?${query}`}${fragment === null ? "" : `#${fragment}`}`;
}
/** #concept-url-origin */
export function originOf(url: Address): string {
  if (url.scheme === "blob") {
    const inner = read(pathOf(url), null);
    return inner !== null && isSpecial(inner) ? originOf(inner) : "null";
  }
  if (url.scheme === "file") return "file://";
  return isSpecial(url) ? `${url.scheme}://${hostAndPort(url)}` : "null";
}
