import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A folder that is removed when the test ends. */
export function temporaryFolder(t) {
  const dir = mkdtempSync(join(tmpdir(), "blood-video-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
