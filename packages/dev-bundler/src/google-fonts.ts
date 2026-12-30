// `import … from "@remotion/google-fonts/Inter"`: a small module with the files that the project's font lock file lists for Inter.
// The writing API does the rest. A family that is not in the lock file gets a module too, because only the call says which
// weights are missing.
import type { Asset } from "./assets.ts";
import type { LockedFamily } from "./font-lock.ts";

/** Google's families start with a capital letter or a digit, except for a few. Those need an entry in the lock file. */
const FAMILY = /^@remotion\/google-fonts\/([A-Za-z0-9]+)$/;
/** The only one that loadFont() takes yet. */
const SUBSET = "latin";
const NAMES = "loadFont, getInfo, loadVariableFont";
const PREFIX = "google-font/";

/** The name in our namespace for an import, or null if the import is something else. */
export function googleFontPath(specifier: string, families: readonly LockedFamily[]): string | null {
  const name = FAMILY.exec(specifier)?.[1];
  if (name === undefined) return null;
  return /^[A-Z0-9]/.test(name) || find(name, families) ? PREFIX + name : null;
}

// Documented for two words: "Titan One" is imported as TitanOne. https://www.remotion.dev/docs/google-fonts/get-info
const find = (name: string, families: readonly LockedFamily[]) => families.find(({ family }) => family.replaceAll(" ", "") === name);

/** The text of the module. `implementation` is a file of the writing API, and `useAsset` puts a file into the bundle. */
export function googleFontModule(path: string, families: readonly LockedFamily[], implementation: string, useAsset: (path: string) => Asset): string {
  const name = path.slice(PREFIX.length);
  const locked = find(name, families);
  const files = (locked?.files ?? [])
    .filter(({ subset }) => subset === SUBSET)
    .map(({ style, weight, subset, unicode_range: unicodeRange, path }) => ({ style, weight, subset, unicodeRange, url: useAsset(path).url }));
  const args = [name, locked?.family ?? null, files, locked?.available ?? null].map((value) => JSON.stringify(value)).join(", ");
  // esbuild leaves out what is marked as pure and not used. So the error for an unknown name comes only if the project uses it.
  const family = locked === undefined ? "/* @__PURE__ */ font.unknownFamily()" : "font.fontFamily";
  return `import { googleFont } from ${JSON.stringify(implementation)};\nconst font = googleFont(${args});\nexport const { ${NAMES} } = font;\nexport const fontFamily = ${family};\n`;
}
