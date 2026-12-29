// Runs the installed Remotion through its documented API only. See the clean-room rule in CONTRIBUTING.md.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO } from "./files.mjs";
import { tree } from "./processes.mjs";

export const FIXTURES = join(REPO, "fixtures");
const require = createRequire(join(FIXTURES, "package.json"));
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
export const { bundle } = await load("@remotion/bundler");
export const { ensureBrowser, openBrowser, renderFrames, renderMedia, selectComposition } = await load("@remotion/renderer");

// The version that is installed, from the lockfile that npm wrote.
const locked = JSON.parse(readFileSync(join(FIXTURES, "package-lock.json"), "utf8")).packages;
export const versions = Object.fromEntries(["remotion", "@remotion/renderer", "react", "react-dom"].map((n) => [n, locked[`node_modules/${n}`].version]));

export const bundleProject = (project) =>
  bundle({ entryPoint: join(FIXTURES, project, "src/index.ts"), rootDir: join(FIXTURES, project), publicDir: existsSync(join(FIXTURES, project, "public")) ? join(FIXTURES, project, "public") : null });

// Remotion picks this value for each launch. Two runs on one machine have had 2 and 3. It concerns video
// decoding, which the title card does not use, so the record names the flag and leaves the value out.
const VARIES = /^(--video-threads)=.*$/;

/** The flags of the browser that Remotion started under this process, seen from outside. */
export function runningBrowser() {
  const main = tree(process.pid).find((p) => /chrome/i.test(p.command) && !p.command.includes("--type=") && p.command.includes(" --"));
  if (!main) throw new Error("No browser is running");
  const [, ...flags] = main.command.split(/ (?=--)/);
  return flags.filter((f) => !/^--(user-data-dir|remote-debugging-)/.test(f)).map((f) => f.replace(/ (about:blank|data:).*$/, "").replace(VARIES, "$1=(varies between launches)"));
}

export function machine() {
  const os = platform() === "linux" ? readFileSync("/etc/os-release", "utf8").match(/^PRETTY_NAME="?([^"\n]*)/m)?.[1] ?? null : null;
  return { platform: platform(), arch: arch(), linux: os, node: process.version };
}

export async function sha256File(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
