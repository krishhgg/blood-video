// The source maps that files carry in themselves, in a comment or in a data: URL.
import type { SourceMapPayload } from "node:module";
import { transform } from "esbuild";
import { ANY_DECORATORS, loaderOf } from "./loader.ts";

/** The text of a data: URL. */
export function dataText(url: string): string | null {
  const [, base64, data = ""] = /^data:[^,]*?(;base64)?,(.*)$/s.exec(url) ?? [];
  try {
    return base64 ? Buffer.from(decodeURIComponent(data), "base64").toString() : decodeURIComponent(data);
  } catch {
    return null;
  }
}

/** How many data: URLs inside each other are looked at. The text of each is shorter than the URL, so this also limits the work. */
const DEEPEST = 8;
/** How many URLs and comments of one file are cut. For each of them the whole file is read again. */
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

/**
 * The source map that a file carries in itself can hold the texts of other files. It is in a comment, or in a data: URL that
 * the file imports. The same words in any other string stay as they are: only esbuild can tell the two apart, so a cut in a
 * comment is good if the code around it stays the same. A file with too much of this loses its text.
 */
export async function withoutInlineMaps(map: string, importsOf: (source: string) => readonly { original?: string }[]): Promise<string> {
  const { sources, sourcesContent, ...rest } = JSON.parse(map) as SourceMapPayload;
  const cut = async (text: string, name: string): Promise<string | null> => {
    const urls = new Set(importsOf(name).flatMap(({ original }) => (original?.startsWith("data:") ? [original] : [])));
    let cuts = 0;
    for (const url of urls) {
      const carries = carriesMap(url);
      if (carries === false) continue;
      // Written with escapes, it cannot be found.
      if (carries === null || ++cuts > MOST || !text.includes(url)) return null;
      text = text.replaceAll(url, /^.*?sourceMappingURL|^[^,]*,/s.exec(url)?.[0] ?? "data:,");
    }
    const starts = [...text.matchAll(/[#@]\s*sourceMappingURL=data:[^,\r\n]*,/gi)];
    if (starts.length === 0) return text;
    if (starts.length > MOST) return null;
    const loader = /\.(css|json)$/.exec(name)?.[1] as "css" | "json" | undefined ?? loaderOf(name);
    const codeOf = (code: string) => transform(code, { loader, legalComments: "none", minifyWhitespace: true, logLevel: "silent", tsconfigRaw: ANY_DECORATORS }).then((made) => made.code, () => null);
    const code = await codeOf(text);
    if (code === null) return null;
    // From the last one on, so that the places of the others stay.
    for (const { 0: start, index } of starts.reverse()) {
      const from = index + start.length;
      const line = /^.*/.exec(text.slice(from))?.[0] ?? "";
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
  const texts = await Promise.all(sourcesContent.map((text, index) => (typeof text === "string" ? cut(text, sources[index] ?? "") : text)));
  return JSON.stringify({ ...rest, sources, sourcesContent: texts });
}
