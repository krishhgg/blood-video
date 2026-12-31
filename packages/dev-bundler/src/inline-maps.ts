// The source maps that files carry in themselves, in a comment or in a data: URL.
import type { SourceMapPayload } from "node:module";
import { transform } from "esbuild";
import { ANY_DECORATORS, EMPTY_MAP, loaderOf } from "./loader.ts";

/** The text of a data: URL. */
export function dataText(url: string): string | null {
  const [, base64, data = ""] = /^data:[^,]*?(;base64)?,(.*)$/s.exec(url) ?? [];
  try {
    return base64 ? Buffer.from(decodeURIComponent(data), "base64").toString() : decodeURIComponent(data);
  } catch {
    return null;
  }
}

/** The same for a URL that esbuild has read: what is not UTF-8 becomes U+FFFD, as there. */
export function readDataText(url: string): string {
  const [, base64, data = ""] = /^data:[^,]*?(;base64)?,(.*)$/s.exec(url) ?? [];
  const ascii = data.replace(/[^\0-\x7f]+/g, encodeURIComponent);
  const bytes = Buffer.from(ascii.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))), "latin1");
  return (base64 ? Buffer.from(bytes.toString(), "base64") : bytes).toString();
}

/** How many data: URLs inside each other are looked at. The text of each is shorter than the URL, so this also limits the work. */
const DEEPEST = 8;
/** How many source maps of one file are cut, in URLs and comments together. For each of them the whole file is read again. */
const MOST = 100;

/** Whether a data: URL has a source map in it, also in another data: URL inside. Null if that goes too deep to tell. */
export function carriesMap(url: string, depth = DEEPEST): boolean | null {
  if (depth === 0) return null;
  const text = dataText(url);
  if (text === null || text.includes("sourceMappingURL")) return true;
  for (const [inner] of text.matchAll(/data:[^\s"'`]+/g)) {
    const carries = carriesMap(inner, depth - 1);
    if (carries !== false) return carries;
  }
  return false;
}

/** Where the data of each source map in a comment starts, but not more than `most` of them. Reads the text once. */
export function mapComments(text: string, most: number): number[] {
  const found: number[] = [];
  const start = /[#@]\s*sourceMappingURL=data:/gi;
  const end = /[,\r\n]|$/g;
  while (found.length < most && start.test(text)) {
    end.lastIndex = start.lastIndex;
    const at = end.exec(text)?.index ?? text.length;
    if (text[at] === ",") found.push(at + 1);
    // Without a comma there is no data, also for all other starts up to here.
    start.lastIndex = at;
  }
  return found;
}

export interface LeftOut {
  /** As the map has it. */
  source: string;
  why: string;
}

/**
 * The source map that a file carries in itself can hold the texts of other files. It is in a comment, or in a data: URL that
 * the file imports. The same words in any other string stay as they are: only esbuild can tell the two apart, so a cut in a
 * comment is good if the code around it stays the same. Where that is not possible, the file loses its whole text.
 */
export async function withoutInlineMaps(map: string, importsOf: (source: string) => readonly { original?: string }[]): Promise<{ map: string; leftOut: LeftOut[] }> {
  const { sources, sourcesContent, ...rest } = JSON.parse(map) as SourceMapPayload;
  const leftOut: LeftOut[] = [];
  const cut = async (text: string, source: string): Promise<string | null> => {
    const without = (why: string) => {
      leftOut.push({ source, why });
      return null;
    };
    const tooMany = `it carries more than ${MOST} source maps`;
    const urls = new Set(importsOf(source).flatMap(({ original }) => (original?.startsWith("data:") ? [original] : [])));
    let left = MOST;
    for (const url of urls) {
      const carries = carriesMap(url);
      if (carries === false) continue;
      if (carries === null) return without(`it imports a data: URL with more than ${DEEPEST - 1} others inside each other`);
      if (left-- === 0) return without(tooMany);
      if (!text.includes(url)) return without("it imports a data: URL that has a source map and is written with escapes");
      text = text.replaceAll(url, /^.*?sourceMappingURL|^[^,]*,/s.exec(url)?.[0] ?? "data:,");
    }
    const starts = mapComments(text, left + 1);
    if (starts.length === 0) return text;
    if (starts.length > left) return without(tooMany);
    const loader = /\.(css|json)$/.exec(source)?.[1] as "css" | "json" | undefined ?? loaderOf(source);
    const codeOf = (code: string) => transform(code, { loader, legalComments: "none", minifyWhitespace: true, logLevel: "silent", tsconfigRaw: ANY_DECORATORS }).then((made) => made.code, () => null);
    const code = await codeOf(text);
    if (code === null) return without("the source map in it cannot be told from its code");
    // From the last one on, so that the places of the others stay.
    for (const from of starts.reverse()) {
      const line = /.*/y.exec(text.slice(from))?.[0] ?? "";
      for (const length of [line.length, line.indexOf("*/")]) {
        if (length < 1) continue;
        const shorter = text.slice(0, from) + text.slice(from + length);
        if ((await codeOf(shorter)) !== code) continue;
        text = shorter;
        break;
      }
    }
    return text;
  };
  // The empty map from readable() is ours, so it does not count.
  const cutAll = async (text: string, source: string): Promise<string | null> => {
    if (!text.endsWith(EMPTY_MAP)) return cut(text, source);
    const own = await cut(text.slice(0, -EMPTY_MAP.length), source);
    return own === null ? null : own + EMPTY_MAP;
  };
  const texts = await Promise.all(sourcesContent.map((text, index) => (typeof text === "string" ? cutAll(text, sources[index] ?? "") : text)));
  return { map: JSON.stringify({ ...rest, sources, sourcesContent: texts }), leftOut };
}
