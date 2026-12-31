#!/usr/bin/env node
import { parseArgs } from "node:util";
import { bundle, writeBundle } from "./bundle.ts";
import { formatDiagnostic } from "./diagnostics.ts";

const USAGE = `Usage: node packages/dev-bundler/src/cli.ts [<entry>] --out <folder> [options]

Development bundler, made with esbuild. A Blood bundler replaces it before release.

  <entry>              the project's entry file. Without it, the one that
                       remotion.config.ts sets or the first usual one that exists
  --out <folder>       where to write the bundle
  --root <folder>      project root (default: the nearest folder above <entry> with a package.json,
                       without <entry> above the current folder)
  --also-read <folder> allow files from this folder too. An absolute path, or relative
                       to the project root. Can be repeated. With / every file
                       that this process can read is allowed
  --tsconfig <file>    default: tsconfig.json in the project root
  --api <folder>       package that implements the writing API (default: packages/api)
  --ignore-bundler-settings
                       accept that overrides, settings for the video and
                       another public folder in remotion.config.ts are not applied
  --project-tailwind   run the tailwindcss that the project has installed, if it is a
                       finished version 4. Its code gets all rights of this process.
                       Without this, no code of the project runs
  --json               print one JSON object`;

function readArguments() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        out: { type: "string" },
        root: { type: "string" },
        "also-read": { type: "string", multiple: true, default: [] },
        tsconfig: { type: "string" },
        api: { type: "string" },
        "ignore-bundler-settings": { type: "boolean", default: false },
        "project-tailwind": { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    });
    if (values.help) return "help";
    const [entry, ...extra] = positionals;
    if (extra.length > 0) throw new Error("Give only one entry file.");
    if (values.out === undefined) throw new Error("--out is missing.");
    return { ...values, entry, out: values.out };
  } catch (error) {
    return error as Error;
  }
}

const args = readArguments();
if (args === "help") {
  console.log(USAGE);
} else if (args instanceof Error) {
  console.error(`${args.message}\n\n${USAGE}`);
  process.exitCode = 2;
} else {
  const { entry, out: outFolder, root, tsconfig, api: apiPackage, json } = args;
  const result = await bundle({
    outFolder,
    ...(entry !== undefined && { entry }),
    ignoreBundlerSettings: args["ignore-bundler-settings"],
    alsoRead: args["also-read"],
    projectTailwind: args["project-tailwind"],
    ...(root !== undefined && { root }),
    ...(tsconfig !== undefined && { tsconfig }),
    ...(apiPackage !== undefined && { apiPackage }),
  });
  if (result.ok) writeBundle(result, outFolder);

  if (json) {
    const { files, copies: _, diagnostics, ...rest } = result.ok ? result : { ...result, files: {}, copies: null };
    console.log(JSON.stringify({ ...rest, files: Object.keys(files), diagnostics: { version: 0, diagnostics } }));
  } else {
    for (const diagnostic of result.diagnostics) console.error(formatDiagnostic(diagnostic));
    if (result.ok) {
      const project = result.react.project ?? "none";
      if (entry === undefined) console.log(`Entry file: ${result.entry}`);
      console.log(`Wrote ${Object.keys(result.files).join(", ")} to ${outFolder}`);
      console.log(`React ${result.react.bundled} (project has ${project}), ${result.inputs.length} source files, ${result.assets.length} assets`);
      for (const { version, from, project } of result.tailwind) {
        console.log(`Tailwind ${version}, ${from === "project" ? "the copy that the project has installed" : `from Blood Video (project has ${project ?? "none"})`}`);
      }
      console.log(`Made with the temporary development bundler (${result.bundler.engine}). A Blood bundler replaces it before release.`);
    }
  }
  if (!result.ok) process.exitCode = 1;
}
