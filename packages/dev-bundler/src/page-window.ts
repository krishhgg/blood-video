// `window.innerWidth` gets an answer of the writing API, and `typeof window` stays "undefined". Only the bundler can tell the two apart.

/** A variable around the whole bundle. The name is long so that nothing else has it. */
export const PAGE_WINDOW_NAME = "bloodVideoWindow";

/** Part of every bundle, before any file of the project. */
export const PAGE_WINDOW = (from: string): string => `import { pageWindow } from ${JSON.stringify(from)};\n${PAGE_WINDOW_NAME} = pageWindow;\n`;

/** For esbuild. It leaves a `window` alone that the code declares itself, and also `typeof window`, `"X" in window` and `const { X } = window`. */
export const definesFor = (names: readonly string[]): Record<string, string> =>
  Object.fromEntries(names.flatMap((name) => ["window", "globalThis", "self", "globalThis.window"].map((page) => [`${page}.${name}`, `${PAGE_WINDOW_NAME}.${name}`])));
