// What `import … from "@remotion/captions"` gives a project. "Docs" is a page of https://www.remotion.dev/docs/captions, and "recorded" is
// a call in test/observed-captions.json, made with version 4.0.552.
import { refuse } from "./problem.ts";

export { parseSrt, parseVtt, serializeSrt, serializeVtt } from "./subtitles.ts";
export type { ParseVttInput, ParseVttOutput, SerializeVttInput } from "./subtitles.ts";

/** Docs, caption. */
export interface Caption {
  text: string;
  startMs: number;
  endMs: number;
  timestampMs: number | null;
  confidence: number | null;
  pageBreakAfter?: boolean;
}
export interface TikTokToken {
  text: string;
  fromMs: number;
  toMs: number;
  pageBreakAfter?: true;
}
export interface TikTokPage {
  text: string;
  startMs: number;
  durationMs: number;
  tokens: TikTokToken[];
}
export interface CreateTikTokStyleCaptionsInput {
  captions: Caption[];
  combineTokensWithinMilliseconds: number;
  breakOnSilenceAfterMilliseconds?: number;
}

const CHINESE_OR_JAPANESE = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}]/u;
/**
 * Whether version 4.0.552 may see a new word at the start of this caption although no space says so. Docs, "Chinese and Japanese": it asks
 * Intl.Segmenter, which is missing here. Recorded: it finds a word only where the text begins with a letter or a number, also behind opening
 * brackets, and only if that one or the last letter or number before it, also of an earlier page, is Chinese or Japanese.
 */
function mayBeWord(captions: readonly Caption[], index: number): boolean {
  let start = index;
  while (start < captions.length - 1 && /^[\p{Ps}\p{Pi}]*$/u.test(captions[start]!.text)) start++;
  const first = /^[\p{Ps}\p{Pi}]*([\p{L}\p{N}])/u.exec(captions[start]!.text)?.[1];
  if (first === undefined || CHINESE_OR_JAPANESE.test(first)) return first !== undefined;
  for (let before = index - 1; before >= 0; before--) {
    const last = /([\p{L}\p{N}])[^\p{L}\p{N}]*$/u.exec(captions[before]!.text)?.[1];
    if (last !== undefined) return CHINESE_OR_JAPANESE.test(last);
  }
  return false;
}

/** Docs, create-tiktok-style-captions. */
export function createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds, breakOnSilenceAfterMilliseconds }: CreateTikTokStyleCaptionsInput): { pages: TikTokPage[] } {
  const pages: TikTokPage[] = [];
  let page: TikTokPage | null = null;
  captions.forEach((caption, index) => {
    const { text, startMs, endMs, pageBreakAfter } = caption;
    const blank = text.trim() === "";
    if (page !== null) {
      const previous = captions[index - 1]!;
      // Docs: "Once the current page's duration exceeds this value". Recorded: up to the end of the caption before, also if an earlier one ends later.
      const full = previous.endMs - page.startMs > combineTokensWithinMilliseconds;
      // Docs: "at least this many milliseconds".
      const silence = breakOnSilenceAfterMilliseconds !== undefined && startMs - previous.endMs >= breakOnSilenceAfterMilliseconds;
      // Docs, "Whitespace sensitivity": a space at the start begins a word. Recorded: no other kind of space does.
      const word = text.startsWith(" ");
      if (!word && !previous.pageBreakAfter && (full || silence) && mayBeWord(captions, index)) {
        const limit = full ? `the page is longer than ${combineTokensWithinMilliseconds} ms` : "there is a silence";
        const near = `${JSON.stringify(previous.text)} and ${JSON.stringify(text)}`;
        refuse("apiPart", "createTikTokStyleCaptions()", `${limit} between ${near}, but in Chinese and Japanese text without spaces we cannot tell yet whether a word begins there`, "Set pageBreakAfter: true on the last caption of each phrase, so that a new page begins before the limit.");
      }
      if (previous.pageBreakAfter || (word && (full || silence))) page = null;
    }
    // Recorded: a page begins with the first caption that is not blank. Those before it are not in its text or its time.
    if (page === null) {
      if (blank) return;
      page = { text: "", startMs, durationMs: 0, tokens: [] };
      pages.push(page);
    }
    // Recorded: every kind of space at the start of a page is left out, and spaces at the end are kept.
    const shown = page.tokens.length === 0 ? text.trimStart() : text;
    page.text += shown;
    // Recorded: a blank caption counts for the text and the time, but is not a token. Neither is its mark for a page break kept.
    if (!blank) page.tokens.push({ text: shown, fromMs: startMs, toMs: endMs, ...(pageBreakAfter ? { pageBreakAfter: true as const } : {}) });
  });
  pages.forEach((one, index) => {
    // Docs, breakOnSilenceAfterMilliseconds: a page lasts "until the next page starts". Recorded: the last one until the end of the last caption, also a blank one.
    one.durationMs = (pages[index + 1]?.startMs ?? captions.at(-1)!.endMs) - one.startMs;
    // Docs, pages: the text "does not include a trailing newline". Recorded: exactly one is left out.
    one.text = one.text.replace(/\n$/, "");
  });
  return { pages };
}
