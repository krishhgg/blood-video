// Captures every layout page twice and fails unless both runs give the same bytes.
//
//   node tools/reference/verify-layout.mjs [--out DIR] [--against DIR]
//
// --out must be new or empty. Without it, the script takes a new folder in out/ and prints its name.
// --against also checks committed references against their own SHA256SUMS, and compares the first run
// with those hashes.
import { parseArgs } from "node:util";
import { verifyTwice } from "./lib/verify.mjs";

const { values: args } = parseArgs({ options: { out: { type: "string" }, against: { type: "string" } } });
verifyTwice({ script: "capture-layout.mjs", usual: "out/layout-verify", ...args });
