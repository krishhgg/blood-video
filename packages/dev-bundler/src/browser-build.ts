// Packages that need their build for browsers, although there is no window here.
import * as esbuild from "esbuild";

/**
 * The build of emotion for workers is made for servers: it writes a `<style>` beside each element. The one for browsers puts its rules
 * into `document.head`, as in the page that a project was written for, and the writing API has that. The other order of the rules,
 * and the elements in between, could change which rule wins.
 */
export const BROWSER_BUILD = /^@emotion\//;
/** What else decides which file an import means. */
type SameFiles = Required<Pick<esbuild.BuildOptions, "absWorkingDir" | "tsconfig" | "platform">>;

/**
 * Where such an import leads without the build for workers, or null if esbuild does not find it. The conditions hold for a whole
 * build, so esbuild is asked in one of its own, which bundles nothing.
 */
export async function browserBuild({ path, kind, importer, namespace, resolveDir, with: attributes }: esbuild.OnResolveArgs, options: SameFiles): Promise<esbuild.OnResolveResult | null> {
  let found: esbuild.ResolveResult | undefined;
  await esbuild.build({
    absWorkingDir: options.absWorkingDir,
    tsconfig: options.tsconfig,
    platform: options.platform,
    // The same as for all packages, but for "worker".
    conditions: ["module"],
    stdin: { contents: "" },
    write: false,
    logLevel: "silent",
    plugins: [{ name: "blood-video-ask", setup: (build) => build.onStart(async () => void (found = await build.resolve(path, { kind, importer, namespace, resolveDir, with: attributes }))) }],
  });
  if (found === undefined || found.errors.length > 0) return null;
  const { path: file, sideEffects, suffix } = found;
  return { path: file, namespace: found.namespace, sideEffects, suffix, external: found.external };
}
