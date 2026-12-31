// Runs capture-remotion.mjs twice and fails unless both runs give the same bytes.
//
//   node tools/reference/verify-remotion.mjs [--out DIR] [--against DIR] [--part frames|video|values]... [--concurrency N]
//
// --out must be new or empty. Without it, the script takes a new folder in out/ and prints its name.
// --against also checks committed references against their SHA256SUMS, and compares the first run with
// those hashes, for the same parts.
import { parseArgs } from "node:util";
import { verifyTwice } from "./lib/verify.mjs";

const { values: args } = parseArgs({
  options: {
    out: { type: "string" },
    against: { type: "string" },
    part: { type: "string", multiple: true, default: ["frames", "video", "values"] },
    concurrency: { type: "string", default: "2" },
  },
});
const prefix = { frames: "frames/", video: "video.mp4", values: "values/" };
verifyTwice({
  script: "capture-remotion.mjs",
  out: args.out,
  usual: "out/remotion-verify",
  against: args.against,
  args: [...args.part.flatMap((part) => ["--part", part]), "--concurrency", args.concurrency],
  notInGit: (file) => file.startsWith(prefix.frames) || file === prefix.video,
  include: (file) => args.part.some((part) => file.startsWith(prefix[part])),
});
