// Packages that need their build for browsers, although there is no window here.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type * as esbuild from "esbuild";

/**
 * The build of emotion for workers is made for servers: it writes a `<style>` beside each element. The one for browsers puts its rules
 * into `document.head`, as in the page that a project was written for, and the writing API has that. The other order of the rules,
 * and the elements in between, could change which rule wins.
 */
const PACKAGES = /^(@emotion\/[^/]+)(\/.+)?$/;
const LOOKING = Symbol("looking for the build for workers");

/** The first entry that fits, in the order of the package: https://nodejs.org/api/packages.html#conditional-exports */
function fitting(target: unknown, names: ReadonlySet<string>): string | null {
  if (typeof target === "string") return target;
  if (typeof target !== "object" || target === null || Array.isArray(target)) return null;
  for (const [name, inner] of Object.entries(target)) {
    const found = names.has(name) ? fitting(inner, names) : null;
    if (found !== null) return found;
  }
  return null;
}

export function browserBuilds(): esbuild.Plugin {
  return {
    name: "blood-video-browser-builds",
    setup(build) {
      build.onResolve({ filter: PACKAGES }, async ({ path, kind, importer, namespace, resolveDir, pluginData, with: attributes }) => {
        if (pluginData === LOOKING) return undefined;
        const [, name = "", part = ""] = PACKAGES.exec(path) ?? [];
        // esbuild knows which copy of the package it is.
        const manifest = await build.resolve(`${name}/package.json`, { kind, importer, namespace, resolveDir, pluginData: LOOKING });
        if (manifest.errors.length > 0) return undefined;
        const { exports } = JSON.parse(readFileSync(manifest.path, "utf8")) as { exports?: Record<string, unknown> };
        const names = new Set(["browser", "module", kind === "require-call" ? "require" : "import", "default"]);
        const file = fitting(exports?.[`.${part}`], names);
        if (file === null) return undefined;
        const { errors, warnings: _, ...target } = await build.resolve(path, { kind, importer, namespace, resolveDir, with: attributes, pluginData: LOOKING });
        return errors.length > 0 ? { errors } : { ...target, path: join(dirname(manifest.path), file) };
      });
    },
  };
}
