import { readFileSync } from "node:fs";
import { arch, platform, release } from "node:os";
import { join } from "node:path";
import { REPO } from "./files.mjs";

const nameIn = (osRelease) => osRelease.match(/^PRETTY_NAME="?([^"\n]*)/m)?.[1] ?? null;

/** The system that a recording is made on, as each environment.json has it. */
export const system = () => ({
  platform: platform(),
  arch: arch(),
  osRelease: release(),
  linux: platform() === "linux" ? nameIn(readFileSync("/etc/os-release", "utf8")) : null,
  node: process.version,
});

/**
 * Says what is wrong if `here` has the kind of machine that our stored recordings come from, Linux x64, but another system or Node.
 * Null if all is well. On any other kind of machine a recording is only for trying things out, so nothing is checked there.
 * The third number of an Ubuntu version is left out: it moves with every update of the image.
 */
export function systemProblem(here, stored) {
  if (here.platform !== stored.platform || here.arch !== stored.arch) return null;
  const release = ({ linux }) => linux?.match(/^\D*\d+\.\d+/)?.[0] ?? String(linux);
  const differ = [
    [release(here), release(stored)],
    [`Node ${here.node}`, `Node ${stored.node}`],
  ].filter(([ours, theirs]) => ours !== theirs);
  if (differ.length === 0) return null;
  return `The stored recordings come from ${differ.map(([, theirs]) => theirs).join(" and ")}, and this is ${differ.map(([ours]) => ours).join(" and ")}. On GitHub, use ubuntu-24.04 and the Node version of .github/workflows/reference.yml`;
}

export function checkSystem() {
  const problem = systemProblem(system(), JSON.parse(readFileSync(join(REPO, "fixtures/layout/reference/linux-x64/environment.json"), "utf8")));
  if (problem !== null) throw new Error(problem);
}
