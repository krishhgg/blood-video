// Checks the frames that the installed Remotion made against the hashes in Git. It never writes hashes.
//
//   node tools/end-to-end/check-reference.mjs FRAMES
//
// Exit code: 0 all are the same, 1 the reference differs.
import { appendFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { differencesFrom } from "./compare-frames.mjs";

const list = join(import.meta.dirname, "../../fixtures/title-card/reference/linux-x64/SHA256SUMS");
const { count, problems } = differencesFrom(readFileSync(list, "utf8"), resolve(process.argv[2]));
if (problems.length > 0) {
  const text = `The reference differs from the hashes in Git, so nothing was compared. ${problems.length} problems: ${problems.slice(0, 10).join(", ")}${problems.length > 10 ? ", ..." : ""}`;
  console.log(process.env.GITHUB_ACTIONS ? `::error title=The reference differs::${text}` : text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  process.exitCode = 1;
} else {
  console.log(`All ${count} reference frames have the hashes in Git.`);
}
