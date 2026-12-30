// What `import … from "@remotion/preload"` gives a project. Docs: https://www.remotion.dev/docs/preload. Recorded: test/observed-prefetch.json.
import { withoutFragment } from "./prefetch.ts";
import { refuse } from "./problem.ts";

/**
 * Docs: a preload "is not necessary for rendering". It is a hint about what to load early, and an address that cannot be loaded is only
 * logged. Recorded: any argument is accepted, and the function that comes back can be called again.
 */
const hint = (_src: string): (() => void) => () => {};
export { hint as preloadAudio, hint as preloadFont, hint as preloadImage, hint as preloadVideo };

/**
 * Docs, resolve-redirect: it follows the redirects of an address and gives the last one. A file of the project has none. Recorded: such an
 * address comes back without a part such as "#t=1", also if there is no such file. A page also puts its own server in front, and here is none.
 */
export async function resolveRedirect(src: string): Promise<string> {
  if (typeof src === "string" && /^(\/(?!\/)|data:)/i.test(src)) return withoutFragment(src);
  return refuse("apiPart", "resolveRedirect() of @remotion/preload", `it asks a server where ${JSON.stringify(src) ?? String(src)} leads, and a render does not load anything from the network`, "Write the last address yourself, or put the file into public/ and use staticFile().");
}
