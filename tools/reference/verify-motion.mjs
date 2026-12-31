// Runs capture-motion.mjs twice and fails unless both runs give the same bytes.
//
//   node tools/reference/verify-motion.mjs [--out DIR] [--against DIR]
//
// --out must be new or empty. Without it, the script takes a new folder in out/ and prints its name.
// --against also checks committed references against their SHA256SUMS, and compares the first run with those hashes.
import { parseArgs } from "node:util";
import { verifyTwice } from "./lib/verify.mjs";

const { values: args } = parseArgs({ options: { out: { type: "string" }, against: { type: "string" } } });
verifyTwice({ script: "capture-motion.mjs", out: args.out, usual: "out/motion-verify", against: args.against, notInGit: (file) => file.startsWith("frames/") });
