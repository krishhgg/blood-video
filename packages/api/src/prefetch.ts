// Docs: https://www.remotion.dev/docs/prefetch. Recorded: test/observed-prefetch.json.

/** What `onProgress` gets where something is loaded early. */
export type PrefetchOnProgress = (progress: { totalBytes: number | null; loadedBytes: number }) => void;
export interface PrefetchOptions {
  method?: "blob-url" | "base64";
  contentType?: string;
  credentials?: "omit" | "same-origin" | "include";
  onProgress?: PrefetchOnProgress;
  logLevel?: "trace" | "verbose" | "info" | "warn" | "error";
}
export interface FetchAndPreload {
  free: () => void;
  waitUntilDone: () => Promise<string>;
}

/** Recorded: a part such as "#t=1" at the end is left out. */
export const withoutFragment = (address: string): string => address.split("#", 1)[0]!;

/**
 * Docs: a no-op in a render. The promise gives back "the same `src` you passed as input, if in a rendering environment". So nothing is
 * loaded, whatever the options say, and what later uses the address reports it if it cannot be loaded.
 * Recorded: the promise does not wait for a request, free() changes nothing, `onProgress` never runs, and a src that is not a text is an error.
 */
export function prefetch(src: string, _options?: PrefetchOptions | null): FetchAndPreload {
  if (typeof src !== "string") throw new TypeError(`prefetch() needs the address of a file as a text, but got ${String(src)}`);
  const address = withoutFragment(src);
  return { free: () => {}, waitUntilDone: () => Promise.resolve(address) };
}
