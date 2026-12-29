// bundle.mjs ENTRY OUT: bundles a project with the dev bundler, for profile.sh.
import { writeFileSync } from "node:fs";
import { bundle } from "@blood-video/dev-bundler";

const [entry, out] = process.argv.slice(2);
if (!entry || !out) throw new Error("Usage: node bundle.mjs ENTRY OUT");
const result = await bundle({ entry });
if (!result.ok) throw new Error(JSON.stringify(result.diagnostics, null, 2));
writeFileSync(out, result.files["bundle.js"]);
